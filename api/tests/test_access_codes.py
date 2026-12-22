"""The SQL functions from migration 0003, called the way Supabase's REST API calls them."""

import json
import re
import uuid
from datetime import UTC, date, datetime, timedelta

import pytest
from sqlalchemy import func, select, text
from sqlalchemy.exc import ProgrammingError
from sqlalchemy.orm import Session

from app import models as m
from seed.seed import seed, stable_id
from tests.conftest import DEV_TEAM_ID

TOMORROW = date.today() + timedelta(days=1)


def as_user(db: Session, user_id: uuid.UUID | None, role: str = "authenticated") -> None:
    """Act as a Supabase API role until db.execute(text("RESET ROLE"))."""
    claims = json.dumps({"sub": str(user_id), "role": role}) if user_id else ""
    db.execute(text("SELECT set_config('request.jwt.claims', :claims, true)"), {"claims": claims})
    db.execute(text(f"SET LOCAL ROLE {role}"))


def redeem(db: Session, user_id: uuid.UUID | None, code: str) -> dict:
    as_user(db, user_id)
    result = db.scalar(text("SELECT redeem_access_code(:code)"), {"code": code})
    db.execute(text("RESET ROLE"))
    db.expire_all()
    return result


def create_codes(db: Session, count: int = 1, teams_per_code: int | None = None) -> list:
    return db.execute(
        text("SELECT label, code FROM create_access_codes(:n, 'RYZE-TEST', :day, :teams_per_code)"),
        {"n": count, "day": TOMORROW, "teams_per_code": teams_per_code},
    ).all()


def code_row(db: Session, label: str) -> m.AccessCode:
    return db.scalars(select(m.AccessCode).where(m.AccessCode.label == label)).one()


@pytest.fixture
def db(db_session: Session) -> Session:
    """The seeded dev team doubles as the template, with a drawing and a transcript added."""
    seed(db_session)
    db_session.execute(text("UPDATE teams SET is_template = false WHERE is_template"))
    db_session.execute(
        text("UPDATE teams SET is_template = true WHERE id = :id"), {"id": DEV_TEAM_ID}
    )
    vod = stable_id("source", "vod_alpha_g2")
    db_session.add_all(
        [
            m.VodDrawing(
                id=uuid.uuid4(), team_id=DEV_TEAM_ID, source_id=vod, seconds=90, shapes=[{"a": 1}]
            ),
            m.Transcript(id=uuid.uuid4(), team_id=DEV_TEAM_ID, source_id=vod, text="Hello"),
        ]
    )
    db_session.commit()
    return db_session


def test_codes_are_hashed_and_numbered(db: Session) -> None:
    codes = create_codes(db, 2) + create_codes(db)
    assert [c.label for c in codes] == ["TEST01", "TEST02", "TEST03"]
    for code in codes:
        assert re.fullmatch(rf"RYZE-{code.label}-[A-HJ-NP-Z2-9]{{5}}", code.code)
        row = code_row(db, code.label)
        assert code.code not in row.code_hash and row.code_hash.startswith("$2")
        assert (row.uses, row.max_uses) == (0, None)
        # The last day is included.
        assert row.expires_at == datetime.combine(
            TOMORROW + timedelta(days=1), datetime.min.time(), UTC
        )


def test_first_use_claims_the_code_without_creating_a_team(db: Session) -> None:
    user_id = uuid.uuid4()
    [(label, code)] = create_codes(db)
    team_count = db.scalar(select(func.count()).select_from(m.Team))
    result = redeem(db, user_id, f" {code.lower()} ")
    assert result == {"status": "create"}
    row = code_row(db, label)
    claim = db.scalars(
        select(m.AccessCodeClaim).where(m.AccessCodeClaim.user_id == user_id)
    ).one()
    assert claim.code_id == row.id and claim.team_id is None and claim.claimed_at is not None
    assert row.uses == 0
    assert db.scalar(select(func.count()).select_from(m.Team)) == team_count
    assert db.scalar(select(m.TeamMember).where(m.TeamMember.user_id == user_id)) is None


def test_shared_code_creates_a_claim_for_each_user(db: Session) -> None:
    [(label, code)] = create_codes(db)
    first_user, second_user = uuid.uuid4(), uuid.uuid4()
    assert redeem(db, first_user, code) == {"status": "create"}
    assert redeem(db, second_user, code) == {"status": "create"}
    claims = db.scalars(
        select(m.AccessCodeClaim).where(m.AccessCodeClaim.code_id == code_row(db, label).id)
    ).all()
    assert {claim.user_id for claim in claims} == {first_user, second_user}
    assert all(claim.team_id is None and claim.redeemed_at is None for claim in claims)
    assert code_row(db, label).uses == 0


def test_entering_the_same_code_again_is_free(db: Session) -> None:
    user_id = uuid.uuid4()
    [(label, code)] = create_codes(db, teams_per_code=1)
    assert redeem(db, user_id, code) == {"status": "create"}
    assert redeem(db, user_id, code) == {"status": "create"}
    claim = db.scalars(
        select(m.AccessCodeClaim).where(m.AccessCodeClaim.user_id == user_id)
    ).one()
    assert claim.code_id == code_row(db, label).id and claim.team_id is None
    assert code_row(db, label).uses == 0
    # Unfinished claims do not count against the completed-team cap.
    assert redeem(db, uuid.uuid4(), code) == {"status": "create"}


def test_member_cannot_claim_a_second_team(db: Session) -> None:
    user_id = uuid.uuid4()
    [(_, code)] = create_codes(db)
    db.add(
        m.TeamMember(
            id=uuid.uuid4(),
            user_id=user_id,
            team_id=DEV_TEAM_ID,
            role="head_coach",
            display_name="Head coach",
        )
    )
    db.flush()
    assert redeem(db, user_id, code) == {"status": "member", "team_id": str(DEV_TEAM_ID)}


def test_joining_members_does_not_finish_the_head_coach_setup(db: Session) -> None:
    user_id = uuid.uuid4()
    [(label, code)] = create_codes(db)
    row = code_row(db, label)
    db.add(
        m.AccessCodeClaim(
            id=uuid.uuid4(),
            code_id=row.id,
            user_id=user_id,
            claimed_at=datetime.now(UTC),
            team_id=DEV_TEAM_ID,
        )
    )
    db.add_all(
        [
            m.TeamMember(
                id=uuid.uuid4(), user_id=user_id, team_id=DEV_TEAM_ID,
                role="head_coach", display_name="Head coach",
            ),
            m.TeamMember(
                id=uuid.uuid4(), user_id=uuid.uuid4(), team_id=DEV_TEAM_ID,
                role="coach", display_name="Coach",
            ),
        ]
    )
    db.flush()

    assert redeem(db, user_id, code) == {"status": "setup", "team_id": str(DEV_TEAM_ID)}


def test_expired_claim_does_not_block_another_user(db: Session) -> None:
    user_id = uuid.uuid4()
    [(label, code)] = create_codes(db)
    assert redeem(db, user_id, code) == {"status": "create"}
    claim = db.scalars(
        select(m.AccessCodeClaim).where(m.AccessCodeClaim.user_id == user_id)
    ).one()
    claim.claimed_at = datetime.now(UTC) - timedelta(minutes=31)
    db.flush()
    next_user = uuid.uuid4()
    assert redeem(db, next_user, code) == {"status": "create"}
    assert db.scalars(
        select(m.AccessCodeClaim).where(m.AccessCodeClaim.user_id == next_user)
    ).one().code_id == code_row(db, label).id


def test_wrong_expired_and_revoked_codes_look_the_same(db: Session) -> None:
    expired, revoked = create_codes(db, 2)
    code_row(db, expired.label).expires_at = datetime.now(UTC) - timedelta(minutes=1)
    code_row(db, revoked.label).revoked = True
    db.commit()
    error = {"error": "invalid_code", "message": "Invalid or expired code"}
    for code in ("RYZE-TEST01-WRONG", expired.code, revoked.code, "", "x" * 5000):
        assert redeem(db, uuid.uuid4(), code) == error


def test_five_failures_lock_the_user_for_ten_minutes(db: Session) -> None:
    user_id = uuid.uuid4()
    [(_, code), (_, other_code)] = create_codes(db, 2)
    for _ in range(5):
        assert redeem(db, user_id, "WRONG")["error"] == "invalid_code"
    assert redeem(db, user_id, code)["error"] == "too_many_attempts"
    # Other users are not affected, and the lock ends after 10 minutes.
    assert redeem(db, uuid.uuid4(), other_code) == {"status": "create"}
    db.execute(
        text("UPDATE redeem_attempts SET created_at = now() - interval '11 minutes' WHERE user_id = :id"),
        {"id": user_id},
    )
    assert redeem(db, user_id, code) == {"status": "create"}


def test_claim_does_not_create_a_team_or_require_a_template(db: Session) -> None:
    db.execute(text("UPDATE teams SET is_template = false"))
    [(label, code)] = create_codes(db)
    user_id = uuid.uuid4()
    assert redeem(db, user_id, code) == {"status": "create"}
    assert code_row(db, label).uses == 0
    assert db.scalars(
        select(m.AccessCodeClaim).where(m.AccessCodeClaim.user_id == user_id)
    ).one().team_id is None


def test_signing_in_is_required(db: Session) -> None:
    [(_, code)] = create_codes(db)
    assert redeem(db, None, code)["error"] == "not_signed_in"


@pytest.mark.parametrize(
    ("role", "call"),
    [
        ("anon", "redeem_access_code('x')"),
        ("anon", "clone_template_team(gen_random_uuid())"),
        ("authenticated", "clone_template_team(gen_random_uuid())"),
        ("anon", "create_access_codes(1, 'RYZE-TEST', current_date)"),
        ("authenticated", "create_access_codes(1, 'RYZE-TEST', current_date)"),
    ],
)
def test_browser_roles_cannot_call_internal_functions(
    db_session: Session, role: str, call: str
) -> None:
    as_user(db_session, uuid.uuid4(), role)
    with pytest.raises(ProgrammingError, match="permission denied for function"):
        db_session.execute(text(f"SELECT {call}"))


@pytest.mark.parametrize("role", ["anon", "authenticated"])
def test_browser_roles_see_no_rows(db: Session, role: str) -> None:
    create_codes(db)
    tables = db.execute(
        text("SELECT relname, relrowsecurity FROM pg_class WHERE relkind = 'r' "
             "AND relnamespace = 'public'::regnamespace")
    ).all()
    assert len(tables) >= 15
    assert [t.relname for t in tables if not t.relrowsecurity] == []
    assert db.scalar(text("SELECT count(*) FROM pg_policies WHERE schemaname = 'public'")) == 0

    as_user(db, uuid.uuid4(), role)
    for table in ("teams", "insights", "access_codes", "team_members", "team_invites"):
        assert db.scalar(text(f"SELECT count(*) FROM {table}")) == 0
