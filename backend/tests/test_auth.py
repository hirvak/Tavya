"""Authentication and JWT security tests for VoiceNote."""

from datetime import datetime, timedelta, timezone

import jwt
import pytest

from app.core.config import settings
from app.core.security import (
    create_access_token,
    decode_access_token,
    verify_password,
)
from app.models.user import User


def _register_user(
    client,
    *,
    name: str = "Test User",
    email: str = "auth.user@example.com",
    password: str = "StrongPass123!",
):
    return client.post(
        "/auth/register",
        json={"name": name, "email": email, "password": password},
    )


def _login_user(client, *, username: str, password: str):
    return client.post(
        "/auth/login",
        data={"username": username, "password": password},
    )


def test_register_user_success(client, db_session):
    response = _register_user(
        client,
        name="Ada Lovelace",
        email="ada.lovelace@example.com",
        password="CorrectHorse99!",
    )

    assert response.status_code == 201
    body = response.json()
    assert isinstance(body["id"], int)
    assert body["name"] == "Ada Lovelace"
    assert body["email"] == "ada.lovelace@example.com"
    assert body["role"] == "USER"
    assert body["is_active"] is True
    assert "created_at" in body
    assert "password" not in body
    assert "password_hash" not in body

    db_user = db_session.query(User).filter(User.id == body["id"]).first()
    assert db_user is not None
    assert db_user.email == "ada.lovelace@example.com"
    assert db_user.role == "USER"
    assert db_user.is_active is True
    assert db_user.password_hash != "CorrectHorse99!"
    assert db_user.password_hash.startswith("$argon2")
    assert verify_password("CorrectHorse99!", db_user.password_hash)


def test_register_user_normalizes_email(client, db_session):
    response = _register_user(
        client,
        name="Normalized User",
        email="  Alice.Normalized@Example.COM ",
        password="StrongPass123!",
    )

    assert response.status_code == 201
    body = response.json()
    assert body["email"] == "alice.normalized@example.com"

    db_user = db_session.query(User).filter(User.id == body["id"]).first()
    assert db_user is not None
    assert db_user.email == "alice.normalized@example.com"


def test_register_duplicate_email_returns_409(client, db_session):
    first = _register_user(client, email="dup.user@example.com")
    assert first.status_code == 201

    second_exact = _register_user(client, email="dup.user@example.com")
    assert second_exact.status_code == 409
    assert second_exact.json() == {"detail": "Email already registered"}

    second_mixed = _register_user(client, email="DUP.User@Example.COM")
    assert second_mixed.status_code == 409
    assert second_mixed.json() == {"detail": "Email already registered"}

    assert (
        db_session.query(User)
        .filter(User.email == "dup.user@example.com")
        .count()
        == 1
    )


def test_login_success_returns_bearer_token(client):
    reg = _register_user(
        client,
        email="login.user@example.com",
        password="LoginSecret123!",
    )
    assert reg.status_code == 201
    user_id = reg.json()["id"]

    response = _login_user(
        client,
        username="Login.User@Example.COM",
        password="LoginSecret123!",
    )

    assert response.status_code == 200
    body = response.json()
    assert body["token_type"] == "bearer"
    assert isinstance(body["access_token"], str)
    assert len(body["access_token"].split(".")) == 3

    decoded = decode_access_token(body["access_token"])
    assert decoded["sub"] == str(user_id)


def test_login_incorrect_password_returns_401(client):
    reg = _register_user(
        client,
        email="wrongpass.user@example.com",
        password="RightPassword123!",
    )
    assert reg.status_code == 201

    response = _login_user(
        client,
        username="wrongpass.user@example.com",
        password="WrongPassword123!",
    )

    assert response.status_code == 401
    assert response.json() == {"detail": "Incorrect email or password"}
    assert response.headers.get("www-authenticate") == "Bearer"


def test_login_unknown_email_returns_401(client):
    response = _login_user(
        client,
        username="does.not.exist@example.com",
        password="SomePassword123!",
    )

    assert response.status_code == 401
    assert response.json() == {"detail": "Incorrect email or password"}
    assert response.headers.get("www-authenticate") == "Bearer"


def test_jwt_create_and_decode_round_trip():
    token = create_access_token(user_id=42)

    header = jwt.get_unverified_header(token)
    assert header["alg"] == settings.ALGORITHM

    payload = decode_access_token(token)
    assert payload["sub"] == "42"
    assert payload["exp"] > datetime.now(timezone.utc).timestamp()


def test_expired_jwt_is_rejected():
    expired_token = jwt.encode(
        {
            "sub": "1",
            "exp": datetime.now(timezone.utc) - timedelta(seconds=60),
        },
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM,
    )

    with pytest.raises(jwt.ExpiredSignatureError):
        decode_access_token(expired_token)


def test_get_me_with_valid_token_returns_current_user(client):
    reg = _register_user(
        client,
        name="Current User",
        email="me.user@example.com",
        password="MePassword123!",
    )
    assert reg.status_code == 201
    created = reg.json()

    login_resp = _login_user(
        client,
        username="me.user@example.com",
        password="MePassword123!",
    )
    assert login_resp.status_code == 200
    token = login_resp.json()["access_token"]

    me_resp = client.get(
        "/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert me_resp.status_code == 200
    me_body = me_resp.json()
    assert me_body["id"] == created["id"]
    assert me_body["name"] == "Current User"
    assert me_body["email"] == "me.user@example.com"
    assert "created_at" in me_body
    assert "password_hash" not in me_body


def test_get_me_without_token_returns_401(client):
    response = client.get("/auth/me")

    assert response.status_code == 401
    assert response.json() == {"detail": "Not authenticated"}
    assert response.headers.get("www-authenticate") == "Bearer"


def test_get_me_with_invalid_tokens_returns_401(client):
    expired_token = jwt.encode(
        {
            "sub": "1",
            "exp": datetime.now(timezone.utc) - timedelta(minutes=5),
        },
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM,
    )
    wrong_secret_token = jwt.encode(
        {
            "sub": "1",
            "exp": datetime.now(timezone.utc) + timedelta(minutes=5),
        },
        "wrong-signing-key-different-from-test-secret-32b",
        algorithm=settings.ALGORITHM,
    )
    alg_none_token = jwt.encode(
        {
            "sub": "1",
            "exp": datetime.now(timezone.utc) + timedelta(minutes=5),
        },
        key=None,
        algorithm="none",
    )
    missing_sub_token = jwt.encode(
        {"exp": datetime.now(timezone.utc) + timedelta(minutes=5)},
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM,
    )
    non_int_sub_token = jwt.encode(
        {
            "sub": "not-an-integer",
            "exp": datetime.now(timezone.utc) + timedelta(minutes=5),
        },
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM,
    )
    nonexistent_user_token = create_access_token(user_id=999999)

    bad_headers = [
        {"Authorization": "Basic dXNlcjpwYXNz"},
        {"Authorization": "Bearer not.a.jwt"},
        {"Authorization": f"Bearer {expired_token}"},
        {"Authorization": f"Bearer {wrong_secret_token}"},
        {"Authorization": f"Bearer {alg_none_token}"},
        {"Authorization": f"Bearer {missing_sub_token}"},
        {"Authorization": f"Bearer {non_int_sub_token}"},
        {"Authorization": f"Bearer {nonexistent_user_token}"},
    ]

    for headers in bad_headers:
        response = client.get("/auth/me", headers=headers)
        assert response.status_code == 401
        assert response.headers.get("www-authenticate") == "Bearer"


def test_public_registration_ignores_privileged_role_and_inactive_fields(client, db_session):
    response = client.post(
        "/auth/register",
        json={
            "name": "Privilege Attempt",
            "email": "attacker@example.com",
            "password": "StrongPass123!",
            "role": "ADMIN",
            "is_active": False,
        },
    )

    assert response.status_code == 201
    body = response.json()
    assert body["role"] == "USER"
    assert body["is_active"] is True

    db_user = db_session.query(User).filter(User.id == body["id"]).first()
    assert db_user is not None
    assert db_user.role == "USER"
    assert db_user.is_active is True


def test_deactivated_user_rejected_with_403_on_login_and_authenticated_requests(
    client,
    db_session,
):
    reg = _register_user(
        client,
        name="Inactive User",
        email="inactive.user@example.com",
        password="StrongPass123!",
    )
    assert reg.status_code == 201
    user_id = reg.json()["id"]

    login_before = _login_user(
        client,
        username="inactive.user@example.com",
        password="StrongPass123!",
    )
    assert login_before.status_code == 200
    token = login_before.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    db_user = db_session.query(User).filter(User.id == user_id).first()
    assert db_user is not None
    db_user.is_active = False
    db_session.commit()

    # Wrong password should still return 401, not leak deactivated status.
    wrong_pass = _login_user(
        client,
        username="inactive.user@example.com",
        password="WrongPassword123!",
    )
    assert wrong_pass.status_code == 401

    # Valid credentials for deactivated account return 403 Forbidden.
    login_after = _login_user(
        client,
        username="inactive.user@example.com",
        password="StrongPass123!",
    )
    assert login_after.status_code == 403
    assert login_after.json() == {"detail": "Account is deactivated"}

    # Existing unexpired JWT is also rejected immediately with 403 Forbidden.
    me_resp = client.get("/auth/me", headers=headers)
    assert me_resp.status_code == 403
    assert me_resp.json() == {"detail": "Account is deactivated"}

    notes_resp = client.get("/notes/", headers=headers)
    assert notes_resp.status_code == 403
    assert notes_resp.json() == {"detail": "Account is deactivated"}
