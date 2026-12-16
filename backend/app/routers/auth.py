import hashlib
import logging
import secrets
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.config import settings
from app.db import get_db, utcnow
from app.deps import current_user
from app.models import PasswordReset, User
from app.notify import send_telegram
from app.schemas import (
    ForgotPasswordIn,
    Login,
    PasswordChangeIn,
    ResetPasswordIn,
    TelegramIn,
    Token,
    UserOut,
)
from app.security import create_token, hash_password, verify_password

router = APIRouter(prefix="/auth", tags=["auth"])
logger = logging.getLogger(__name__)
RESET_TOKEN_MINUTES = 30


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


@router.post("/register", response_model=UserOut, status_code=201)
def register(body: Login, db: Session = Depends(get_db)):
    email = body.email.lower()
    if db.query(User).filter_by(email=email).first():
        raise HTTPException(409, "Email already registered")
    user = User(email=email, password_hash=hash_password(body.password))
    db.add(user)
    db.commit()
    return user


@router.post("/login", response_model=Token)
def login(body: Login, db: Session = Depends(get_db)):
    user = db.query(User).filter_by(email=body.email.lower()).first()
    if user is None or not verify_password(body.password, user.password_hash):
        raise HTTPException(401, "Wrong email or password")
    return Token(access_token=create_token(user.id))


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(current_user)):
    return user


@router.put("/me/password", status_code=204)
def change_password(
    body: PasswordChangeIn, user: User = Depends(current_user), db: Session = Depends(get_db)
):
    if not verify_password(body.current_password, user.password_hash):
        raise HTTPException(401, "Current password is incorrect")
    user.password_hash = hash_password(body.new_password)
    db.commit()


@router.post("/forgot", status_code=204)
def forgot_password(body: ForgotPasswordIn, db: Session = Depends(get_db)):
    """Send a one-time reset token without revealing whether an account exists."""
    user = db.query(User).filter_by(email=body.email.lower()).first()
    if user is None:
        return

    raw_token = secrets.token_urlsafe(32)
    db.add(
        PasswordReset(
            user_id=user.id,
            token_hash=token_hash(raw_token),
            expires_at=utcnow() + timedelta(minutes=RESET_TOKEN_MINUTES),
        )
    )
    db.commit()

    message = f"Your Medicine Reminder password reset code is: {raw_token}"
    if user.telegram_chat_id:
        send_telegram(user.telegram_chat_id, message)
    elif getattr(settings, "env", "development").lower() != "production":
        logger.info("Password reset token for %s: %s", user.email, raw_token)


@router.post("/reset", status_code=204)
def reset_password(body: ResetPasswordIn, db: Session = Depends(get_db)):
    reset = db.query(PasswordReset).filter_by(token_hash=token_hash(body.token)).first()
    if reset is None or reset.used_at is not None or reset.expires_at < utcnow():
        raise HTTPException(400, "This reset code is invalid or has expired")
    user = db.get(User, reset.user_id)
    if user is None:
        raise HTTPException(400, "This reset code is invalid or has expired")
    user.password_hash = hash_password(body.new_password)
    reset.used_at = utcnow()
    db.commit()


@router.put("/me/telegram", status_code=204)
def set_telegram(
    body: TelegramIn, user: User = Depends(current_user), db: Session = Depends(get_db)
):
    """Save the caregiver's Telegram chat id for missed-dose, refill and SOS alerts."""
    user.telegram_chat_id = body.chat_id
    db.commit()
