
import logging

from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.db import get_db

from app.routers import (
    admin,
    ai_config,
    auth,
    notes,
    recordings,
    transcriptions,
    tts,
    translation,
    search,
    tags,
    ai_workspace,
    rag,
    action_items,
)


app = FastAPI(
    title="VoiceNote API",
    description="Speech-to-text, text-to-speech and note-taking application.",
    version="1.0.0",
)


app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)


app.include_router(admin.router)
app.include_router(ai_config.router)
app.include_router(auth.router)
app.include_router(notes.router)
app.include_router(recordings.router)
app.include_router(transcriptions.router)
app.include_router(tts.router)
app.include_router(translation.router)
app.include_router(search.router)
app.include_router(tags.router)
app.include_router(ai_workspace.router)
app.include_router(rag.router)
app.include_router(action_items.router)
logger = logging.getLogger(__name__)


def _verify_database_readiness(db: Session) -> None:
    """Execute a lightweight SQLite/PostgreSQL connectivity check without leaking DB details."""
    try:
        db.execute(text("SELECT 1"))
    except (SQLAlchemyError, OSError) as exc:
        logger.warning("Database readiness probe failed (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database unavailable.",
        ) from exc


@app.get("/health/live")
def liveness_check():
    """Process liveness probe (does not depend on PostgreSQL connectivity)."""
    return {"status": "alive"}


@app.get("/health/ready")
def readiness_check(db: Session = Depends(get_db)):
    """Database readiness probe for container orchestrators."""
    _verify_database_readiness(db)
    return {"status": "healthy"}


@app.get("/health")
def health_check(db: Session = Depends(get_db)):
    """Backwards-compatible health endpoint verifying database readiness."""
    _verify_database_readiness(db)
    return {"status": "healthy"}
