import secrets
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app import ai
from app.db import get_db, utcnow
from app.deps import check_access, current_user
from app.models import CaregiverElder, CaregiverInvite, Elder, PairCode, SosAlert, User
from app.schemas import (
    CaregiverOut,
    ElderIn,
    ElderOut,
    InviteAcceptIn,
    InviteOut,
    PairCodeOut,
    SosOut,
)

router = APIRouter(prefix="/elders", tags=["elders"])
invites_router = APIRouter(prefix="/invites", tags=["caregiver invites"])


@router.post("", response_model=ElderOut, status_code=201)
def create_elder(body: ElderIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    elder = Elder(**body.model_dump())
    db.add(elder)
    db.flush()
    db.add(CaregiverElder(user_id=user.id, elder_id=elder.id))
    db.commit()
    return elder


@router.get("", response_model=list[ElderOut])
def list_elders(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return (
        db.query(Elder)
        .join(CaregiverElder, CaregiverElder.elder_id == Elder.id)
        .filter(CaregiverElder.user_id == user.id)
        .order_by(Elder.id)
        .all()
    )


@router.get("/{elder_id}", response_model=ElderOut)
def get_elder(elder_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return check_access(db, user, elder_id)


@router.put("/{elder_id}", response_model=ElderOut)
def update_elder(
    elder_id: int, body: ElderIn, user: User = Depends(current_user), db: Session = Depends(get_db)
):
    elder = check_access(db, user, elder_id)
    for key, value in body.model_dump().items():
        setattr(elder, key, value)
    db.commit()
    return elder


@router.delete("/{elder_id}", status_code=204)
def delete_elder(elder_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    db.delete(check_access(db, user, elder_id))
    db.commit()
    ai.delete_all_documents(elder_id)


@router.post("/{elder_id}/screen-token", response_model=ElderOut)
def new_screen_token(
    elder_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)
):
    """Make a new screen link (e.g. if the elder's phone is lost). The old one stops working."""
    elder = check_access(db, user, elder_id)
    elder.screen_token = secrets.token_urlsafe(24)
    db.commit()
    return elder


@router.get("/{elder_id}/sos", response_model=list[SosOut])
def list_sos(elder_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """The last 20 SOS presses, newest first."""
    check_access(db, user, elder_id)
    return (
        db.query(SosAlert)
        .filter_by(elder_id=elder_id)
        .order_by(SosAlert.created_at.desc())
        .limit(20)
        .all()
    )


@router.post("/{elder_id}/pair-code", response_model=PairCodeOut)
def new_pair_code(elder_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """A 6-digit code to type on the elder's phone. Replaces any earlier code."""
    check_access(db, user, elder_id)
    db.query(PairCode).filter(
        (PairCode.elder_id == elder_id) | (PairCode.expires_at < utcnow())
    ).delete()
    while True:
        code = f"{secrets.randbelow(1_000_000):06d}"
        if db.get(PairCode, code) is None:
            break
    pair = PairCode(code=code, elder_id=elder_id, expires_at=utcnow() + timedelta(minutes=15))
    db.add(pair)
    db.commit()
    return pair


@router.post("/{elder_id}/invites", response_model=InviteOut)
def create_invite(elder_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    check_access(db, user, elder_id)
    db.query(CaregiverInvite).filter(
        (CaregiverInvite.elder_id == elder_id) | (CaregiverInvite.expires_at < utcnow())
    ).delete()
    code = secrets.token_urlsafe(12)
    invite = CaregiverInvite(
        code=code, elder_id=elder_id, expires_at=utcnow() + timedelta(hours=24)
    )
    db.add(invite)
    db.commit()
    return invite


@invites_router.post("/accept", status_code=204)
def accept_invite(
    body: InviteAcceptIn, user: User = Depends(current_user), db: Session = Depends(get_db)
):
    invite = db.get(CaregiverInvite, body.code)
    if invite is None or invite.expires_at < utcnow():
        raise HTTPException(404, "This invite is invalid or has expired")
    if not db.query(CaregiverElder).filter_by(user_id=user.id, elder_id=invite.elder_id).first():
        db.add(CaregiverElder(user_id=user.id, elder_id=invite.elder_id))
    db.delete(invite)
    db.commit()


@router.get("/{elder_id}/caregivers", response_model=list[CaregiverOut])
def list_caregivers(
    elder_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)
):
    check_access(db, user, elder_id)
    return db.query(User).join(CaregiverElder).filter(CaregiverElder.elder_id == elder_id).all()


@router.delete("/{elder_id}/caregivers/{user_id}", status_code=204)
def remove_caregiver(
    elder_id: int, user_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)
):
    check_access(db, user, elder_id)
    links = db.query(CaregiverElder).filter_by(elder_id=elder_id)
    if links.count() <= 1:
        raise HTTPException(409, "An elder must have at least one caregiver")
    link = links.filter_by(user_id=user_id).first()
    if link is None:
        raise HTTPException(404, "Caregiver not found")
    db.delete(link)
    db.commit()
