"""
PostgreSQL-backed distributed rate limiter for Tavya API endpoints.

Fail-Closed Policy on Storage Failure:
All rate-limited routes (authentication, audio uploads, TTS, BYOK testing/re-indexing,
and Azure OpenAI endpoints) depend on PostgreSQL for primary application work anyway.
If rate-limit storage in PostgreSQL fails unexpectedly, requests fail closed with HTTP 503
(rather than allowing unthrottled brute-force or unbounded Azure API spend), while
`/health/live` stays unaffected.
"""

from datetime import datetime, timedelta, timezone
import ipaddress
import logging
import math
import random

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import case, delete, func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db import get_db
from app.dependencies import get_current_user
from app.models.rate_limit_bucket import RateLimitBucket
from app.models.user import User

logger = logging.getLogger(__name__)

_CLEANUP_PROBABILITY = 0.02
_CLEANUP_BATCH_LIMIT = 200
_STALE_BUCKET_RETENTION_SECONDS = 3600


def _normalize_ip(raw_ip: str | None) -> str | None:
    if not raw_ip or not isinstance(raw_ip, str):
        return None
    cleaned = raw_ip.strip()
    if not cleaned:
        return None
    try:
        return str(ipaddress.ip_address(cleaned))
    except ValueError:
        return None


def extract_client_ip(request: Request) -> str:
    """
    Resolve client IP safely without trusting spoofable forwarded headers in local dev.

    When TRUSTED_PROXY_COUNT <= 0, forwarded headers are ignored completely and
    request.client.host is used. When TRUSTED_PROXY_COUNT >= 1 (e.g. 1 behind Azure
    Container Apps ingress), the hop appended by the trusted proxy chain
    (X-Forwarded-For[-TRUSTED_PROXY_COUNT]) is used rather than leftmost spoofable values.
    """
    direct_host = _normalize_ip(
        request.client.host if request.client is not None else None
    )

    trusted_hops = settings.TRUSTED_PROXY_COUNT
    if trusted_hops <= 0:
        return direct_host or "unknown"

    forwarded_for = request.headers.get("x-forwarded-for")
    if forwarded_for:
        parts = [part.strip() for part in forwarded_for.split(",") if part.strip()]
        if len(parts) >= trusted_hops:
            candidate = _normalize_ip(parts[-trusted_hops])
            if candidate is not None:
                return candidate

    return direct_host or "unknown"


def _maybe_cleanup_expired_buckets(session: Session) -> None:
    """Delete a small bounded batch of expired buckets on a tiny fraction of requests."""
    if random.random() >= _CLEANUP_PROBABILITY:
        return

    cutoff = datetime.now(timezone.utc) - timedelta(
        seconds=_STALE_BUCKET_RETENTION_SECONDS
    )
    stale_keys = (
        select(RateLimitBucket.bucket_key)
        .where(RateLimitBucket.window_reset_at < cutoff)
        .limit(_CLEANUP_BATCH_LIMIT)
    )
    session.execute(
        delete(RateLimitBucket).where(
            RateLimitBucket.bucket_key.in_(stale_keys)
        )
    )


def _consume_bucket_quota(
    db: Session,
    *,
    bucket_key: str,
    max_requests: int,
    window_seconds: int,
) -> tuple[bool, int, int, int]:
    """
    Atomically increment a PostgreSQL rate-limit bucket in an isolated transaction.

    Uses db.get_bind() so isolated pytest overrides target voicenote_test directly,
    while commits stay independent of the route handler's business transaction.

    Returns (allowed, remaining, retry_after_seconds, reset_epoch_seconds).
    """
    bind = db.get_bind()
    window_interval = func.make_interval(0, 0, 0, 0, 0, 0, window_seconds)
    now_expr = func.clock_timestamp()
    next_reset_expr = now_expr + window_interval

    upsert_stmt = (
        pg_insert(RateLimitBucket)
        .values(
            bucket_key=bucket_key,
            request_count=1,
            window_reset_at=next_reset_expr,
            updated_at=now_expr,
        )
        .on_conflict_do_update(
            index_elements=[RateLimitBucket.bucket_key],
            set_={
                "request_count": case(
                    (RateLimitBucket.window_reset_at <= now_expr, 1),
                    else_=RateLimitBucket.request_count + 1,
                ),
                "window_reset_at": case(
                    (RateLimitBucket.window_reset_at <= now_expr, next_reset_expr),
                    else_=RateLimitBucket.window_reset_at,
                ),
                "updated_at": now_expr,
            },
        )
        .returning(
            RateLimitBucket.request_count,
            RateLimitBucket.window_reset_at,
            now_expr.label("db_now"),
        )
    )

    rate_session = Session(bind=bind)
    try:
        try:
            row = rate_session.execute(upsert_stmt).one()
            rate_session.commit()
        except SQLAlchemyError as exc:
            rate_session.rollback()
            logger.warning(
                "Rate-limit storage error for scope check (%s)",
                type(exc).__name__,
            )
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Service temporarily unavailable. Please try again.",
            ) from exc

        try:
            _maybe_cleanup_expired_buckets(rate_session)
            rate_session.commit()
        except SQLAlchemyError as exc:
            rate_session.rollback()
            logger.warning(
                "Best-effort rate-limit cleanup skipped after error (%s)",
                type(exc).__name__,
            )
    finally:
        rate_session.close()

    count = int(row.request_count)
    reset_at: datetime = row.window_reset_at
    db_now: datetime = row.db_now

    if reset_at.tzinfo is None:
        reset_at = reset_at.replace(tzinfo=timezone.utc)
    if db_now.tzinfo is None:
        db_now = db_now.replace(tzinfo=timezone.utc)

    delta_seconds = max(1, math.ceil((reset_at - db_now).total_seconds()))
    reset_epoch = int(reset_at.timestamp())
    allowed = count <= max_requests
    remaining = max(0, max_requests - count)
    return allowed, remaining, delta_seconds, reset_epoch


def _enforce_rate_limit(
    db: Session,
    *,
    bucket_key: str,
    max_requests: int,
    window_seconds: int,
) -> None:
    if not settings.RATE_LIMIT_ENABLED:
        return

    allowed, _, retry_after, reset_epoch = _consume_bucket_quota(
        db,
        bucket_key=bucket_key,
        max_requests=max_requests,
        window_seconds=window_seconds,
    )
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many requests. Please try again in {retry_after} seconds.",
            headers={
                "Retry-After": str(retry_after),
                "X-RateLimit-Limit": str(max_requests),
                "X-RateLimit-Remaining": "0",
                "X-RateLimit-Reset": str(reset_epoch),
            },
        )


def rate_limit_ip(
    scope: str,
    *,
    max_requests_attr: str,
    window_seconds_attr: str,
):
    """Build a FastAPI dependency enforcing IP-scoped shared rate limits."""

    def _dependency(
        request: Request,
        db: Session = Depends(get_db),
    ) -> None:
        max_requests = int(getattr(settings, max_requests_attr))
        window_seconds = int(getattr(settings, window_seconds_attr))
        client_ip = extract_client_ip(request)
        bucket_key = f"ip:{client_ip}:{scope}"[:255]
        _enforce_rate_limit(
            db,
            bucket_key=bucket_key,
            max_requests=max_requests,
            window_seconds=window_seconds,
        )

    return _dependency


def rate_limit_user(
    scope: str,
    *,
    max_requests_attr: str,
    window_seconds_attr: str,
):
    """Build a FastAPI dependency enforcing per-authenticated-user shared rate limits."""

    def _dependency(
        current_user: User = Depends(get_current_user),
        db: Session = Depends(get_db),
    ) -> None:
        max_requests = int(getattr(settings, max_requests_attr))
        window_seconds = int(getattr(settings, window_seconds_attr))
        bucket_key = f"user:{current_user.id}:{scope}"[:255]
        _enforce_rate_limit(
            db,
            bucket_key=bucket_key,
            max_requests=max_requests,
            window_seconds=window_seconds,
        )

    return _dependency
