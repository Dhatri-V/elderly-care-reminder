"""Endpoints for the elder's device. It sends the elder's screen token, not a login."""

import time
from collections import defaultdict
from datetime import datetime
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from sqlalchemy.orm import Session

from app.config import settings
from app.db import get_db, utcnow
from app.models import Appointment, DoseEvent, Elder, PairCode, PushSubscription, SosAlert
from app.notify import alert_caregivers
from app.schemas import DoseOut, NextDose, PairIn, PairOut, PushSubscriptionIn, Screen
from app.services import next_dose, snooze_dose, take_dose

router = APIRouter(prefix="/screen", tags=["elder screen"])


def screen_elder(x_screen_token: str = Header(), db: Session = Depends(get_db)) -> Elder:
    elder = db.query(Elder).filter_by(screen_token=x_screen_token).first()
    if elder is None:
        raise HTTPException(401, "Invalid screen link")
    return elder


@router.get("/vapid-public-key")
def vapid_public_key():
    return {"public_key": settings.vapid_public_key}


@router.post("/push-subscription", status_code=204)
def save_push_subscription(
    body: PushSubscriptionIn, elder: Elder = Depends(screen_elder), db: Session = Depends(get_db)
):
    subscription = db.query(PushSubscription).filter_by(endpoint=body.endpoint).first()
    if subscription is None:
        db.add(PushSubscription(elder_id=elder.id, **body.model_dump()))
    else:
        subscription.elder_id, subscription.p256dh, subscription.auth = (
            elder.id,
            body.p256dh,
            body.auth,
        )
    db.commit()


def elder_dose(db: Session, elder: Elder, dose_id: int) -> DoseEvent:
    dose = db.get(DoseEvent, dose_id)
    if dose is None or dose.elder_id != elder.id:
        raise HTTPException(404, "Dose not found")
    if dose.status == "taken":
        raise HTTPException(409, "Dose already taken")
    return dose


@router.get("", response_model=Screen)
def get_screen(elder: Elder = Depends(screen_elder), db: Session = Depends(get_db)):
    dose = next_dose(db, elder)
    now_local = datetime.now(ZoneInfo(elder.timezone)).replace(tzinfo=None)
    appointment = (
        db.query(Appointment)
        .filter(Appointment.elder_id == elder.id, Appointment.starts_at >= now_local)
        .order_by(Appointment.starts_at)
        .first()
    )
    return Screen(
        elder_name=elder.name,
        language=elder.language,
        next_dose=NextDose.from_dose(dose) if dose else None,
        next_appointment=appointment,
    )


@router.post("/doses/{dose_id}/take", response_model=DoseOut)
def take(dose_id: int, elder: Elder = Depends(screen_elder), db: Session = Depends(get_db)):
    dose = elder_dose(db, elder, dose_id)
    take_dose(db, dose)
    return dose


@router.post("/doses/{dose_id}/snooze", response_model=DoseOut)
def snooze(
    dose_id: int,
    minutes: int = 10,
    elder: Elder = Depends(screen_elder),
    db: Session = Depends(get_db),
):
    dose = elder_dose(db, elder, dose_id)
    snooze_dose(db, dose, minutes)
    return dose


@router.post("/sos")
def sos(elder: Elder = Depends(screen_elder), db: Session = Depends(get_db)):
    db.add(SosAlert(elder_id=elder.id))
    db.commit()
    alert_caregivers(db, elder.id, f"SOS! {elder.name} pressed the emergency button.")
    return {"ok": True}


# Wrong pairing codes per client, to stop someone trying all million codes.
failed_pairs: dict[str, list[float]] = defaultdict(list)


@router.post("/pair", response_model=PairOut)
def pair(body: PairIn, request: Request, db: Session = Depends(get_db)):
    """Connect a phone: swap the 6-digit code for the elder's screen token."""
    client = request.client.host if request.client else "?"
    recent = [t for t in failed_pairs[client] if time.monotonic() - t < 600]
    failed_pairs[client] = recent
    if len(recent) >= 10:
        raise HTTPException(429, "Too many wrong codes. Try again in 10 minutes.")

    pair = db.get(PairCode, body.code)
    if pair is None or pair.expires_at < utcnow():
        recent.append(time.monotonic())
        raise HTTPException(404, "That code didn't work. Ask your family for a new one.")
    elder = db.get(Elder, pair.elder_id)
    db.delete(pair)
    db.commit()
    return PairOut(screen_token=elder.screen_token, elder_name=elder.name)
