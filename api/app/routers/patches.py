"""League of Legends patches: what changed, and what it means for the caller's team."""

from copy import deepcopy

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.auth import CurrentMember
from app.db import get_db
from app.models import PatchNote
from app.schemas import PatchListOut, PatchOut
from app.services.patch_impact import impact
from app.services.patch_notes import check_if_due, effect_of, latest

router = APIRouter(prefix="/patches", tags=["patches"])


@router.get("", response_model=PatchListOut)
def list_patches(db: Session = Depends(get_db)) -> dict:
    checking = check_if_due(db)
    return {"checking": checking, "patches": latest(db)}


@router.get("/{version}", response_model=PatchOut)
def get_patch(version: str, member: CurrentMember, db: Session = Depends(get_db)) -> dict:
    patch = db.get(PatchNote, version)
    if patch is None:
        raise HTTPException(404, "Patch not found")
    content = deepcopy(patch.content)  # never written back
    for change in [*content["champions"], *content["items"]]:
        for group in change["groups"]:
            group["lines"] = [{**line, "effect": effect_of(line)} for line in group["lines"]]
    return {
        "version": patch.version,
        "url": patch.url,
        "published_at": patch.published_at,
        **content,
        "impact": impact(db, member, content["champions"]),
    }
