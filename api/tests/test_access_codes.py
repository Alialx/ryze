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
TEAM_TABLES = (
    m.Player,
    m.Opponent,
    m.Event,
    m.Source,
    m.Transcript,
    m.Insight,
    m.ActionItem,
    m.VodMarker,
    m.VodDrawing,
    m.GlossaryTerm,
)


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


def create_codes(db: Session, count: int = 1, dev: bool = False, uses: int = 5) -> list:
    return db.execute(
        text("SELECT label, code FROM create_access_codes(:n, 'RYZE-TEST', :day, :dev, :uses)"),
        {"n": count, "day": TOMORROW, "dev": dev, "uses": uses},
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
        assert (row.uses, row.max_uses, row.team_id) == (0, 5, None)
        # The last day is included.
        assert row.expires_at == datetime.combine(
            TOMORROW + timedelta(days=1), datetime.min.time(), UTC
        )


def test_first_use_clones_the_template(db: Session) -> None:
    user_id = uuid.uuid4()
    [(label, code)] = create_codes(db)
    result = redeem(db, user_id, f" {code.lower()} ")
    assert result["roles"] == ["coach", "player"]
    team_id = uuid.UUID(result["team_id"])
    assert team_id != DEV_TEAM_ID
    team = db.get(m.Team, team_id)
    assert team is not None and team.is_template is False
    assert code_row(db, label).team_id == team_id
    assert code_row(db, label).uses == 1

    def rows(model, team):
        return db.scalars(select(model).where(model.team_id == team)).all()

    ids = {}
    for model in TEAM_TABLES:
        originals, copies = rows(model, DEV_TEAM_ID), rows(model, team_id)
        assert len(copies) == len(originals) > 0, model.__tablename__
        ids[model] = {row.id for row in copies}
        assert ids[model].isdisjoint(row.id for row in originals)

    # Every reference points inside the new team.
    for insight in rows(m.Insight, team_id):
        assert insight.source_id in ids[m.Source]
        assert insight.opponent_id is None or insight.opponent_id in ids[m.Opponent]
        assert set(insight.player_ids) <= ids[m.Player]
    assert any(i.player_ids for i in rows(m.Insight, team_id))
    assert all(e.opponent_id is None or e.opponent_id in ids[m.Opponent] for e in rows(m.Event, team_id))
    for item in rows(m.ActionItem, team_id):
        assert item.insight_id in ids[m.Insight] and item.player_id in ids[m.Player]
    for marker in rows(m.VodMarker, team_id):
        assert marker.source_id in ids[m.Source]
        assert marker.insight_id is None or marker.insight_id in ids[m.Insight]
    assert all(d.source_id in ids[m.Source] for d in rows(m.VodDrawing, team_id))
    assert all(t.source_id in ids[m.Source] for t in rows(m.Transcript, team_id))

    # Media is shared, not copied.
    assert {s.object_key for s in rows(m.Source, team_id)} == {
        s.object_key for s in rows(m.Source, DEV_TEAM_ID)
    }

    members = {x.role: x for x in rows(m.Membership, team_id)}
    assert members["coach"].player_id is None
    jungle = db.get(m.Player, members["player"].player_id)
    assert jungle is not None and (jungle.ign, jungle.team_id) == ("Player Jungle", team_id)


def test_second_user_joins_the_same_team(db: Session) -> None:
    [(label, code)] = create_codes(db)
    first, second = redeem(db, uuid.uuid4(), code), redeem(db, uuid.uuid4(), code)
    assert first["team_id"] == second["team_id"]
    assert code_row(db, label).uses == 2


def test_entering_the_same_code_again_is_free(db: Session) -> None:
    user_id = uuid.uuid4()
    [(label, code)] = create_codes(db, uses=1)
    assert redeem(db, user_id, code) == redeem(db, user_id, code)
    assert code_row(db, label).uses == 1
    # The only use is taken, so nobody else can join.
    assert redeem(db, uuid.uuid4(), code)["error"] == "invalid_code"


def test_another_code_moves_the_user(db: Session) -> None:
    user_id = uuid.uuid4()
    codes = create_codes(db, 2)
    redeem(db, user_id, codes[0].code)
    second = redeem(db, user_id, codes[1].code)
    teams = db.scalars(select(m.Membership.team_id).where(m.Membership.user_id == user_id)).all()
    assert {str(t) for t in teams} == {second["team_id"]}


def test_dev_code_joins_the_existing_team(db: Session) -> None:
    before = db.scalar(select(func.count()).select_from(m.Team))
    [(_, code)] = create_codes(db, dev=True)
    assert redeem(db, uuid.uuid4(), code)["team_id"] == str(DEV_TEAM_ID)
    assert db.scalar(select(func.count()).select_from(m.Team)) == before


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
    [(_, code)] = create_codes(db)
    for _ in range(5):
        assert redeem(db, user_id, "WRONG")["error"] == "invalid_code"
    assert redeem(db, user_id, code)["error"] == "too_many_attempts"
    # Other users are not affected, and the lock ends after 10 minutes.
    assert "team_id" in redeem(db, uuid.uuid4(), code)
    db.execute(
        text("UPDATE redeem_attempts SET created_at = now() - interval '11 minutes' WHERE user_id = :id"),
        {"id": user_id},
    )
    assert "team_id" in redeem(db, user_id, code)


def test_without_a_template_the_code_is_not_used_up(db: Session) -> None:
    db.execute(text("UPDATE teams SET is_template = false"))
    [(label, code)] = create_codes(db)
    assert redeem(db, uuid.uuid4(), code)["error"] == "not_ready"
    assert code_row(db, label).uses == 0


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
    for table in ("teams", "insights", "access_codes", "memberships"):
        assert db.scalar(text(f"SELECT count(*) FROM {table}")) == 0
