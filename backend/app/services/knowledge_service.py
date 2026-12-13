from sqlalchemy import case
from app.models.note import Note
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models.note import Note
from app.models.recording import Recording
from app.models.transcription import Transcription
from app.models.transcript_segment import TranscriptSegment
from app.models.knowledge_chunk import KnowledgeChunk
from app.services.embedding_service import generate_embedding


CHUNK_SIZE = 1000
CHUNK_OVERLAP = 150


def split_text(
    text: str,
    chunk_size: int = CHUNK_SIZE,
    overlap: int = CHUNK_OVERLAP,
) -> list[str]:
    """Split text into overlapping chunks."""

    text = text.strip()

    if not text:
        return []

    if chunk_size <= 0:
        raise ValueError("Chunk size must be positive.")

    if overlap < 0 or overlap >= chunk_size:
        raise ValueError("Overlap must be smaller than chunk size.")

    chunks = []
    start = 0

    while start < len(text):
        end = min(start + chunk_size, len(text))

        # Prefer ending at a word boundary.
        if end < len(text):
            boundary = text.rfind(" ", start, end)

            if boundary > start:
                end = boundary

        chunk = text[start:end].strip()

        if chunk:
            chunks.append(chunk)

        if end >= len(text):
            break

        start = max(end - overlap, start + 1)

    return chunks


def index_note(
    db: Session,
    note_id: int,
    user_id: int,
) -> int:
    """Generate and store embeddings for a user's note."""

    note = db.scalar(
        select(Note).where(
            Note.id == note_id,
            Note.user_id == user_id,
        )
    )

    if note is None:
        raise ValueError("Note not found.")

    text = f"Title: {note.title}\n\n{note.content}".strip()
    chunks = split_text(text)

    embeddings = [
        generate_embedding(chunk)
        for chunk in chunks
    ]

    try:
        db.execute(
            delete(KnowledgeChunk).where(
                KnowledgeChunk.note_id == note_id,
                KnowledgeChunk.user_id == user_id,
            )
        )

        for index, (chunk, embedding) in enumerate(
            zip(chunks, embeddings)
        ):
            db.add(
                KnowledgeChunk(
                    user_id=user_id,
                    note_id=note_id,
                    transcript_segment_id=None,
                    chunk_index=index,
                    content=chunk,
                    embedding=embedding,
                )
            )

        db.commit()
        return len(chunks)

    except Exception:
        db.rollback()
        raise


def index_transcript(
    db: Session,
    recording_id: int,
    user_id: int,
) -> int:
    """Generate and store embeddings for a recording's transcript."""

    recording = db.scalar(
        select(Recording).where(
            Recording.id == recording_id,
            Recording.user_id == user_id,
        )
    )

    if recording is None:
        raise ValueError("Recording not found.")

    transcription = db.scalar(
        select(Transcription).where(
            Transcription.recording_id == recording_id,
        )
    )

    if transcription is None:
        raise ValueError("Transcription not found.")

    if transcription.status != "completed":
        raise ValueError("Transcription is not completed.")

    segments = db.scalars(
        select(TranscriptSegment)
        .where(
            TranscriptSegment.transcription_id == transcription.id
        )
        .order_by(TranscriptSegment.start_sec)
    ).all()

    prepared_chunks = []

    for segment in segments:
        chunks = split_text(segment.text)

        for index, chunk in enumerate(chunks):
            prepared_chunks.append(
                (segment.id, index, chunk)
            )

    embeddings = [
        generate_embedding(chunk)
        for _, _, chunk in prepared_chunks
    ]

    segment_ids = [segment.id for segment in segments]

    try:
        if segment_ids:
            db.execute(
                delete(KnowledgeChunk).where(
                    KnowledgeChunk.user_id == user_id,
                    KnowledgeChunk.transcript_segment_id.in_(segment_ids),
                )
            )

        for (segment_id, index, chunk), embedding in zip(
            prepared_chunks,
            embeddings,
        ):
            db.add(
                KnowledgeChunk(
                    user_id=user_id,
                    note_id=None,
                    transcript_segment_id=segment_id,
                    chunk_index=index,
                    content=chunk,
                    embedding=embedding,
                )
            )

        db.commit()
        return len(prepared_chunks)

    except Exception:
        db.rollback()
        raise



def semantic_search(
    db: Session,
    query: str,
    user_id: int,
    limit: int = 10,
) -> list[dict]:
    """Find semantically similar knowledge chunks for one user."""

    query = query.strip()

    if not query:
        raise ValueError("Search query cannot be empty.")

    if limit < 1 or limit > 50:
        raise ValueError("Limit must be between 1 and 50.")

    query_embedding = generate_embedding(query)

    distance = KnowledgeChunk.embedding.cosine_distance(
        query_embedding
    )

    rows = (
        db.query(
            KnowledgeChunk,
            Note.id.label("matched_note_id"),
            Recording.id.label("matched_recording_id"),
            Recording.title.label("recording_title"),
            TranscriptSegment.start_sec.label("start_sec"),
            TranscriptSegment.end_sec.label("end_sec"),
            distance.label("distance"),
        )
        .outerjoin(
            Note,
            KnowledgeChunk.note_id == Note.id,
        )
        .outerjoin(
            TranscriptSegment,
            KnowledgeChunk.transcript_segment_id
            == TranscriptSegment.id,
        )
        .outerjoin(
            Transcription,
            TranscriptSegment.transcription_id
            == Transcription.id,
        )
        .outerjoin(
            Recording,
            Transcription.recording_id == Recording.id,
        )
        .filter(
            KnowledgeChunk.user_id == user_id,
        )
        .order_by(distance.asc())
        .limit(limit)
        .all()
    )

    results = []

    for row in rows:
        chunk = row[0]
        similarity = max(0.0, min(1.0, 1.0 - float(row.distance)))

        results.append({
            "chunk_id": chunk.id,
            "content": chunk.content,
            "source_type": (
                "note" if chunk.note_id is not None else "transcript"
            ),
            "note_id": row.matched_note_id,
            "recording_id": row.matched_recording_id,
            "recording_title": row.recording_title,
            "start_sec": row.start_sec,
            "end_sec": row.end_sec,
            "similarity": round(similarity, 4),
        })

    return results
