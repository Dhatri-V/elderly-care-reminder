from datetime import timedelta

from app.models import PasswordReset
from app.routers import auth as auth_router


def test_register_login_me(client):
    body = {"email": "asha@example.com", "password": "password123"}
    assert client.post("/auth/register", json=body).status_code == 201
    token = client.post("/auth/login", json=body).json()["access_token"]

    r = client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 200
    assert r.json()["email"] == "asha@example.com"


def test_duplicate_email(client):
    body = {"email": "asha@example.com", "password": "password123"}
    client.post("/auth/register", json=body)
    assert client.post("/auth/register", json=body).status_code == 409


def test_wrong_password(client):
    client.post("/auth/register", json={"email": "asha@example.com", "password": "password123"})
    r = client.post("/auth/login", json={"email": "asha@example.com", "password": "wrongpass1"})
    assert r.status_code == 401


def test_needs_valid_token(client):
    assert client.get("/auth/me").status_code == 401
    assert client.get("/auth/me", headers={"Authorization": "Bearer junk"}).status_code == 401


def test_change_password_needs_the_current_password(client, auth):
    wrong = client.put(
        "/auth/me/password",
        json={"current_password": "not-the-right-password", "new_password": "newpassword123"},
        headers=auth,
    )
    assert wrong.status_code == 401

    changed = client.put(
        "/auth/me/password",
        json={"current_password": "password123", "new_password": "newpassword123"},
        headers=auth,
    )
    assert changed.status_code == 204
    assert (
        client.post(
            "/auth/login", json={"email": "carer@example.com", "password": "newpassword123"}
        ).status_code
        == 200
    )


def test_reset_token_works_only_once(client, db, monkeypatch):
    client.post("/auth/register", json={"email": "asha@example.com", "password": "password123"})
    sent = []
    monkeypatch.setattr(auth_router, "send_telegram", lambda _, text: sent.append(text))
    login = client.post(
        "/auth/login", json={"email": "asha@example.com", "password": "password123"}
    )
    client.put(
        "/auth/me/telegram",
        json={"chat_id": "123"},
        headers={"Authorization": f"Bearer {login.json()['access_token']}"},
    )

    assert client.post("/auth/forgot", json={"email": "asha@example.com"}).status_code == 204
    token = sent[0].rsplit(" ", 1)[1]
    assert db.query(PasswordReset).one().token_hash != token
    reset = {"token": token, "new_password": "newpassword123"}
    assert client.post("/auth/reset", json=reset).status_code == 204
    assert client.post("/auth/reset", json=reset).status_code == 400
    assert (
        client.post(
            "/auth/login", json={"email": "asha@example.com", "password": "newpassword123"}
        ).status_code
        == 200
    )


def test_expired_reset_token_is_rejected(client, db, monkeypatch):
    client.post("/auth/register", json={"email": "asha@example.com", "password": "password123"})
    monkeypatch.setattr(auth_router, "send_telegram", lambda *_: None)
    token = "reset-token-for-expiry-test-123456"
    user = db.query(auth_router.User).filter_by(email="asha@example.com").one()
    db.add(
        PasswordReset(
            user_id=user.id,
            token_hash=auth_router.token_hash(token),
            expires_at=auth_router.utcnow() - timedelta(seconds=1),
        )
    )
    db.commit()
    assert (
        client.post(
            "/auth/reset", json={"token": token, "new_password": "newpassword123"}
        ).status_code
        == 400
    )
