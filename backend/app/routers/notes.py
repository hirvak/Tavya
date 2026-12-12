
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db import get_db
from app.models.user import User
from app.models.note import Note
from app.models.recording import Recording
from app.schemas.note import NoteCreate, NoteUpdate, NoteResponse
from app.dependencies import get_current_user
from app.models.tag import Tag
from app.schemas.tag import NoteTagsUpdate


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

    new_note = Note(
        title=note_data.title,
        content=note_data.content,
        user_id=current_user.id,
        recording_id=recording_id,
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

    update_data = {
        key: value
        for key, value in note_data.model_dump(exclude_unset=True).items()
        if value is not None
    }

    for key, value in update_data.items():
        setattr(note, key, value)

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
