import pytest

from app.config import DEFAULT_JWT_SECRET_KEY, Settings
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


def test_sixth_failed_login_is_rate_limited(client):
    auth_router.failed_logins.clear()
    body = {"email": "asha@example.com", "password": "wrongpass1"}
    statuses = [client.post("/auth/login", json=body).status_code for _ in range(6)]
    assert statuses == [401] * 5 + [429]


@pytest.mark.parametrize("secret", [DEFAULT_JWT_SECRET_KEY, "too-short"])
def test_production_requires_a_strong_non_default_jwt_secret(secret):
    with pytest.raises(ValueError, match="JWT_SECRET_KEY"):
        Settings(env="production", jwt_secret_key=secret)


def test_development_allows_the_default_jwt_secret():
    assert Settings().jwt_secret_key == DEFAULT_JWT_SECRET_KEY


def test_needs_valid_token(client):
    assert client.get("/auth/me").status_code == 401
    assert client.get("/auth/me", headers={"Authorization": "Bearer junk"}).status_code == 401
