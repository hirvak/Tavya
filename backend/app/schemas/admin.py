"""Pydantic schemas for RBAC administrative endpoints."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, EmailStr


UserRole = Literal["USER", "ADMIN"]
AdminAuditAction = Literal[
    "USER_PROMOTED_TO_ADMIN",
    "USER_DEMOTED_TO_USER",
    "ACCOUNT_DEACTIVATED",
    "ACCOUNT_REACTIVATED",
]


class AdminUserResponse(BaseModel):
    id: int
    name: str
    email: EmailStr
    role: UserRole
    is_active: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class AdminUserListResponse(BaseModel):
    users: list[AdminUserResponse]
    total: int
    limit: int
    offset: int


class AdminUserRoleUpdate(BaseModel):
    role: UserRole


class AdminUserStatusUpdate(BaseModel):
    is_active: bool


class AdminStatsResponse(BaseModel):
    total_users: int
    active_users: int
    inactive_users: int
    admin_users: int
    standard_users: int
    total_recordings: int
    total_recording_duration_seconds: float
    total_notes: int
    total_transcriptions: int
    transcriptions_by_status: dict[str, int]
    total_action_items: int
    total_tags: int


class AdminAuditUserSummary(BaseModel):
    id: int
    name: str
    email: EmailStr
    role: UserRole
    is_active: bool

    model_config = ConfigDict(from_attributes=True)


class AdminAuditLogResponse(BaseModel):
    id: int
    actor_user_id: int
    actor: AdminAuditUserSummary | None = None
    action: AdminAuditAction
    target_user_id: int | None = None
    target_user: AdminAuditUserSummary | None = None
    previous_value: str | None = None
    new_value: str | None = None
    details: dict[str, Any] | None = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class AdminAuditLogListResponse(BaseModel):
    logs: list[AdminAuditLogResponse]
    total: int
    limit: int
    offset: int
