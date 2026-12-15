"""Segment-aligned translation persistence and retrieval service."""

from dataclasses import dataclass

from sqlalchemy.orm import Session

from app.models.transcript_segment import TranscriptSegment
from app.models.transcript_segment_translation import TranscriptSegmentTranslation
from app.models.transcription import Transcription
from app.services.azure_translation_service import (
    SUPPORTED_TRANSLATION_LANGUAGES,
    iter_translation_batches,
)
from app.services.subtitle_service import generate_srt, generate_vtt


class EmptyTranscriptSegmentsError(Exception):
    """Raised when a transcription has no non-empty segments to translate."""


class TranslationsNotFoundError(Exception):
    """Raised when stored translations do not exist for a target language."""


class IncompleteTranslationsError(Exception):
    """Raised when stored translations are incomplete for subtitle export."""


@dataclass(frozen=True)
class _TranslatedSubtitleCue:
    start_sec: float
    end_sec: float
    text: str


def _validate_target_language(target_language: str) -> None:
    if target_language not in SUPPORTED_TRANSLATION_LANGUAGES:
        raise ValueError(f"Unsupported target language: {target_language}")


def _has_non_empty_text(value: str | None) -> bool:
    """Return True when a text string contains non-whitespace characters."""
    return isinstance(value, str) and bool(value.strip())


def _ordered_segments(db: Session, transcription_id: int) -> list[TranscriptSegment]:
    return (
        db.query(TranscriptSegment)
        .filter(TranscriptSegment.transcription_id == transcription_id)
        .order_by(TranscriptSegment.start_sec, TranscriptSegment.id)
        .all()
    )


def _fetch_existing_translations(
    db: Session,
    segment_ids: list[int],
    target_language: str,
) -> dict[int, TranscriptSegmentTranslation]:
    if not segment_ids:
        return {}
    rows = (
        db.query(TranscriptSegmentTranslation)
        .filter(
            TranscriptSegmentTranslation.segment_id.in_(segment_ids),
            TranscriptSegmentTranslation.target_language == target_language,
        )
        .all()
    )
    return {row.segment_id: row for row in rows}


def _build_translation_response(
    *,
    recording_id: int,
    transcription_id: int,
    target_language: str,
    explicit_source_language: str | None,
    segments: list[TranscriptSegment],
    translations_by_segment: dict[int, TranscriptSegmentTranslation],
    cached_segment_count: int,
) -> dict:
    segment_payloads: list[dict] = []
    detected_sources: list[str] = []
    translated_parts: list[str] = []

    for segment in segments:
        translation_row = translations_by_segment.get(segment.id)
        translated_text = translation_row.translated_text if translation_row else None
        row_source = translation_row.source_language if translation_row else None

        if row_source:
            detected_sources.append(row_source)
        if _has_non_empty_text(translated_text):
            translated_parts.append(translated_text.strip())

        segment_payloads.append(
            {
                "segment_id": segment.id,
                "start_sec": segment.start_sec,
                "end_sec": segment.end_sec,
                "original_text": segment.text,
                "translated_text": translated_text,
                "source_language": row_source,
                "target_language": target_language,
            }
        )

    unique_sources = set(detected_sources)
    inferred_source = (
        explicit_source_language
        if explicit_source_language is not None
        else (next(iter(unique_sources)) if len(unique_sources) == 1 else None)
    )

    return {
        "recording_id": recording_id,
        "transcription_id": transcription_id,
        "target_language": target_language,
        "source_language": inferred_source,
        "translated_text": " ".join(translated_parts),
        "translated_segment_count": sum(
            1
            for item in segment_payloads
            if _has_non_empty_text(item["translated_text"])
        ),
        "total_segment_count": len(segments),
        "cached_segment_count": cached_segment_count,
        "segments": segment_payloads,
    }


def translate_transcription_segments(
    db: Session,
    *,
    recording_id: int,
    transcription: Transcription,
    target_language: str,
    source_language: str | None = None,
    force_refresh: bool = False,
) -> dict:
    """
    Translate all non-empty transcript segments for a completed transcription.

    Reuses stored translations for (segment_id, target_language) unless
    force_refresh=True, persists completed batches incrementally to handle
    partial provider failures, and never modifies original transcript text.
    """
    _validate_target_language(target_language)

    segments = _ordered_segments(db, transcription.id)
    non_empty_segments = [seg for seg in segments if seg.text and seg.text.strip()]
    if not non_empty_segments:
        raise EmptyTranscriptSegmentsError(
            "Transcript contains no segments to translate."
        )

    segment_ids = [seg.id for seg in non_empty_segments]
    translations_by_segment = _fetch_existing_translations(
        db=db,
        segment_ids=segment_ids,
        target_language=target_language,
    )

    if force_refresh:
        segments_to_translate = non_empty_segments
        cached_count = 0
    else:
        segments_to_translate = [
            seg
            for seg in non_empty_segments
            if seg.id not in translations_by_segment
            or not _has_non_empty_text(translations_by_segment[seg.id].translated_text)
        ]
        cached_count = len(non_empty_segments) - len(segments_to_translate)

    if segments_to_translate:
        texts = [seg.text for seg in segments_to_translate]
        for batch in iter_translation_batches(
            texts=texts,
            target_language=target_language,
            source_language=source_language,
        ):
            try:
                for batch_idx, result in batch:
                    segment = segments_to_translate[batch_idx]
                    existing = translations_by_segment.get(segment.id)
                    if existing:
                        existing.translated_text = result["translated_text"]
                        existing.source_language = result["source_language"]
                    else:
                        new_row = TranscriptSegmentTranslation(
                            segment_id=segment.id,
                            target_language=target_language,
                            source_language=result["source_language"],
                            translated_text=result["translated_text"],
                        )
                        db.add(new_row)
                        translations_by_segment[segment.id] = new_row

                db.commit()
            except Exception:
                db.rollback()
                raise

        for row in translations_by_segment.values():
            db.refresh(row)

    return _build_translation_response(
        recording_id=recording_id,
        transcription_id=transcription.id,
        target_language=target_language,
        explicit_source_language=source_language,
        segments=segments,
        translations_by_segment=translations_by_segment,
        cached_segment_count=cached_count,
    )


def get_transcription_translations(
    db: Session,
    *,
    recording_id: int,
    transcription: Transcription,
    target_language: str,
) -> dict:
    """Retrieve stored segment-aligned translations without calling Azure."""
    _validate_target_language(target_language)

    segments = _ordered_segments(db, transcription.id)
    if not segments:
        raise EmptyTranscriptSegmentsError(
            "Transcript contains no segments."
        )

    translations_by_segment = _fetch_existing_translations(
        db=db,
        segment_ids=[seg.id for seg in segments],
        target_language=target_language,
    )
    if not translations_by_segment:
        raise TranslationsNotFoundError(
            f"No stored translations found for target language '{target_language}'."
        )

    valid_cached_count = sum(
        1
        for row in translations_by_segment.values()
        if _has_non_empty_text(row.translated_text)
    )

    return _build_translation_response(
        recording_id=recording_id,
        transcription_id=transcription.id,
        target_language=target_language,
        explicit_source_language=None,
        segments=segments,
        translations_by_segment=translations_by_segment,
        cached_segment_count=valid_cached_count,
    )


def build_translated_export(
    db: Session,
    *,
    transcription: Transcription,
    target_language: str,
    export_format: str,
) -> str:
    """Render stored segment translations in txt, srt, or vtt format."""
    _validate_target_language(target_language)

    segments = _ordered_segments(db, transcription.id)
    non_empty_segments = [seg for seg in segments if _has_non_empty_text(seg.text)]
    if not non_empty_segments:
        raise EmptyTranscriptSegmentsError(
            "No transcript segments are available for translated export."
        )

    translations_by_segment = _fetch_existing_translations(
        db=db,
        segment_ids=[seg.id for seg in non_empty_segments],
        target_language=target_language,
    )
    if not translations_by_segment:
        raise TranslationsNotFoundError(
            f"No stored translations found for target language '{target_language}'."
        )

    translated_cues: list[_TranslatedSubtitleCue] = []
    for seg in non_empty_segments:
        row = translations_by_segment.get(seg.id)
        if not row or not _has_non_empty_text(row.translated_text):
            raise IncompleteTranslationsError(
                "Stored translations are incomplete for this target language. "
                "Run translation again before exporting."
            )
        translated_cues.append(
            _TranslatedSubtitleCue(
                start_sec=seg.start_sec,
                end_sec=seg.end_sec,
                text=row.translated_text.strip(),
            )
        )

    if export_format == "txt":
        return " ".join(cue.text for cue in translated_cues)
    if export_format == "srt":
        return generate_srt(translated_cues)
    return generate_vtt(translated_cues)
