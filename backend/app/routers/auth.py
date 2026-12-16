import time
from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import current_user
from app.models import User
from app.schemas import Login, TelegramIn, Token, UserOut
from app.security import create_token, hash_password, verify_password

router = APIRouter(prefix="/auth", tags=["auth"])

LOGIN_FAILURE_LIMIT = 5
LOGIN_WINDOW_SECONDS = 15 * 60
failed_logins: dict[str, list[float]] = defaultdict(list)


def login_key(email: str, request: Request) -> str:
    client = request.client.host if request.client else "?"
    return f"{email.lower()}:{client}"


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
def login(body: Login, request: Request, db: Session = Depends(get_db)):
    email = body.email.lower()
    key = login_key(email, request)
    now = time.monotonic()
    recent = [at for at in failed_logins[key] if now - at < LOGIN_WINDOW_SECONDS]
    failed_logins[key] = recent
    if len(recent) >= LOGIN_FAILURE_LIMIT:
        raise HTTPException(429, "Too many failed login attempts. Try again in 15 minutes.")

    user = db.query(User).filter_by(email=email).first()
    if user is None or not verify_password(body.password, user.password_hash):
        recent.append(now)
        raise HTTPException(401, "Wrong email or password")
    failed_logins.pop(key, None)
    return Token(access_token=create_token(user.id))


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(current_user)):
    return user


@router.put("/me/telegram", status_code=204)
def set_telegram(
    body: TelegramIn, user: User = Depends(current_user), db: Session = Depends(get_db)
):
    """Save the caregiver's Telegram chat id for missed-dose, refill and SOS alerts."""
    user.telegram_chat_id = body.chat_id
    db.commit()
