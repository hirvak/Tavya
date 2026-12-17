"""Service helpers for recording immutable, non-sensitive admin audit logs."""

import math
from typing import Any

from sqlalchemy.orm import Session

from app.core.constants import VALID_AUDIT_ACTIONS
from app.models.admin_audit_log import AdminAuditLog


ALLOWED_AUDIT_DETAIL_KEYS = frozenset({"field", "target_email"})

_SENSITIVE_VALUE_PREFIXES = (
    "$argon2",
    "$2a$",
    "$2b$",
    "$2y$",
    "bearer ",
    "eyj",
)

_SENSITIVE_VALUE_MARKERS = (
    "password=",
    "secret=",
    "api_key=",
    "apikey=",
    "access_token=",
    "authorization:",
)


def _is_sensitive_string(value: str) -> bool:
    lowered = value.strip().lower()
    if any(lowered.startswith(prefix) for prefix in _SENSITIVE_VALUE_PREFIXES):
        return True
    return any(marker in lowered for marker in _SENSITIVE_VALUE_MARKERS)


def _sanitize_audit_details(details: dict[str, Any] | None) -> dict[str, Any] | None:
    """Keep only allowlisted keys with finite scalar values and no sensitive data."""
    if not isinstance(details, dict) or not details:
        return None

    cleaned: dict[str, Any] = {}
    for raw_key, value in details.items():
        if not isinstance(raw_key, str):
            continue
        key = raw_key.strip()
        if key not in ALLOWED_AUDIT_DETAIL_KEYS:
            continue

        if value is None or isinstance(value, bool):
            cleaned[key] = value
        elif isinstance(value, int):
            cleaned[key] = value
        elif isinstance(value, float):
            if math.isfinite(value):
                cleaned[key] = value
        elif isinstance(value, str):
            if not _is_sensitive_string(value):
                cleaned[key] = value[:255]

    return cleaned or None


def record_admin_audit_log(
    db: Session,
    *,
    actor_user_id: int,
    action: str,
    target_user_id: int | None = None,
    previous_value: str | None = None,
    new_value: str | None = None,
    details: dict[str, Any] | None = None,
) -> AdminAuditLog:
    """Stage and flush an AdminAuditLog row inside the caller's active transaction."""
    if action not in VALID_AUDIT_ACTIONS:
        raise ValueError(f"Unsupported audit action: {action}")

    entry = AdminAuditLog(
        actor_user_id=actor_user_id,
        action=action,
        target_user_id=target_user_id,
        previous_value=previous_value,
        new_value=new_value,
        details=_sanitize_audit_details(details),
    )
    db.add(entry)
    db.flush()
    return entry
