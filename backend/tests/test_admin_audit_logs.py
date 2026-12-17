"""Backend tests for immutable admin activity / audit logs."""

import math
from datetime import datetime, timedelta, timezone
from urllib.parse import quote

from sqlalchemy.exc import SQLAlchemyError

from app.core.constants import (
    AUDIT_ACTION_DEACTIVATE_USER,
    AUDIT_ACTION_DEMOTE_USER,
    AUDIT_ACTION_PROMOTE_ADMIN,
    AUDIT_ACTION_REACTIVATE_USER,
    ROLE_ADMIN,
    ROLE_USER,
)
from app.models.admin_audit_log import AdminAuditLog
from app.models.user import User
from app.routers import admin as admin_router
from app.services.audit_service import _sanitize_audit_details, record_admin_audit_log


def test_audit_logs_require_admin_authorization(client, authenticated_user):
    _, user_headers = authenticated_user

    unauth = client.get("/admin/audit-logs")
    assert unauth.status_code == 401

    forbidden = client.get("/admin/audit-logs", headers=user_headers)
    assert forbidden.status_code == 403
    assert forbidden.json() == {"detail": "Admin privileges required"}


def test_audit_logs_recorded_for_all_supported_actions_with_actor_and_values(
    client,
    db_session,
    create_admin_user,
    create_authenticated_user,
):
    admin_one, headers_one = create_admin_user(name="Admin One", email="audit.admin1@example.com")
    admin_two, headers_two = create_admin_user(name="Admin Two", email="audit.admin2@example.com")
    target, _ = create_authenticated_user(name="Target Account", email="audit.target@example.com")

    # 1. Promote USER -> ADMIN (actor = admin_one; spoofed actor_user_id in body ignored if passed)
    promote_resp = client.patch(
        f"/admin/users/{target['id']}/role",
        headers=headers_one,
        json={"role": ROLE_ADMIN, "actor_user_id": admin_two["id"]},
    )
    assert promote_resp.status_code == 200

    # 2. Demote ADMIN -> USER (actor = admin_two)
    demote_resp = client.patch(
        f"/admin/users/{target['id']}/role",
        headers=headers_two,
        json={"role": ROLE_USER},
    )
    assert demote_resp.status_code == 200

    # 3. Deactivate active user (actor = admin_one)
    deactivate_resp = client.patch(
        f"/admin/users/{target['id']}/status",
        headers=headers_one,
        json={"is_active": False},
    )
    assert deactivate_resp.status_code == 200

    # 4. Reactivate inactive user (actor = admin_two)
    reactivate_resp = client.patch(
        f"/admin/users/{target['id']}/status",
        headers=headers_two,
        json={"is_active": True},
    )
    assert reactivate_resp.status_code == 200

    # No-op calls should not create duplicate audit rows.
    noop_role = client.patch(
        f"/admin/users/{target['id']}/role",
        headers=headers_one,
        json={"role": ROLE_USER},
    )
    assert noop_role.status_code == 200

    logs_resp = client.get("/admin/audit-logs", headers=headers_one)
    assert logs_resp.status_code == 200
    body = logs_resp.json()
    assert body["total"] == 4
    logs = body["logs"]
    assert len(logs) == 4

    # Ordered newest-first: reactivate -> deactivate -> demote -> promote
    assert [item["action"] for item in logs] == [
        AUDIT_ACTION_REACTIVATE_USER,
        AUDIT_ACTION_DEACTIVATE_USER,
        AUDIT_ACTION_DEMOTE_USER,
        AUDIT_ACTION_PROMOTE_ADMIN,
    ]

    assert logs[0]["actor_user_id"] == admin_two["id"]
    assert logs[0]["previous_value"] == "inactive"
    assert logs[0]["new_value"] == "active"

    assert logs[1]["actor_user_id"] == admin_one["id"]
    assert logs[1]["previous_value"] == "active"
    assert logs[1]["new_value"] == "inactive"

    assert logs[2]["actor_user_id"] == admin_two["id"]
    assert logs[2]["previous_value"] == ROLE_ADMIN
    assert logs[2]["new_value"] == ROLE_USER

    assert logs[3]["actor_user_id"] == admin_one["id"]
    assert logs[3]["target_user_id"] == target["id"]
    assert logs[3]["previous_value"] == ROLE_USER
    assert logs[3]["new_value"] == ROLE_ADMIN

    # Audit persistence verified in DB and preserved even if target user is deactivated again.
    client.patch(
        f"/admin/users/{target['id']}/status",
        headers=headers_one,
        json={"is_active": False},
    )
    assert db_session.query(AdminAuditLog).count() == 5
    after_deact = client.get(
        f"/admin/audit-logs?target_user_id={target['id']}",
        headers=headers_one,
    )
    assert after_deact.status_code == 200
    assert after_deact.json()["total"] == 5
    assert after_deact.json()["logs"][0]["target_user"]["is_active"] is False


def test_audit_failure_rolls_back_admin_mutation_atomically(
    client,
    db_session,
    admin_user,
    create_authenticated_user,
    monkeypatch,
):
    _, admin_headers = admin_user
    target, _ = create_authenticated_user(email="atomic.target@example.com")

    def _failing_audit(*args, **kwargs):
        raise SQLAlchemyError("simulated audit persistence failure")

    monkeypatch.setattr(admin_router, "record_admin_audit_log", _failing_audit)

    role_resp = client.patch(
        f"/admin/users/{target['id']}/role",
        headers=admin_headers,
        json={"role": ROLE_ADMIN},
    )
    assert role_resp.status_code == 500
    assert role_resp.json() == {"detail": "Unable to update user role."}

    status_resp = client.patch(
        f"/admin/users/{target['id']}/status",
        headers=admin_headers,
        json={"is_active": False},
    )
    assert status_resp.status_code == 500
    assert status_resp.json() == {"detail": "Unable to update user status."}

    db_session.expire_all()
    persisted_target = db_session.get(User, target["id"])
    assert persisted_target is not None
    assert persisted_target.role == ROLE_USER
    assert persisted_target.is_active is True
    assert db_session.query(AdminAuditLog).count() == 0


def test_audit_logs_filtering_date_range_and_pagination(
    client,
    db_session,
    create_admin_user,
    create_authenticated_user,
):
    admin_a, headers_a = create_admin_user(name="Alpha Admin", email="alpha.admin@example.com")
    admin_b, headers_b = create_admin_user(name="Beta Admin", email="beta.admin@example.com")
    user_x, _ = create_authenticated_user(name="Xavier User", email="xavier@example.com")
    user_y, _ = create_authenticated_user(name="Yvonne User", email="yvonne@example.com")

    assert (
        client.patch(
            f"/admin/users/{user_x['id']}/role",
            headers=headers_a,
            json={"role": ROLE_ADMIN},
        ).status_code
        == 200
    )
    assert (
        client.patch(
            f"/admin/users/{user_y['id']}/status",
            headers=headers_b,
            json={"is_active": False},
        ).status_code
        == 200
    )
    assert (
        client.patch(
            f"/admin/users/{user_y['id']}/status",
            headers=headers_a,
            json={"is_active": True},
        ).status_code
        == 200
    )

    # Shift the oldest log back 5 days in DB to verify date range filtering.
    oldest = db_session.query(AdminAuditLog).order_by(AdminAuditLog.id.asc()).first()
    assert oldest is not None
    five_days_ago = datetime.now(timezone.utc) - timedelta(days=5)
    oldest.created_at = five_days_ago
    db_session.commit()

    # Action filter
    by_action = client.get(
        f"/admin/audit-logs?action={AUDIT_ACTION_DEACTIVATE_USER}",
        headers=headers_a,
    )
    assert by_action.status_code == 200
    assert by_action.json()["total"] == 1
    assert by_action.json()["logs"][0]["target_user_id"] == user_y["id"]

    # Actor filter (ID and query string)
    by_actor_id = client.get(
        f"/admin/audit-logs?actor_user_id={admin_b['id']}",
        headers=headers_a,
    )
    assert by_actor_id.status_code == 200
    assert by_actor_id.json()["total"] == 1
    assert by_actor_id.json()["logs"][0]["actor_user_id"] == admin_b["id"]

    by_actor_q = client.get("/admin/audit-logs?actor_q=Alpha", headers=headers_a)
    assert by_actor_q.status_code == 200
    assert by_actor_q.json()["total"] == 2

    # Target filter (ID and query string)
    by_target_q = client.get("/admin/audit-logs?target_q=xavier", headers=headers_a)
    assert by_target_q.status_code == 200
    assert by_target_q.json()["total"] == 1
    assert by_target_q.json()["logs"][0]["target_user_id"] == user_x["id"]

    # Date range filter (today only excludes 5-days-ago entry)
    today_iso = datetime.now(timezone.utc).date().isoformat()
    today_only = client.get(
        f"/admin/audit-logs?date_from={today_iso}&date_to={today_iso}",
        headers=headers_a,
    )
    assert today_only.status_code == 200
    assert today_only.json()["total"] == 2

    # Invalid reversed date range returns 422
    bad_range = client.get(
        "/admin/audit-logs?date_from=2026-12-20&date_to=2026-12-10",
        headers=headers_a,
    )
    assert bad_range.status_code == 422

    # Pagination
    page1 = client.get("/admin/audit-logs?limit=2&offset=0", headers=headers_a)
    page2 = client.get("/admin/audit-logs?limit=2&offset=2", headers=headers_a)
    assert page1.status_code == 200
    assert page2.status_code == 200
    assert page1.json()["total"] == 3
    assert len(page1.json()["logs"]) == 2
    assert len(page2.json()["logs"]) == 1
    assert page1.json()["logs"][0]["id"] > page1.json()["logs"][1]["id"] > page2.json()["logs"][0]["id"]


def test_audit_logs_are_immutable_and_exclude_sensitive_data(
    client,
    db_session,
    admin_user,
    create_authenticated_user,
):
    admin_data, admin_headers = admin_user
    target, _ = create_authenticated_user(email="sensitive.check@example.com")

    client.patch(
        f"/admin/users/{target['id']}/role",
        headers=admin_headers,
        json={"role": ROLE_ADMIN},
    )

    # Attempt to mutate or delete audit logs via API -> blocked (405 Method Not Allowed or 404).
    log_row = db_session.query(AdminAuditLog).first()
    assert log_row is not None

    assert client.post("/admin/audit-logs", headers=admin_headers, json={"action": "FAKE"}).status_code in (404, 405)
    assert client.put(f"/admin/audit-logs/{log_row.id}", headers=admin_headers, json={}).status_code in (404, 405)
    assert client.patch(f"/admin/audit-logs/{log_row.id}", headers=admin_headers, json={}).status_code in (404, 405)
    assert client.delete(f"/admin/audit-logs/{log_row.id}", headers=admin_headers).status_code in (404, 405)

    # Direct service metadata sanitizer drops forbidden sensitive keys.
    sanitized_entry = record_admin_audit_log(
        db_session,
        actor_user_id=admin_data["id"],
        action=AUDIT_ACTION_PROMOTE_ADMIN,
        target_user_id=target["id"],
        previous_value=ROLE_USER,
        new_value=ROLE_ADMIN,
        details={
            "field": "role",
            "password": "secret-password",
            "password_hash": "$argon2id$secret",
            "jwt_token": "eyJhbGciOi...",
            "api_key": "azure-key-123",
            "transcript": "private transcript",
            "note_content": "private note",
        },
    )
    db_session.commit()
    assert sanitized_entry.details == {"field": "role"}

    resp = client.get("/admin/audit-logs", headers=admin_headers)
    assert resp.status_code == 200
    serialized = resp.text
    for forbidden_marker in (
        "password_hash",
        "$argon2",
        "secret-password",
        "eyJhbGciOi",
        "azure-key-123",
        "private transcript",
        "private note",
    ):
        assert forbidden_marker not in serialized


def test_audit_metadata_sanitization_strict_allowlist_and_edge_values():
    # Reject non-allowlisted keys, nested structures, non-finite floats, and sensitive strings.
    assert _sanitize_audit_details(None) is None
    assert _sanitize_audit_details({}) is None
    assert _sanitize_audit_details(["not", "a", "dict"]) is None  # type: ignore[arg-type]

    assert (
        _sanitize_audit_details(
            {
                "unexpected_key": "value",
                "reason": "custom text",
                "field": {"nested": "dict"},
                "target_email": ["nested", "list"],
            }
        )
        is None
    )

    assert _sanitize_audit_details({"field": float("nan")}) is None
    assert _sanitize_audit_details({"field": float("inf")}) is None
    assert _sanitize_audit_details({"field": -math.inf}) is None
    assert _sanitize_audit_details({"field": "$argon2id$v=19$secret"}) is None
    assert _sanitize_audit_details({"field": "Bearer eyJhbGciOiJIUzI1NiJ9"}) is None
    assert _sanitize_audit_details({"target_email": "password=12345"}) is None

    long_email = ("a" * 300) + "@example.com"
    cleaned = _sanitize_audit_details(
        {
            "field": "role",
            "target_email": long_email,
            "extra_ignored": 42,
        }
    )
    assert cleaned is not None
    assert set(cleaned.keys()) == {"field", "target_email"}
    assert cleaned["field"] == "role"
    assert len(cleaned["target_email"]) == 255


def test_audit_logs_timezone_boundaries_utc_and_plus_0530(
    client,
    db_session,
    admin_user,
    create_authenticated_user,
):
    _, admin_headers = admin_user
    target_a, _ = create_authenticated_user(email="tz.a@example.com")
    target_b, _ = create_authenticated_user(email="tz.b@example.com")

    assert (
        client.patch(
            f"/admin/users/{target_a['id']}/role",
            headers=admin_headers,
            json={"role": ROLE_ADMIN},
        ).status_code
        == 200
    )
    assert (
        client.patch(
            f"/admin/users/{target_b['id']}/status",
            headers=admin_headers,
            json={"is_active": False},
        ).status_code
        == 200
    )

    logs = db_session.query(AdminAuditLog).order_by(AdminAuditLog.id.asc()).all()
    assert len(logs) == 2

    # Log 0: 2026-12-16T20:00:00Z == 2026-12-17T01:30:00+05:30 (Dec 16 UTC, Dec 17 in UTC+05:30)
    # Log 1: 2026-12-17T20:00:00Z == 2026-12-18T01:30:00+05:30 (Dec 17 UTC, Dec 18 in UTC+05:30)
    logs[0].created_at = datetime(2026, 12, 16, 20, 0, 0, tzinfo=timezone.utc)
    logs[1].created_at = datetime(2026, 12, 17, 20, 0, 0, tzinfo=timezone.utc)
    db_session.commit()

    # UTC calendar day 2026-12-17 (date-only and explicit UTC bounds) matches ONLY Log 1.
    utc_date_only = client.get(
        "/admin/audit-logs?date_from=2026-12-17&date_to=2026-12-17",
        headers=admin_headers,
    )
    assert utc_date_only.status_code == 200
    assert utc_date_only.json()["total"] == 1
    assert utc_date_only.json()["logs"][0]["id"] == logs[1].id

    utc_explicit = client.get(
        "/admin/audit-logs?date_from=2026-12-17T00:00:00.000Z&date_to=2026-12-17T23:59:59.999Z",
        headers=admin_headers,
    )
    assert utc_explicit.status_code == 200
    assert utc_explicit.json()["total"] == 1
    assert utc_explicit.json()["logs"][0]["id"] == logs[1].id

    # UTC+05:30 calendar day 2026-12-17 matches ONLY Log 0 (whether sent with +05:30 offset or converted UTC Z).
    ist_start = quote("2026-12-17T00:00:00+05:30", safe="")
    ist_end = quote("2026-12-17T23:59:59.999+05:30", safe="")
    ist_explicit = client.get(
        f"/admin/audit-logs?date_from={ist_start}&date_to={ist_end}",
        headers=admin_headers,
    )
    assert ist_explicit.status_code == 200
    assert ist_explicit.json()["total"] == 1
    assert ist_explicit.json()["logs"][0]["id"] == logs[0].id

    ist_as_utc_iso = client.get(
        "/admin/audit-logs?date_from=2026-12-16T18:30:00.000Z&date_to=2026-12-17T18:29:59.999Z",
        headers=admin_headers,
    )
    assert ist_as_utc_iso.status_code == 200
    assert ist_as_utc_iso.json()["total"] == 1
    assert ist_as_utc_iso.json()["logs"][0]["id"] == logs[0].id
