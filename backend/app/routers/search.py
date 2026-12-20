
import unicodedata

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.schemas.knowledge import (
    SemanticSearchItem,
    SemanticSearchResponse,
)

from app.services.ai_config_service import (
    handle_runtime_byok_failure,
    resolve_custom_openai_config_if_enabled,
)
from app.services.ai_errors import (
    AIProviderResponseError,
    AIProviderTimeoutError,
    AIProviderUnavailableError,
    AIWorkspaceLockedError,
    UserAIConfigError,
)
from app.services.knowledge_service import (
    count_outdated_chunks_for_user,
    semantic_search,
)
from app.core.rate_limit import rate_limit_user
from app.db import get_db
from app.dependencies import get_current_user

from app.models.user import User
from app.models.recording import Recording
from app.models.transcription import Transcription
from app.models.transcript_segment import TranscriptSegment

from app.schemas.search import (
    TranscriptSearchItem,
    TranscriptSearchResponse,
)


router = APIRouter(
    prefix="/search",
    tags=["Search"],
)


@router.get(
    "/segments",
    response_model=TranscriptSearchResponse,
)
def search_transcript_segments(
    q: str = Query(
        ...,
        min_length=1,
        max_length=200,
        description="Search phrase across completed transcripts.",
    ),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    # Normalize the query to a consistent Unicode representation.
    search_text = unicodedata.normalize("NFC", q).strip()

    if not search_text:
        raise HTTPException(
            status_code=422,
            detail="Search query cannot be empty.",
        )

    # Treat SQL LIKE wildcard characters as literal search characters.
    escaped_text = (
        search_text
        .replace("\\", "\\\\")
        .replace("%", "\\%")
        .replace("_", "\\_")
    )

    search_pattern = f"%{escaped_text}%"

    # Build the common filters.
    filters = (
        TranscriptSegment.text.ilike(
            search_pattern,
            escape="\\",
        ),
        Transcription.status == "completed",
        Recording.user_id == current_user.id,
    )

    # Count all matching segments before pagination.
    total = (
        db.query(func.count(TranscriptSegment.id))
        .join(
            Transcription,
            TranscriptSegment.transcription_id == Transcription.id,
        )
        .join(
            Recording,
            Transcription.recording_id == Recording.id,
        )
        .filter(*filters)
        .scalar()
    ) or 0

    # Fetch the requested page of results.
    rows = (
        db.query(
            Recording.id.label("recording_id"),
            Recording.title.label("recording_title"),
            TranscriptSegment.id.label("segment_id"),
            TranscriptSegment.start_sec,
            TranscriptSegment.end_sec,
            TranscriptSegment.text,
            Transcription.language,
        )
        .join(
            Transcription,
            TranscriptSegment.transcription_id == Transcription.id,
        )
        .join(
            Recording,
            Transcription.recording_id == Recording.id,
        )
        .filter(*filters)
        .order_by(
            Recording.created_at.desc(),
            Recording.id.desc(),
            TranscriptSegment.start_sec.asc(),
            TranscriptSegment.id.asc(),
        )
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    items = [
        TranscriptSearchItem(
            recording_id=row.recording_id,
            recording_title=row.recording_title,
            segment_id=row.segment_id,
            start_sec=row.start_sec,
            end_sec=row.end_sec,
            text=row.text,
            language=row.language,
        )
        for row in rows
    ]

    return TranscriptSearchResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
    )

@router.get(
    "/semantic",
    response_model=SemanticSearchResponse,
    dependencies=[
        Depends(
            rate_limit_user(
                "ai_requests",
                max_requests_attr="RATE_LIMIT_AI_MAX",
                window_seconds_attr="RATE_LIMIT_AI_WINDOW_SECONDS",
            )
        )
    ],
)
def search_semantic(
    q: str = Query(
        ...,
        min_length=1,
        max_length=500,
        description="Search notes and transcripts by meaning.",
    ),
    limit: int = Query(default=10, ge=1, le=50),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    search_text = q.strip()

    if not search_text:
        raise HTTPException(
            status_code=422,
            detail="Search query cannot be empty.",
        )

    try:
        custom_config = resolve_custom_openai_config_if_enabled(
            db,
            current_user.id,
        )
        results = semantic_search(
            db=db,
            query=search_text,
            user_id=current_user.id,
            limit=limit,
        )
        outdated_chunks_count = count_outdated_chunks_for_user(
            db,
            user_id=current_user.id,
            openai_config=custom_config,
        )

    except AIWorkspaceLockedError as exc:
        raise HTTPException(
            status_code=403,
            detail=str(exc),
        ) from exc

    except UserAIConfigError as exc:
        raise HTTPException(
            status_code=422,
            detail=str(exc),
        ) from exc

    except AIProviderTimeoutError as exc:
        raise HTTPException(
            status_code=504,
            detail=str(exc),
        ) from exc

    except AIProviderResponseError as exc:
        handle_runtime_byok_failure(db, current_user.id, exc)
        raise HTTPException(
            status_code=502,
            detail=str(exc),
        ) from exc

    except AIProviderUnavailableError as exc:
        raise HTTPException(
            status_code=503,
            detail=str(exc),
        ) from exc

    except RuntimeError as exc:
        raise HTTPException(
            status_code=503,
            detail="Semantic search service is temporarily unavailable.",
        ) from exc

    return SemanticSearchResponse(
        query=search_text,
        items=[
            SemanticSearchItem(**result)
            for result in results
        ],
        total=len(results),
        needs_reindex=outdated_chunks_count > 0,
        outdated_chunks_count=outdated_chunks_count,
    )
