import logging

logger = logging.getLogger(__name__)
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db import get_db
from app.models.user import User
from app.models.note import Note
from app.models.recording import Recording
from app.schemas.note import (
    NoteCreate,
    NoteResponse,
    NoteUpdate,
    validate_structured_note_payload,
)
from app.dependencies import get_current_user
from app.models.tag import Tag
from app.schemas.tag import NoteTagsUpdate
from app.services.ai_config_service import should_queue_background_indexing


router = APIRouter(
    prefix="/notes",
    tags=["Notes"],
)


@router.post(
    "/",
    response_model=NoteResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_note(
    note_data: NoteCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    recording_id = note_data.recording_id

    if recording_id is not None:
        recording = db.query(Recording).filter(
            Recording.id == recording_id,
            Recording.user_id == current_user.id,
        ).first()

        if not recording:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Recording not found.",
            )

    queue_indexing = should_queue_background_indexing(db, current_user.id)

    new_note = Note(
        title=note_data.title,
        content=note_data.content,
        user_id=current_user.id,
        recording_id=recording_id,
        content_type=note_data.content_type,
        structured_content=note_data.structured_content,
        indexing_status="pending" if queue_indexing else None,
        indexing_error=None,
        indexing_attempts=0,
        indexing_started_at=None,
    )

    db.add(new_note)
    db.commit()
    db.refresh(new_note)

    return new_note


@router.get("/", response_model=list[NoteResponse])
def get_notes(
    q: str | None = None,
    favourite: bool | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = db.query(Note).filter(
        Note.user_id == current_user.id
    )

    if q:
        query = query.filter(
            Note.title.ilike(f"%{q}%")
            | Note.content.ilike(f"%{q}%")
        )

    if favourite is not None:
        query = query.filter(
            Note.is_favourite == favourite
        )

    return query.order_by(
        Note.created_at.desc()
    ).all()


@router.get("/{note_id}", response_model=NoteResponse)
def get_note(
    note_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    note = db.query(Note).filter(
        Note.id == note_id,
        Note.user_id == current_user.id,
    ).first()

    if not note:
        raise HTTPException(
            status_code=404,
            detail="Note not found",
        )

    return note


@router.patch("/{note_id}", response_model=NoteResponse)
def update_note(
    note_id: int,
    note_data: NoteUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    note = db.query(Note).filter(
        Note.id == note_id,
        Note.user_id == current_user.id,
    ).first()

    if not note:
        raise HTTPException(
            status_code=404,
            detail="Note not found",
        )

    raw_update = note_data.model_dump(exclude_unset=True)

    # Validate partial updates targeting structured_content or content_type
    next_content_type = raw_update.get("content_type", note.content_type)
    if "content_type" in raw_update or "structured_content" in raw_update:
        next_structured = raw_update.get(
            "structured_content",
            None if next_content_type == "normal" else note.structured_content,
        )
        try:
            validate_structured_note_payload(next_content_type, next_structured)
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=str(exc),
            ) from exc

    update_data = {
        key: value
        for key, value in raw_update.items()
        if value is not None or key == "structured_content"
    }

    if raw_update.get("content_type") == "normal":
        update_data["structured_content"] = None

    content_changed = (
        ("title" in update_data and update_data["title"] != note.title)
        or ("content" in update_data and update_data["content"] != note.content)
    )

    for key, value in update_data.items():
        setattr(note, key, value)

    if content_changed:
        queue_indexing = should_queue_background_indexing(db, current_user.id)
        note.indexing_status = "pending" if queue_indexing else None
        note.indexing_error = None
        note.indexing_attempts = 0
        note.indexing_started_at = None

    db.commit()
    db.refresh(note)

    return note


@router.delete("/{note_id}")
def delete_note(
    note_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    note = db.query(Note).filter(
        Note.id == note_id,
        Note.user_id == current_user.id,
    ).first()

    if not note:
        raise HTTPException(
            status_code=404,
            detail="Note not found",
        )

    db.delete(note)
    db.commit()

    return {"message": "Note deleted successfully"}


@router.put("/{note_id}/tags", response_model=NoteResponse)
def update_note_tags(
    note_id: int,
    tag_data: NoteTagsUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    # Find the note belonging to the logged-in user.
    note = db.query(Note).filter(
        Note.id == note_id,
        Note.user_id == current_user.id,
    ).first()

    if not note:
        raise HTTPException(
            status_code=404,
            detail="Note not found.",
        )

    # Find only tags belonging to the logged-in user.
    tags = []

    if tag_data.tag_ids:
        tags = db.query(Tag).filter(
            Tag.id.in_(tag_data.tag_ids),
            Tag.user_id == current_user.id,
        ).all()

        # Reject missing or foreign-user tag IDs.
        if len(tags) != len(tag_data.tag_ids):
            raise HTTPException(
                status_code=404,
                detail="One or more tags were not found.",
            )

    # Replace the note's existing tag associations.
    note.tags = tags

    db.commit()
    db.refresh(note)

    return note
