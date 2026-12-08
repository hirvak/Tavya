
import unicodedata

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db import get_db
from app.dependencies import get_current_user
from app.models.user import User
from app.models.tag import Tag
from app.schemas.tag import TagCreate, TagUpdate, TagResponse


router = APIRouter(
    prefix="/tags",
    tags=["Tags"],
)


def normalize_tag_name(name: str) -> str:
    return unicodedata.normalize("NFC", name.strip()).casefold()


@router.post(
    "/",
    response_model=TagResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_tag(
    tag_data: TagCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    name = unicodedata.normalize("NFC", tag_data.name.strip())
    normalized_name = normalize_tag_name(name)

    existing_tag = db.query(Tag).filter(
        Tag.user_id == current_user.id,
        Tag.normalized_name == normalized_name,
    ).first()

    if existing_tag:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A tag with this name already exists.",
        )

    new_tag = Tag(
        name=name,
        normalized_name=normalized_name,
        user_id=current_user.id,
    )

    try:
        db.add(new_tag)
        db.commit()
        db.refresh(new_tag)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A tag with this name already exists.",
        )

    return new_tag


@router.get("/", response_model=list[TagResponse])
def get_tags(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return (
        db.query(Tag)
        .filter(Tag.user_id == current_user.id)
        .order_by(Tag.normalized_name.asc(), Tag.id.asc())
        .all()
    )


@router.patch(
    "/{tag_id}",
    response_model=TagResponse,
)
def update_tag(
    tag_id: int,
    tag_data: TagUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    tag = db.query(Tag).filter(
        Tag.id == tag_id,
        Tag.user_id == current_user.id,
    ).first()

    if not tag:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Tag not found.",
        )

    name = unicodedata.normalize("NFC", tag_data.name.strip())
    normalized_name = normalize_tag_name(name)

    duplicate = db.query(Tag).filter(
        Tag.user_id == current_user.id,
        Tag.normalized_name == normalized_name,
        Tag.id != tag_id,
    ).first()

    if duplicate:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A tag with this name already exists.",
        )

    tag.name = name
    tag.normalized_name = normalized_name

    try:
        db.commit()
        db.refresh(tag)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A tag with this name already exists.",
        )

    return tag


@router.delete("/{tag_id}")
def delete_tag(
    tag_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    tag = db.query(Tag).filter(
        Tag.id == tag_id,
        Tag.user_id == current_user.id,
    ).first()

    if not tag:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Tag not found.",
        )

    db.delete(tag)
    db.commit()

    return {"message": "Tag deleted successfully."}
