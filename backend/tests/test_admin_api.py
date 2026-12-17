"""RBAC, admin management, CLI bootstrap, and cross-user privacy tests."""

import io
import threading
import wave
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError, OperationalError

from app.core.constants import ROLE_ADMIN, ROLE_USER
from app.core.security import verify_password
from app.main import app
from app.models.action_item import ActionItem
from app.models.note import Note
from app.models.recording import Recording
from app.models.tag import Tag
from app.models.transcript_segment import TranscriptSegment
from app.models.transcription import Transcription
from app.models.user import User
from app.routers import admin as admin_router
from scripts.create_admin import bootstrap_admin, main as create_admin_main


def _make_wav_bytes(duration_seconds: float = 0.2, sample_rate: int = 16000) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wav_file:
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)
        wav_file.setframerate(sample_rate)
        wav_file.writeframes(b"\x00\x00" * int(sample_rate * duration_seconds))
    return buf.getvalue()


def test_admin_endpoints_require_authentication_and_admin_role(
    client,
    authenticated_user,
):
    user_data, user_headers = authenticated_user
    endpoints = [
        ("GET", "/admin/users", None),
        ("PATCH", f"/admin/users/{user_data['id']}/role", {"role": "ADMIN"}),
        ("PATCH", f"/admin/users/{user_data['id']}/status", {"is_active": False}),
        ("GET", "/admin/stats", None),
    ]

    for method, url, payload in endpoints:
        unauth_resp = client.request(method, url, json=payload)
        assert unauth_resp.status_code == 401

        user_resp = client.request(method, url, headers=user_headers, json=payload)
        assert user_resp.status_code == 403
        assert user_resp.json() == {"detail": "Admin privileges required"}


def test_role_loaded_from_database_on_authenticated_requests(
    client,
    db_session,
    authenticated_user,
):
    user_data, user_headers = authenticated_user

    # Initially USER -> blocked from /admin/users even with valid token.
    assert client.get("/admin/users", headers=user_headers).status_code == 403

    # Promote in DB without issuing a new JWT -> immediate ADMIN access.
    db_user = db_session.query(User).filter(User.id == user_data["id"]).first()
    assert db_user is not None
    db_user.role = ROLE_ADMIN
    db_session.commit()

    promoted_resp = client.get("/admin/users", headers=user_headers)
    assert promoted_resp.status_code == 200
    me_promoted = client.get("/auth/me", headers=user_headers)
    assert me_promoted.status_code == 200
    assert me_promoted.json()["role"] == ROLE_ADMIN

    # Demote in DB -> same JWT is immediately denied ADMIN access.
    db_user.role = ROLE_USER
    db_session.commit()

    demoted_resp = client.get("/admin/users", headers=user_headers)
    assert demoted_resp.status_code == 403


def test_deactivated_admin_is_rejected_with_403(
    client,
    db_session,
    create_admin_user,
):
    admin_data, admin_headers = create_admin_user(email="suspended.admin@example.com")

    db_admin = db_session.query(User).filter(User.id == admin_data["id"]).first()
    assert db_admin is not None
    db_admin.is_active = False
    db_session.commit()

    assert client.get("/admin/users", headers=admin_headers).status_code == 403
    assert client.get("/admin/stats", headers=admin_headers).status_code == 403
    assert client.get("/auth/me", headers=admin_headers).status_code == 403


def test_admin_list_users_supports_filtering_search_and_pagination(
    client,
    db_session,
    admin_user,
    create_authenticated_user,
):
    _, admin_headers = admin_user
    alice_data, _ = create_authenticated_user(name="Alice Alpha", email="alice@example.com")
    bob_data, _ = create_authenticated_user(name="Bob Beta", email="bob_percent%test@example.com")

    db_bob = db_session.query(User).filter(User.id == bob_data["id"]).first()
    assert db_bob is not None
    db_bob.is_active = False
    db_session.commit()

    all_resp = client.get("/admin/users", headers=admin_headers)
    assert all_resp.status_code == 200
    all_body = all_resp.json()
    assert all_body["total"] == 3
    assert len(all_body["users"]) == 3
    for item in all_body["users"]:
        assert set(item.keys()) == {"id", "name", "email", "role", "is_active", "created_at"}
        assert "password_hash" not in item

    role_resp = client.get("/admin/users?role=ADMIN", headers=admin_headers)
    assert role_resp.status_code == 200
    assert role_resp.json()["total"] == 1
    assert role_resp.json()["users"][0]["role"] == ROLE_ADMIN

    inactive_resp = client.get("/admin/users?is_active=false", headers=admin_headers)
    assert inactive_resp.status_code == 200
    assert inactive_resp.json()["total"] == 1
    assert inactive_resp.json()["users"][0]["id"] == bob_data["id"]

    # Special LIKE wildcards in query string should match literally.
    wildcard_resp = client.get("/admin/users?q=percent%25test", headers=admin_headers)
    assert wildcard_resp.status_code == 200
    assert wildcard_resp.json()["total"] == 1
    assert wildcard_resp.json()["users"][0]["id"] == bob_data["id"]

    search_resp = client.get("/admin/users?q=Alice", headers=admin_headers)
    assert search_resp.status_code == 200
    assert search_resp.json()["total"] == 1
    assert search_resp.json()["users"][0]["id"] == alice_data["id"]

    paged_resp = client.get("/admin/users?limit=2&offset=1", headers=admin_headers)
    assert paged_resp.status_code == 200
    assert paged_resp.json()["total"] == 3
    assert len(paged_resp.json()["users"]) == 2
    assert paged_resp.json()["limit"] == 2
    assert paged_resp.json()["offset"] == 1


def test_admin_role_assignment_and_last_active_admin_protection(
    client,
    db_session,
    admin_user,
    create_authenticated_user,
):
    admin_data, admin_headers = admin_user
    target_data, target_headers = create_authenticated_user(
        name="Target User",
        email="target.role@example.com",
    )

    # Cannot demote self / last active admin.
    self_demote = client.patch(
        f"/admin/users/{admin_data['id']}/role",
        headers=admin_headers,
        json={"role": "USER"},
    )
    assert self_demote.status_code == 409

    # Promote another user to ADMIN.
    promote_resp = client.patch(
        f"/admin/users/{target_data['id']}/role",
        headers=admin_headers,
        json={"role": "ADMIN"},
    )
    assert promote_resp.status_code == 200
    assert promote_resp.json()["role"] == ROLE_ADMIN

    # Now target user can access /admin/stats.
    assert client.get("/admin/stats", headers=target_headers).status_code == 200

    # Even with 2 active admins, self-demotion remains blocked, while demoting the other admin works.
    self_demote_two_admins = client.patch(
        f"/admin/users/{admin_data['id']}/role",
        headers=admin_headers,
        json={"role": "USER"},
    )
    assert self_demote_two_admins.status_code == 409

    demote_other = client.patch(
        f"/admin/users/{target_data['id']}/role",
        headers=admin_headers,
        json={"role": "USER"},
    )
    assert demote_other.status_code == 200
    assert demote_other.json()["role"] == ROLE_USER
    assert client.get("/admin/stats", headers=target_headers).status_code == 403

    # Unknown user returns 404, invalid role returns 422.
    assert (
        client.patch(
            "/admin/users/999999/role",
            headers=admin_headers,
            json={"role": "ADMIN"},
        ).status_code
        == 404
    )
    assert (
        client.patch(
            f"/admin/users/{target_data['id']}/role",
            headers=admin_headers,
            json={"role": "SUPERUSER"},
        ).status_code
        == 422
    )


def test_admin_cannot_deactivate_last_active_admin_even_via_other_session(
    client,
    db_session,
    create_admin_user,
):
    admin_a, headers_a = create_admin_user(email="admin.a@example.com")
    admin_b, headers_b = create_admin_user(email="admin.b@example.com")

    # Deactivate admin B while A is still active -> succeeds.
    deactivate_b = client.patch(
        f"/admin/users/{admin_b['id']}/status",
        headers=headers_a,
        json={"is_active": False},
    )
    assert deactivate_b.status_code == 200
    assert deactivate_b.json()["is_active"] is False

    # Now admin A is the only active admin; self-deactivation must fail with 409.
    deactivate_a = client.patch(
        f"/admin/users/{admin_a['id']}/status",
        headers=headers_a,
        json={"is_active": False},
    )
    assert deactivate_a.status_code == 409

    # Reactivate B, then deactivate A from B -> succeeds because B is active.
    reactivate_b = client.patch(
        f"/admin/users/{admin_b['id']}/status",
        headers=headers_a,
        json={"is_active": True},
    )
    assert reactivate_b.status_code == 200

    deactivate_a_from_b = client.patch(
        f"/admin/users/{admin_a['id']}/status",
        headers=headers_b,
        json={"is_active": False},
    )
    assert deactivate_a_from_b.status_code == 200
    assert deactivate_a_from_b.json()["is_active"] is False

    # Admin A can no longer use admin routes.
    assert client.get("/admin/users", headers=headers_a).status_code == 403


def test_admin_status_toggle_deactivates_and_reactivates_user_login_and_tokens(
    client,
    admin_user,
    create_authenticated_user,
):
    _, admin_headers = admin_user
    user_data, user_headers = create_authenticated_user(
        name="Toggle User",
        email="toggle.user@example.com",
        password="TogglePass123!",
    )

    deactivate_resp = client.patch(
        f"/admin/users/{user_data['id']}/status",
        headers=admin_headers,
        json={"is_active": False},
    )
    assert deactivate_resp.status_code == 200
    assert deactivate_resp.json()["is_active"] is False

    # Existing JWT and fresh login both return 403.
    assert client.get("/auth/me", headers=user_headers).status_code == 403
    login_blocked = client.post(
        "/auth/login",
        data={"username": "toggle.user@example.com", "password": "TogglePass123!"},
    )
    assert login_blocked.status_code == 403

    # Reactivate user -> login and authenticated requests work again.
    reactivate_resp = client.patch(
        f"/admin/users/{user_data['id']}/status",
        headers=admin_headers,
        json={"is_active": True},
    )
    assert reactivate_resp.status_code == 200
    assert reactivate_resp.json()["is_active"] is True

    login_restored = client.post(
        "/auth/login",
        data={"username": "toggle.user@example.com", "password": "TogglePass123!"},
    )
    assert login_restored.status_code == 200
    assert client.get("/auth/me", headers=user_headers).status_code == 200

    assert (
        client.patch(
            "/admin/users/999999/status",
            headers=admin_headers,
            json={"is_active": False},
        ).status_code
        == 404
    )


def test_admin_stats_returns_aggregate_counts_without_private_content(
    client,
    db_session,
    admin_user,
    create_authenticated_user,
    temp_audio_storage,
):
    _, admin_headers = admin_user
    user1, _ = create_authenticated_user(name="Stats User 1", email="stats1@example.com")
    user2, _ = create_authenticated_user(name="Stats User 2", email="stats2@example.com")

    db_user2 = db_session.query(User).filter(User.id == user2["id"]).first()
    assert db_user2 is not None
    db_user2.is_active = False

    rec1 = Recording(
        user_id=user1["id"],
        title="Confidential Board Meeting",
        file_path=str(temp_audio_storage / "u1.wav"),
        duration=12.5,
        source="uploaded",
    )
    rec2 = Recording(
        user_id=user2["id"],
        title="Private Salary Discussion",
        file_path=str(temp_audio_storage / "u2.wav"),
        duration=7.5,
        source="recorded",
    )
    db_session.add_all([rec1, rec2])
    db_session.flush()

    t1 = Transcription(recording_id=rec1.id, status="completed", full_text="Secret transcript text")
    t2 = Transcription(recording_id=rec2.id, status="failed", error_message="err")
    note1 = Note(user_id=user1["id"], title="Private Note Title", content="Secret note body")
    tag1 = Tag(user_id=user1["id"], name="PrivateTag", normalized_name="privatetag")
    item1 = ActionItem(
        user_id=user1["id"],
        recording_id=rec1.id,
        task="Secret action task",
        priority="high",
        status="pending",
    )
    db_session.add_all([t1, t2, note1, tag1, item1])
    db_session.commit()

    resp = client.get("/admin/stats", headers=admin_headers)
    assert resp.status_code == 200
    body = resp.json()

    assert body == {
        "total_users": 3,
        "active_users": 2,
        "inactive_users": 1,
        "admin_users": 1,
        "standard_users": 2,
        "total_recordings": 2,
        "total_recording_duration_seconds": 20.0,
        "total_notes": 1,
        "total_transcriptions": 2,
        "transcriptions_by_status": {
            "pending": 0,
            "processing": 0,
            "completed": 1,
            "failed": 1,
        },
        "total_action_items": 1,
        "total_tags": 1,
    }

    serialized = resp.text
    assert "Confidential Board Meeting" not in serialized
    assert "Secret transcript text" not in serialized
    assert "Private Note Title" not in serialized
    assert "Secret action task" not in serialized
    assert "stats1@example.com" not in serialized


def test_admin_cannot_access_another_users_private_resources(
    client,
    db_session,
    admin_user,
    authenticated_user,
    temp_audio_storage,
):
    _, admin_headers = admin_user
    owner_data, owner_headers = authenticated_user

    # Owner uploads a real recording, creates a note, tag, transcription, and action item.
    upload_resp = client.post(
        "/recordings/upload",
        headers=owner_headers,
        files={"file": ("private.wav", _make_wav_bytes(), "audio/wav")},
        data={"title": "Owner Secret Audio", "source": "uploaded"},
    )
    assert upload_resp.status_code == 201
    recording_id = upload_resp.json()["id"]

    transcription = Transcription(
        recording_id=recording_id,
        status="completed",
        language="en-US",
        full_text="Owner confidential transcript",
    )
    db_session.add(transcription)
    db_session.flush()
    db_session.add(
        TranscriptSegment(
            transcription_id=transcription.id,
            start_sec=0.0,
            end_sec=1.0,
            text="Owner confidential transcript",
        )
    )

    note = Note(
        user_id=owner_data["id"],
        recording_id=recording_id,
        title="Owner Secret Note",
        content="Private thoughts",
    )
    tag = Tag(
        user_id=owner_data["id"],
        name="SecretTag",
        normalized_name="secrettag",
    )
    action_item = ActionItem(
        user_id=owner_data["id"],
        recording_id=recording_id,
        task="Owner private task",
        priority="medium",
        status="pending",
    )
    db_session.add_all([note, tag, action_item])
    db_session.commit()
    db_session.refresh(note)
    db_session.refresh(tag)
    db_session.refresh(action_item)

    # Admin does NOT see owner's records in list or search endpoints.
    assert client.get("/recordings/", headers=admin_headers).json() == []
    assert client.get("/notes/", headers=admin_headers).json() == []
    assert client.get("/tags/", headers=admin_headers).json() == []
    assert client.get("/action-items", headers=admin_headers).json() == []
    search_body = client.get("/search/segments?q=confidential", headers=admin_headers).json()
    assert search_body["items"] == []
    assert search_body["total"] == 0

    # Admin receives 404 on direct owner-scoped endpoints.
    forbidden_or_missing_targets = [
        ("GET", f"/recordings/{recording_id}/audio"),
        ("PATCH", f"/recordings/{recording_id}"),
        ("DELETE", f"/recordings/{recording_id}"),
        ("GET", f"/recordings/{recording_id}/transcription"),
        ("GET", f"/recordings/{recording_id}/transcription/export?format=txt"),
        ("GET", f"/notes/{note.id}"),
        ("PATCH", f"/notes/{note.id}"),
        ("DELETE", f"/notes/{note.id}"),
        ("PATCH", f"/tags/{tag.id}"),
        ("DELETE", f"/tags/{tag.id}"),
        ("PATCH", f"/action-items/{action_item.id}"),
        ("DELETE", f"/action-items/{action_item.id}"),
    ]

    for method, url in forbidden_or_missing_targets:
        payload = None
        if method == "PATCH" and url.startswith("/recordings/"):
            payload = {"title": "Hijacked"}
        elif method == "PATCH" and url.startswith("/notes/"):
            payload = {"title": "Hijacked"}
        elif method == "PATCH" and url.startswith("/tags/"):
            payload = {"name": "Hijacked"}
        elif method == "PATCH" and url.startswith("/action-items/"):
            payload = {"status": "completed"}

        resp = client.request(method, url, headers=admin_headers, json=payload)
        assert resp.status_code == 404, f"Expected 404 for {method} {url}, got {resp.status_code}"

    # Verify owner still has full access and audio file path exists.
    owner_recording = db_session.get(Recording, recording_id)
    assert owner_recording is not None
    assert Path(owner_recording.file_path).is_file()
    assert client.get(f"/notes/{note.id}", headers=owner_headers).status_code == 200


def test_cli_bootstrap_admin_create_and_promote(
    db_session,
    monkeypatch,
    client,
):
    created, action = bootstrap_admin(
        db_session,
        email="  Root.Admin@Example.com ",
        name="Root Admin",
        password="VeryStrongAdminPassword1!",
    )
    assert action == "created"
    assert created.email == "root.admin@example.com"
    assert created.role == ROLE_ADMIN
    assert created.is_active is True
    assert verify_password("VeryStrongAdminPassword1!", created.password_hash)

    # Duplicate email without --promote fails cleanly.
    try:
        bootstrap_admin(
            db_session,
            email="root.admin@example.com",
            name="Root Admin",
            password="VeryStrongAdminPassword1!",
            promote=False,
        )
        raise AssertionError("Expected ValueError for duplicate email without promote=True")
    except ValueError as exc:
        assert "--promote" in str(exc)

    # Promoting a deactivated user without --reactivate is rejected safely.
    reg_resp = client.post(
        "/auth/register",
        json={
            "name": "Regular To Promote",
            "email": "promote.me@example.com",
            "password": "UserPass123!",
        },
    )
    assert reg_resp.status_code == 201
    target = db_session.query(User).filter(User.email == "promote.me@example.com").first()
    assert target is not None
    original_hash = target.password_hash
    target.is_active = False
    db_session.commit()

    try:
        bootstrap_admin(
            db_session,
            email="promote.me@example.com",
            promote=True,
        )
        raise AssertionError("Expected ValueError when promoting a deactivated user without reactivate=True")
    except ValueError as exc:
        assert "--reactivate" in str(exc)

    db_session.refresh(target)
    assert target.role == ROLE_USER
    assert target.is_active is False

    # Passing password without reset_password=True is rejected safely.
    try:
        bootstrap_admin(
            db_session,
            email="promote.me@example.com",
            password="OverwriteAttempt123!",
            promote=True,
            reactivate=True,
        )
        raise AssertionError("Expected ValueError when resetting password without reset_password=True")
    except ValueError as exc:
        assert "--reset-password" in str(exc)

    # Explicit --promote + --reactivate reactivates and promotes without resetting password.
    promoted, promote_action = bootstrap_admin(
        db_session,
        email="promote.me@example.com",
        promote=True,
        reactivate=True,
    )
    assert promote_action == "reactivated+promoted"
    assert promoted.role == ROLE_ADMIN
    assert promoted.is_active is True
    assert promoted.password_hash == original_hash

    # Verify CLI entrypoint using --password-env (no plaintext password on argv).
    monkeypatch.setenv("TEST_CLI_ADMIN_PW", "AnotherStrongPass99!")
    exit_code = create_admin_main(
        [
            "--email",
            "cli.admin@example.com",
            "--name",
            "CLI Admin",
            "--password-env",
            "TEST_CLI_ADMIN_PW",
        ]
    )
    assert exit_code == 0

    cli_user = db_session.query(User).filter(User.email == "cli.admin@example.com").first()
    assert cli_user is not None
    assert cli_user.role == ROLE_ADMIN
    assert cli_user.is_active is True


def test_cli_bootstrap_password_reset_nonexistent_and_db_error_handling(
    db_session,
    monkeypatch,
    capsys,
    client,
):
    reg_resp = client.post(
        "/auth/register",
        json={
            "name": "CLI Reset User",
            "email": "cli.reset@example.com",
            "password": "InitialPassword123!",
        },
    )
    assert reg_resp.status_code == 201
    user = db_session.query(User).filter(User.email == "cli.reset@example.com").first()
    assert user is not None

    # CLI --promote --password-env without --reset-password fails cleanly without modifying password.
    monkeypatch.setenv("CLI_NEW_PASS", "UpdatedAdminPass123!")
    bad_reset_exit = create_admin_main(
        [
            "--email",
            "cli.reset@example.com",
            "--promote",
            "--password-env",
            "CLI_NEW_PASS",
        ]
    )
    assert bad_reset_exit == 1
    captured = capsys.readouterr()
    assert "--reset-password" in captured.err

    db_session.refresh(user)
    assert user.role == ROLE_USER
    assert verify_password("InitialPassword123!", user.password_hash)

    # CLI --promote --reset-password --password-env updates both role and password safely.
    ok_reset_exit = create_admin_main(
        [
            "--email",
            "cli.reset@example.com",
            "--promote",
            "--reset-password",
            "--password-env",
            "CLI_NEW_PASS",
        ]
    )
    assert ok_reset_exit == 0
    captured = capsys.readouterr()
    assert "UpdatedAdminPass123!" not in captured.out
    assert "UpdatedAdminPass123!" not in captured.err

    db_session.refresh(user)
    assert user.role == ROLE_ADMIN
    assert verify_password("UpdatedAdminPass123!", user.password_hash)

    # --promote on nonexistent email returns non-zero and does not create user.
    missing_exit = create_admin_main(
        [
            "--email",
            "nonexistent.admin@example.com",
            "--promote",
        ]
    )
    assert missing_exit == 1
    assert (
        db_session.query(User)
        .filter(User.email == "nonexistent.admin@example.com")
        .first()
        is None
    )

    # IntegrityError (e.g. concurrent insert race) converts cleanly to ValueError + rollback.
    rollback_calls = 0
    original_rollback = db_session.rollback

    def _counting_rollback():
        nonlocal rollback_calls
        rollback_calls += 1
        return original_rollback()

    def _raise_integrity():
        raise IntegrityError("INSERT INTO users", {}, Exception("unique violation"))

    monkeypatch.setattr(db_session, "rollback", _counting_rollback)
    monkeypatch.setattr(db_session, "commit", _raise_integrity)

    try:
        bootstrap_admin(
            db_session,
            email="race.admin@example.com",
            name="Race Admin",
            password="StrongPassword123!",
        )
        raise AssertionError("Expected ValueError on IntegrityError")
    except ValueError as exc:
        assert "already exists" in str(exc)
    assert rollback_calls >= 1

    # Unexpected SQLAlchemyError in main() returns exit code 1 with sanitized stderr (no raw DB traceback).
    class _FailingSession:
        def query(self, *args, **kwargs):
            raise OperationalError("SELECT 1", {}, Exception("secret-internal-dsn"))

        def rollback(self):
            pass

        def close(self):
            pass

    monkeypatch.setenv("CLI_FAIL_PW", "AnotherStrongPass1!")
    monkeypatch.setattr("scripts.create_admin.SessionLocal", lambda: _FailingSession())
    fail_exit = create_admin_main(
        [
            "--email",
            "db.fail@example.com",
            "--name",
            "DB Fail",
            "--password-env",
            "CLI_FAIL_PW",
        ]
    )
    assert fail_exit == 1
    captured = capsys.readouterr()
    assert "secret-internal-dsn" not in captured.err
    assert "Traceback" not in captured.err
    assert "Error:" in captured.err


def test_revoked_admin_mid_request_is_blocked_with_populate_existing_and_lock(
    client,
    db_session,
    db_session_factory,
    create_admin_user,
    create_authenticated_user,
    monkeypatch,
):
    """Simulate TOCTOU revocation between get_current_user() and _load_admin_mutation_context()."""
    acting_admin, acting_headers = create_admin_user(email="toctou.acting@example.com")
    other_admin, _ = create_admin_user(email="toctou.other@example.com")
    target_user, _ = create_authenticated_user(email="toctou.target@example.com")

    original_loader = admin_router._load_admin_mutation_context

    def _revoke_role_before_lock(db, *, user_id, current_admin_id):
        # Simulate another committed transaction demoting acting_admin AFTER get_current_user()
        # already cached acting_admin(role='ADMIN', is_active=True) in `db`'s identity map.
        concurrent_db = db_session_factory()
        try:
            row = concurrent_db.query(User).filter(User.id == acting_admin["id"]).first()
            assert row is not None
            row.role = ROLE_USER
            concurrent_db.commit()
        finally:
            concurrent_db.close()

        return original_loader(db, user_id=user_id, current_admin_id=current_admin_id)

    monkeypatch.setattr(admin_router, "_load_admin_mutation_context", _revoke_role_before_lock)

    # 1. Revoked admin cannot promote another user mid-flight.
    promote_resp = client.patch(
        f"/admin/users/{target_user['id']}/role",
        headers=acting_headers,
        json={"role": ROLE_ADMIN},
    )
    assert promote_resp.status_code == 403
    assert promote_resp.json() == {"detail": "Admin privileges required"}

    db_session.expire_all()
    assert db_session.get(User, target_user["id"]).role == ROLE_USER

    # Restore acting_admin to ADMIN, then test concurrent deactivation + self-target identity-map refresh.
    db_acting = db_session.get(User, acting_admin["id"])
    assert db_acting is not None
    db_acting.role = ROLE_ADMIN
    db_session.commit()

    def _deactivate_before_lock(db, *, user_id, current_admin_id):
        concurrent_db = db_session_factory()
        try:
            row = concurrent_db.query(User).filter(User.id == acting_admin["id"]).first()
            assert row is not None
            row.is_active = False
            concurrent_db.commit()
        finally:
            concurrent_db.close()

        return original_loader(db, user_id=user_id, current_admin_id=current_admin_id)

    monkeypatch.setattr(admin_router, "_load_admin_mutation_context", _deactivate_before_lock)

    # Even targeting own ID with {"is_active": True} must refresh identity map and fail with 403.
    self_reactivate_resp = client.patch(
        f"/admin/users/{acting_admin['id']}/status",
        headers=acting_headers,
        json={"is_active": True},
    )
    assert self_reactivate_resp.status_code == 403
    assert self_reactivate_resp.json() == {"detail": "Account is deactivated"}

    db_session.expire_all()
    assert db_session.get(User, acting_admin["id"]).is_active is False
    assert db_session.get(User, other_admin["id"]).is_active is True


def test_concurrent_admins_cannot_demote_or_deactivate_to_zero_active_admins(
    client,
    db_session,
    create_admin_user,
):
    admin_a, headers_a = create_admin_user(email="concurrent.a@example.com")
    admin_b, headers_b = create_admin_user(email="concurrent.b@example.com")

    barrier = threading.Barrier(2)

    def _call_patch(url: str, headers: dict[str, str], payload: dict):
        with TestClient(app) as thread_client:
            barrier.wait(timeout=5)
            return thread_client.patch(url, headers=headers, json=payload)

    # Concurrent cross-demotion: at most one can succeed (200), the other must get 409 (or 403 if acting admin lost role first).
    with ThreadPoolExecutor(max_workers=2) as pool:
        fut_a = pool.submit(
            _call_patch,
            f"/admin/users/{admin_b['id']}/role",
            headers_a,
            {"role": "USER"},
        )
        fut_b = pool.submit(
            _call_patch,
            f"/admin/users/{admin_a['id']}/role",
            headers_b,
            {"role": "USER"},
        )
        resp_a = fut_a.result()
        resp_b = fut_b.result()

    statuses = sorted([resp_a.status_code, resp_b.status_code])
    assert statuses in ([200, 403], [200, 409])

    db_session.expire_all()
    active_admins = (
        db_session.query(User)
        .filter(User.role == ROLE_ADMIN, User.is_active.is_(True))
        .all()
    )
    assert len(active_admins) >= 1

    # Reset both to active ADMIN and repeat for concurrent cross-deactivation.
    for row in db_session.query(User).filter(User.id.in_([admin_a["id"], admin_b["id"]])).all():
        row.role = ROLE_ADMIN
        row.is_active = True
    db_session.commit()

    barrier2 = threading.Barrier(2)

    def _call_status_patch(url: str, headers: dict[str, str], payload: dict):
        with TestClient(app) as thread_client:
            barrier2.wait(timeout=5)
            return thread_client.patch(url, headers=headers, json=payload)

    with ThreadPoolExecutor(max_workers=2) as pool:
        fut_a2 = pool.submit(
            _call_status_patch,
            f"/admin/users/{admin_b['id']}/status",
            headers_a,
            {"is_active": False},
        )
        fut_b2 = pool.submit(
            _call_status_patch,
            f"/admin/users/{admin_a['id']}/status",
            headers_b,
            {"is_active": False},
        )
        resp_a2 = fut_a2.result()
        resp_b2 = fut_b2.result()

    statuses2 = sorted([resp_a2.status_code, resp_b2.status_code])
    assert statuses2 in ([200, 403], [200, 409])

    db_session.expire_all()
    active_admins_after = (
        db_session.query(User)
        .filter(User.role == ROLE_ADMIN, User.is_active.is_(True))
        .all()
    )
    assert len(active_admins_after) >= 1


def test_admin_mutation_rolls_back_cleanly_when_commit_fails(
    client,
    db_session,
    admin_user,
    create_authenticated_user,
    monkeypatch,
):
    _, admin_headers = admin_user
    target_data, _ = create_authenticated_user(email="rollback.target@example.com")

    from sqlalchemy.orm import Session as OrmSession

    rollback_count = 0
    original_rollback = OrmSession.rollback

    def _tracked_rollback(self):
        nonlocal rollback_count
        rollback_count += 1
        return original_rollback(self)

    def _failing_commit(self):
        raise OperationalError("COMMIT", {}, Exception("simulated db failure"))

    monkeypatch.setattr(OrmSession, "rollback", _tracked_rollback)
    monkeypatch.setattr(OrmSession, "commit", _failing_commit)

    role_resp = client.patch(
        f"/admin/users/{target_data['id']}/role",
        headers=admin_headers,
        json={"role": "ADMIN"},
    )
    assert role_resp.status_code == 500
    assert role_resp.json() == {"detail": "Unable to update user role."}
    assert "simulated db failure" not in role_resp.text

    status_resp = client.patch(
        f"/admin/users/{target_data['id']}/status",
        headers=admin_headers,
        json={"is_active": False},
    )
    assert status_resp.status_code == 500
    assert status_resp.json() == {"detail": "Unable to update user status."}
    assert "simulated db failure" not in status_resp.text
    assert rollback_count >= 2

    db_session.expire_all()
    target = db_session.get(User, target_data["id"])
    assert target is not None
    assert target.role == ROLE_USER
    assert target.is_active is True
