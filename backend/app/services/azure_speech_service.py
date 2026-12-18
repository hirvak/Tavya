import logging
import threading

import azure.cognitiveservices.speech as speechsdk

from app.core.config import settings
from app.core.transcription_languages import (
    CODE_MIXED_LANGUAGE_ALIASES,
    CODE_MIXED_LANGUAGE_CANDIDATES,
    SUPPORTED_LANGUAGES,
    is_supported_transcription_language,
    normalize_transcription_language,
)

logger = logging.getLogger(__name__)


TICKS_PER_SECOND = 10_000_000
RECOGNITION_TIMEOUT_SECONDS = 300


def _build_continuous_lid_speech_inputs(
    audio_file_path: str,
    candidate_languages: list[str],
    *,
    fallback_language: str | None,
    is_code_mixed: bool,
) -> tuple[object, object, object, str | None, bool]:
    """
    Construct Universal v2 SpeechConfig + AudioConfig + candidate-constrained
    Continuous LID AutoDetectSourceLanguageConfig.

    Open-range AutoDetectSourceLanguageConfig() is intended only for synthesis
    and multilingual translation; standard STT requires explicit candidate
    locales so unrelated global scripts (e.g., Arabic on Gujarati speech) are
    never evaluated.
    """
    # Azure Speech Continuous LID requires SpeechConfig(endpoint=..., subscription=...)
    # using the universal v2 endpoint, without mixing region= or PostRefinement.
    v2_endpoint = (
        f"wss://{settings.AZURE_SPEECH_REGION}.stt.speech.microsoft.com"
        "/speech/universal/v2"
    )
    speech_config = speechsdk.SpeechConfig(
        endpoint=v2_endpoint,
        subscription=settings.AZURE_SPEECH_KEY,
    )
    audio_config = speechsdk.AudioConfig(filename=str(audio_file_path))

    lang_id_mode_prop = getattr(
        speechsdk.PropertyId,
        "SpeechServiceConnection_LanguageIdMode",
        None,
    )
    if lang_id_mode_prop is None:
        raise RuntimeError(
            "Installed Azure Speech SDK does not support LanguageIdMode."
        )
    speech_config.set_property(lang_id_mode_prop, "Continuous")

    try:
        auto_detect_config = speechsdk.languageconfig.AutoDetectSourceLanguageConfig(
            languages=list(candidate_languages),
        )
    except TypeError as exc:
        raise RuntimeError(
            "Azure Speech SDK does not support candidate-list language detection "
            "in the current configuration."
        ) from exc

    return speech_config, audio_config, auto_detect_config, fallback_language, is_code_mixed


def _configure_speech_inputs(
    audio_file_path: str,
    language: str | None,
) -> tuple[object, object, object | None, str | None, bool]:
    """Validate credentials/language and construct SpeechConfig + AudioConfig + AutoDetect."""
    if not settings.AZURE_SPEECH_KEY:
        raise ValueError("Azure Speech key is not configured.")

    if not settings.AZURE_SPEECH_REGION:
        raise ValueError("Azure Speech region is not configured.")

    normalized_language = normalize_transcription_language(language)

    if (
        normalized_language is not None
        and normalized_language not in SUPPORTED_LANGUAGES
        and normalized_language not in CODE_MIXED_LANGUAGE_CANDIDATES
    ):
        raise ValueError(
            f"Unsupported language: {language}. "
            f"Choose from {SUPPORTED_LANGUAGES}, "
            f"code-mixed modes {list(CODE_MIXED_LANGUAGE_CANDIDATES)}, "
            "or use None for automatic detection."
        )

    if normalized_language in SUPPORTED_LANGUAGES:
        speech_config = speechsdk.SpeechConfig(
            subscription=settings.AZURE_SPEECH_KEY,
            region=settings.AZURE_SPEECH_REGION,
        )
        audio_config = speechsdk.AudioConfig(filename=str(audio_file_path))
        speech_config.speech_recognition_language = normalized_language
        return speech_config, audio_config, None, normalized_language, False

    if normalized_language in CODE_MIXED_LANGUAGE_CANDIDATES:
        return _build_continuous_lid_speech_inputs(
            audio_file_path,
            CODE_MIXED_LANGUAGE_CANDIDATES[normalized_language],
            fallback_language=normalized_language,
            is_code_mixed=True,
        )

    # Automatic detection (language is None) uses Continuous LID constrained
    # strictly to VoiceNote/Tavya supported languages across the universal v2 endpoint.
    return _build_continuous_lid_speech_inputs(
        audio_file_path,
        SUPPORTED_LANGUAGES,
        fallback_language=None,
        is_code_mixed=False,
    )


def _normalize_speaker_id(raw_speaker_id: object) -> str | None:
    """Normalize Azure speaker_id, treating missing or 'Unknown' as None."""
    if not isinstance(raw_speaker_id, str):
        return None
    cleaned = raw_speaker_id.strip()
    if not cleaned or cleaned.lower() == "unknown":
        return None
    return cleaned


def _extract_detected_language(result: object) -> str | None:
    """Extract normalized detected language from Speech SDK result properties or wrapper."""
    raw_detected = None
    lang_prop = getattr(
        speechsdk.PropertyId,
        "SpeechServiceConnection_AutoDetectSourceLanguageResult",
        None,
    )
    props = getattr(result, "properties", None)
    if lang_prop is not None and props is not None:
        if hasattr(props, "get"):
            raw_detected = props.get(lang_prop)
        elif hasattr(props, "get_property"):
            raw_detected = props.get_property(lang_prop)

    if not raw_detected and hasattr(speechsdk, "AutoDetectSourceLanguageResult"):
        raw_detected = speechsdk.AutoDetectSourceLanguageResult(result).language

    if isinstance(raw_detected, str):
        cleaned = raw_detected.strip()
        if cleaned and cleaned.lower() != "unknown":
            return cleaned
    return None


def _run_continuous_session(
    *,
    recognizer: object,
    recognition_event_signal: object,
    start_fn,
    stop_fn,
    auto_detect_enabled: bool,
    fallback_language: str | None,
    is_code_mixed: bool,
    include_speakers: bool = False,
) -> dict:
    """Execute continuous recognition or conversation transcription and collect segments."""
    segments: list[dict] = []
    detected_languages: set[str] = set()
    speakers: set[str] = set()

    recognition_finished = threading.Event()
    recognition_errors: list[dict] = []

    def handle_recognized(event):
        result = event.result

        if result.reason == speechsdk.ResultReason.NoMatch:
            logger.debug(
                "Azure Speech returned NoMatch (%s)",
                speechsdk.NoMatchDetails.from_result(result).reason,
            )
            return

        if result.reason != speechsdk.ResultReason.RecognizedSpeech:
            return

        start_seconds = result.offset / TICKS_PER_SECOND
        duration_seconds = result.duration / TICKS_PER_SECOND

        detected_language = (
            _extract_detected_language(result)
            if auto_detect_enabled
            else fallback_language
        )

        if detected_language:
            detected_languages.add(detected_language)

        segment_payload = {
            "start": round(start_seconds, 3),
            "end": round(start_seconds + duration_seconds, 3),
            "text": result.text,
            "language": detected_language,
        }

        if include_speakers:
            speaker_id = _normalize_speaker_id(getattr(result, "speaker_id", None))
            segment_payload["speaker_id"] = speaker_id
            if speaker_id:
                speakers.add(speaker_id)

        segments.append(segment_payload)

    def handle_canceled(event):
        details = event.cancellation_details

        if details.reason == speechsdk.CancellationReason.EndOfStream:
            return

        recognition_errors.append({
            "reason": str(details.reason),
            "error_details": details.error_details,
        })
        recognition_finished.set()

    def handle_session_stopped(event):
        recognition_finished.set()

    recognition_event_signal.connect(handle_recognized)
    recognizer.canceled.connect(handle_canceled)
    recognizer.session_stopped.connect(handle_session_stopped)

    finished = False
    recognition_started = False

    try:
        start_fn().get()
        recognition_started = True
        finished = recognition_finished.wait(timeout=RECOGNITION_TIMEOUT_SECONDS)

    finally:
        if recognition_started:
            try:
                stop_fn().get()
            except Exception:
                logger.warning(
                    "Failed to stop Azure Speech recognizer cleanly",
                    exc_info=True,
                )

    if not finished:
        raise TimeoutError("Azure Speech recognition timed out.")

    if recognition_errors:
        raise RuntimeError(f"Azure Speech recognition failed: {recognition_errors}")

    sorted_speakers = sorted(speakers) if include_speakers else []
    if include_speakers:
        logger.info(
            "Azure Speech diarization completed with %s segments, %s distinct speakers %s",
            len(segments),
            len(sorted_speakers),
            sorted_speakers,
        )
    else:
        logger.info(
            "Azure Speech recognition completed with %s segments",
            len(segments),
        )

    full_text = " ".join(segment["text"] for segment in segments)

    if is_code_mixed and len(detected_languages) > 1:
        actual_language = fallback_language
    else:
        actual_language = next(
            (segment["language"] for segment in segments if segment.get("language")),
            fallback_language,
        )

    payload = {
        "language": actual_language,
        "detected_languages": sorted(detected_languages),
        "full_text": full_text,
        "segments": segments,
    }
    if include_speakers:
        payload["speakers"] = sorted_speakers
    return payload


def transcribe_audio(
    audio_file_path: str,
    language: str | None = "en-IN",
) -> dict:
    """
    Transcribe an audio file using Azure Speech continuous recognition.

    Args:
        audio_file_path: Path to the WAV audio file.
        language:
            A locale such as "en-IN", "hi-IN", or "gu-IN",
            a code-mixed pair ("hi-en", "gu-en"),
            or None for open-range automatic detection.

    Returns:
        A dictionary containing:
        - language
        - detected_languages
        - full_text
        - segments
    """
    speech_config, audio_config, auto_detect_config, normalized_language, is_code_mixed = (
        _configure_speech_inputs(audio_file_path, language)
    )

    if auto_detect_config is None:
        recognizer = speechsdk.SpeechRecognizer(
            speech_config=speech_config,
            audio_config=audio_config,
        )
    else:
        recognizer = speechsdk.SpeechRecognizer(
            speech_config=speech_config,
            audio_config=audio_config,
            auto_detect_source_language_config=auto_detect_config,
        )

    return _run_continuous_session(
        recognizer=recognizer,
        recognition_event_signal=recognizer.recognized,
        start_fn=recognizer.start_continuous_recognition_async,
        stop_fn=recognizer.stop_continuous_recognition_async,
        auto_detect_enabled=auto_detect_config is not None,
        fallback_language=normalized_language,
        is_code_mixed=is_code_mixed,
        include_speakers=False,
    )


def transcribe_audio_with_diarization(
    audio_file_path: str,
    language: str | None = "en-IN",
) -> dict:
    """
    Transcribe an audio file with speaker attribution via Azure ConversationTranscriber.

    Note: Speaker IDs (e.g. Guest-1, Guest-2) are session-scoped by Azure Speech and
    are not guaranteed to stay consistent across independent chunked runs.
    """
    speech_config, audio_config, auto_detect_config, normalized_language, is_code_mixed = (
        _configure_speech_inputs(audio_file_path, language)
    )

    if auto_detect_config is None:
        transcriber = speechsdk.transcription.ConversationTranscriber(
            speech_config=speech_config,
            audio_config=audio_config,
        )
    else:
        transcriber = speechsdk.transcription.ConversationTranscriber(
            speech_config=speech_config,
            audio_config=audio_config,
            auto_detect_source_language_config=auto_detect_config,
        )

    return _run_continuous_session(
        recognizer=transcriber,
        recognition_event_signal=transcriber.transcribed,
        start_fn=transcriber.start_transcribing_async,
        stop_fn=transcriber.stop_transcribing_async,
        auto_detect_enabled=auto_detect_config is not None,
        fallback_language=normalized_language,
        is_code_mixed=is_code_mixed,
        include_speakers=True,
    )
