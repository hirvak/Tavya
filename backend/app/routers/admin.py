"""Administrative RBAC endpoints for user management and application statistics."""

from datetime import date, datetime, time, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import and_, func, or_
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, aliased

from app.core.constants import (
    AUDIT_ACTION_DEACTIVATE_USER,
    AUDIT_ACTION_DEMOTE_USER,
    AUDIT_ACTION_PROMOTE_ADMIN,
    AUDIT_ACTION_REACTIVATE_USER,
    ROLE_ADMIN,
    ROLE_USER,
)
from app.db import get_db
from app.dependencies import require_admin
from app.models.action_item import ActionItem
from app.models.admin_audit_log import AdminAuditLog
from app.models.note import Note
from app.models.recording import Recording
from app.models.tag import Tag
from app.models.transcription import Transcription
from app.models.user import User
from app.schemas.admin import (
    AdminAuditAction,
    AdminAuditLogListResponse,
    AdminStatsResponse,
    AdminUserListResponse,
    AdminUserResponse,
    AdminUserRoleUpdate,
    AdminUserStatusUpdate,
)
from app.services.audit_service import record_admin_audit_log


router = APIRouter(
    prefix="/admin",
    tags=["Admin"],
    dependencies=[Depends(require_admin)],
)


def _escape_like_pattern(value: str) -> str:
    return (
        value.replace("\\", "\\\\")
        .replace("%", "\\%")
        .replace("_", "\\_")
    )


def _load_admin_mutation_context(
    db: Session,
    *,
    user_id: int,
    current_admin_id: int,
) -> tuple[User, User, int]:
    """Lock acting admin, target user, and active admins deterministically to prevent races.

    Uses populate_existing() so attributes loaded earlier in get_current_user() are
    refreshed from the locked PostgreSQL rows, preventing TOCTOU privilege bypasses and
    identity-map staleness.
    """
    locked_users = (
        db.query(User)
        .filter(
            or_(
                User.id == user_id,
                User.id == current_admin_id,
                and_(
                    User.role == ROLE_ADMIN,
                    User.is_active.is_(True),
                ),
            )
        )
        .order_by(User.id.asc())
        .populate_existing()
        .with_for_update()
        .all()
    )

    acting_admin = next((user for user in locked_users if user.id == current_admin_id), None)
    if acting_admin is None:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not acting_admin.is_active:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is deactivated",
        )

    if acting_admin.role != ROLE_ADMIN:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin privileges required",
        )

    target_user = next((user for user in locked_users if user.id == user_id), None)
    if target_user is None:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found.",
        )

    active_admin_count = sum(
        1
        for user in locked_users
        if user.role == ROLE_ADMIN and user.is_active
    )
    return acting_admin, target_user, active_admin_count


@router.get("/users", response_model=AdminUserListResponse)
def list_users(
    role: Literal["USER", "ADMIN"] | None = Query(default=None),
    is_active: bool | None = Query(default=None),
    q: str | None = Query(default=None, max_length=100),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
):
    """List registered user account metadata without exposing private content."""
    query = db.query(User)

    if role is not None:
        query = query.filter(User.role == role)

    if is_active is not None:
        query = query.filter(User.is_active.is_(is_active))

    if q is not None and q.strip():
        pattern = f"%{_escape_like_pattern(q.strip())}%"
        query = query.filter(
            or_(
                User.name.ilike(pattern, escape="\\"),
                User.email.ilike(pattern, escape="\\"),
            )
        )

    total = query.count()
    users = (
        query.order_by(User.created_at.desc(), User.id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )

    return AdminUserListResponse(
        users=users,
        total=total,
        limit=limit,
        offset=offset,
    )


@router.patch("/users/{user_id}/role", response_model=AdminUserResponse)
def update_user_role(
    user_id: int,
    payload: AdminUserRoleUpdate,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    """Assign USER or ADMIN role while guarding against self-demotion and zero admins."""
    acting_admin, target_user, active_admin_count = _load_admin_mutation_context(
        db,
        user_id=user_id,
        current_admin_id=current_admin.id,
    )

    if target_user.id == acting_admin.id and payload.role != ROLE_ADMIN:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Administrators cannot remove their own admin role.",
        )

    if (
        target_user.role == ROLE_ADMIN
        and target_user.is_active
        and payload.role != ROLE_ADMIN
        and active_admin_count <= 1
    ):
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot demote the last active administrator.",
        )

    previous_role = target_user.role

    try:
        target_user.role = payload.role
        if previous_role != payload.role:
            audit_action = (
                AUDIT_ACTION_PROMOTE_ADMIN
                if payload.role == ROLE_ADMIN
                else AUDIT_ACTION_DEMOTE_USER
            )
            record_admin_audit_log(
                db,
                actor_user_id=acting_admin.id,
                action=audit_action,
                target_user_id=target_user.id,
                previous_value=previous_role,
                new_value=payload.role,
                details={
                    "field": "role",
                    "target_email": target_user.email,
                },
            )
        db.commit()
        db.refresh(target_user)
    except (SQLAlchemyError, ValueError, RuntimeError) as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to update user role.",
        ) from exc

    return target_user


@router.patch("/users/{user_id}/status", response_model=AdminUserResponse)
def update_user_status(
    user_id: int,
    payload: AdminUserStatusUpdate,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    """Activate or deactivate an account while protecting the last active administrator."""
    acting_admin, target_user, active_admin_count = _load_admin_mutation_context(
        db,
        user_id=user_id,
        current_admin_id=current_admin.id,
    )

    if target_user.id == acting_admin.id and not payload.is_active:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Administrators cannot deactivate their own account.",
        )

    if (
        target_user.role == ROLE_ADMIN
        and target_user.is_active
        and not payload.is_active
        and active_admin_count <= 1
    ):
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot deactivate the last active administrator.",
        )

    previous_active = target_user.is_active

    try:
        target_user.is_active = payload.is_active
        if previous_active != payload.is_active:
            audit_action = (
                AUDIT_ACTION_REACTIVATE_USER
                if payload.is_active
                else AUDIT_ACTION_DEACTIVATE_USER
            )
            record_admin_audit_log(
                db,
                actor_user_id=acting_admin.id,
                action=audit_action,
                target_user_id=target_user.id,
                previous_value="active" if previous_active else "inactive",
                new_value="active" if payload.is_active else "inactive",
                details={
                    "field": "is_active",
                    "target_email": target_user.email,
                },
            )
        db.commit()
        db.refresh(target_user)
    except (SQLAlchemyError, ValueError, RuntimeError) as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to update user status.",
        ) from exc

    return target_user


@router.get("/stats", response_model=AdminStatsResponse)
def get_application_stats(
    db: Session = Depends(get_db),
):
    """Return aggregate application-level metrics without exposing private user content."""
    total_users = db.query(func.count(User.id)).scalar() or 0
    active_users = (
        db.query(func.count(User.id))
        .filter(User.is_active.is_(True))
        .scalar()
        or 0
    )
    inactive_users = total_users - active_users
    admin_users = (
        db.query(func.count(User.id))
        .filter(User.role == ROLE_ADMIN)
        .scalar()
        or 0
    )
    standard_users = (
        db.query(func.count(User.id))
        .filter(User.role == ROLE_USER)
        .scalar()
        or 0
    )

    total_recordings, total_duration = db.query(
        func.count(Recording.id),
        func.coalesce(func.sum(Recording.duration), 0.0),
    ).one()

    total_notes = db.query(func.count(Note.id)).scalar() or 0

    status_rows = (
        db.query(Transcription.status, func.count(Transcription.id))
        .group_by(Transcription.status)
        .all()
    )
    transcriptions_by_status = {
        "pending": 0,
        "processing": 0,
        "completed": 0,
        "failed": 0,
    }
    for row_status, count in status_rows:
        transcriptions_by_status[row_status] = count

    total_transcriptions = sum(transcriptions_by_status.values())
    total_action_items = db.query(func.count(ActionItem.id)).scalar() or 0
    total_tags = db.query(func.count(Tag.id)).scalar() or 0

    return AdminStatsResponse(
        total_users=total_users,
        active_users=active_users,
        inactive_users=inactive_users,
        admin_users=admin_users,
        standard_users=standard_users,
        total_recordings=total_recordings or 0,
        total_recording_duration_seconds=round(float(total_duration or 0.0), 2),
        total_notes=total_notes,
        total_transcriptions=total_transcriptions,
        transcriptions_by_status=transcriptions_by_status,
        total_action_items=total_action_items,
        total_tags=total_tags,
    )


def _parse_audit_date_bound(
    raw_value: str,
    *,
    is_end: bool,
) -> tuple[datetime, bool]:
    """Parse YYYY-MM-DD (inclusive day) or ISO datetime; returns (utc_dt, is_exclusive_upper)."""
    cleaned = raw_value.strip()
    try:
        parsed_date = date.fromisoformat(cleaned)
    except ValueError:
        parsed_date = None

    if parsed_date is not None and len(cleaned) == 10:
        base_dt = datetime.combine(parsed_date, time.min, tzinfo=timezone.utc)
        if is_end:
            return base_dt + timedelta(days=1), True
        return base_dt, False

    normalized = cleaned[:-1] + "+00:00" if cleaned.endswith("Z") else cleaned
    try:
        parsed_dt = datetime.fromisoformat(normalized)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Invalid date or datetime format: '{raw_value}'.",
        ) from exc

    if parsed_dt.tzinfo is None:
        parsed_dt = parsed_dt.replace(tzinfo=timezone.utc)
    else:
        parsed_dt = parsed_dt.astimezone(timezone.utc)
    return parsed_dt, False


@router.get("/audit-logs", response_model=AdminAuditLogListResponse)
def list_audit_logs(
    action: AdminAuditAction | None = Query(default=None),
    actor_user_id: int | None = Query(default=None, ge=1),
    target_user_id: int | None = Query(default=None, ge=1),
    actor_q: str | None = Query(default=None, max_length=100),
    target_q: str | None = Query(default=None, max_length=100),
    date_from: str | None = Query(default=None, max_length=64),
    date_to: str | None = Query(default=None, max_length=64),
    limit: int = Query(default=25, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
):
    """Return immutable admin audit logs ordered newest-first with filtering and pagination."""
    start_dt: datetime | None = None
    end_dt: datetime | None = None
    end_exclusive = False

    if date_from is not None and date_from.strip():
        start_dt, _ = _parse_audit_date_bound(date_from, is_end=False)

    if date_to is not None and date_to.strip():
        end_dt, end_exclusive = _parse_audit_date_bound(date_to, is_end=True)

    if start_dt is not None and end_dt is not None:
        if (end_exclusive and start_dt >= end_dt) or (not end_exclusive and start_dt > end_dt):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="date_from cannot be after date_to.",
            )

    actor_alias = aliased(User)
    target_alias = aliased(User)

    query = (
        db.query(AdminAuditLog)
        .outerjoin(actor_alias, AdminAuditLog.actor_user_id == actor_alias.id)
        .outerjoin(target_alias, AdminAuditLog.target_user_id == target_alias.id)
    )

    if action is not None:
        query = query.filter(AdminAuditLog.action == action)

    if actor_user_id is not None:
        query = query.filter(AdminAuditLog.actor_user_id == actor_user_id)

    if target_user_id is not None:
        query = query.filter(AdminAuditLog.target_user_id == target_user_id)

    if actor_q is not None and actor_q.strip():
        actor_pattern = f"%{_escape_like_pattern(actor_q.strip())}%"
        query = query.filter(
            or_(
                actor_alias.name.ilike(actor_pattern, escape="\\"),
                actor_alias.email.ilike(actor_pattern, escape="\\"),
            )
        )

    if target_q is not None and target_q.strip():
        target_pattern = f"%{_escape_like_pattern(target_q.strip())}%"
        query = query.filter(
            or_(
                target_alias.name.ilike(target_pattern, escape="\\"),
                target_alias.email.ilike(target_pattern, escape="\\"),
            )
        )

    if start_dt is not None:
        query = query.filter(AdminAuditLog.created_at >= start_dt)

    if end_dt is not None:
        if end_exclusive:
            query = query.filter(AdminAuditLog.created_at < end_dt)
        else:
            query = query.filter(AdminAuditLog.created_at <= end_dt)

    total = query.count()
    logs = (
        query.order_by(AdminAuditLog.created_at.desc(), AdminAuditLog.id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )

    return AdminAuditLogListResponse(
        logs=logs,
        total=total,
        limit=limit,
        offset=offset,
    )
