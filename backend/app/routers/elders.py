import logging
import secrets
from datetime import timedelta

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app import ai
from app.db import get_db, utcnow
from app.deps import check_access, current_user
from app.models import CaregiverElder, Elder, PairCode, SosAlert, User
from app.schemas import ElderIn, ElderOut, PairCodeOut, SosOut

router = APIRouter(prefix="/elders", tags=["elders"])
logger = logging.getLogger(__name__)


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
    elder = check_access(db, user, elder_id)
    db.delete(elder)
    db.commit()
    # Document cleanup is optional.  The person has already been removed from
    # the primary database, so a locally unavailable document store must not
    # turn a successful delete into a client-side failure.
    try:
        ai.delete_all_documents(elder_id)
    except (ImportError, OSError, PermissionError) as error:
        logger.warning("Could not remove documents for deleted elder %s: %s", elder_id, error)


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
