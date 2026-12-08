
import logging
import threading

import azure.cognitiveservices.speech as speechsdk

from app.core.config import settings

logger = logging.getLogger(__name__)


TICKS_PER_SECOND = 10_000_000

# Languages available for manual selection.
# Automatic multilingual detection uses open-range detection instead.
SUPPORTED_LANGUAGES = [
    "en-IN",
    "hi-IN",
    "gu-IN",
]


def transcribe_audio(
    audio_file_path: str,
    language: str | None = "en-IN",
) -> dict:
    """
    Transcribe an audio file using Azure Speech continuous recognition.

    Args:
        audio_file_path: Path to the WAV audio file.
        language:
            A locale such as "en-IN", "hi-IN", or "gu-IN".
            None enables multilingual automatic detection.

    Returns:
        A dictionary containing:
        - language
        - detected_languages
        - full_text
        - segments
    """

    # 1. Validate Azure credentials.
    if not settings.AZURE_SPEECH_KEY:
        raise ValueError("Azure Speech key is not configured.")

    if not settings.AZURE_SPEECH_REGION:
        raise ValueError("Azure Speech region is not configured.")

    # 2. Configure Azure Speech.
    speech_config = speechsdk.SpeechConfig(
        subscription=settings.AZURE_SPEECH_KEY,
        region=settings.AZURE_SPEECH_REGION,
    )

    audio_config = speechsdk.AudioConfig(
        filename=str(audio_file_path)
    )

    # 3. Configure manual or automatic language recognition.
    if language is not None:

        # Manual language selection.
        if language not in SUPPORTED_LANGUAGES:
            raise ValueError(
                f"Unsupported language: {language}. "
                f"Choose from {SUPPORTED_LANGUAGES} "
                "or use None for automatic detection."
            )

        speech_config.speech_recognition_language = language

        recognizer = speechsdk.SpeechRecognizer(
            speech_config=speech_config,
            audio_config=audio_config,
        )

    else:

        # Multilingual post-stream refinement.
        speech_config.set_property(
            speechsdk.PropertyId.SpeechServiceResponse_PostProcessingOption,
            "PostRefinement"
        )

        # Open-range automatic language detection.
        # No predefined candidate language list is supplied.
        auto_detect_config = (
            speechsdk.languageconfig.AutoDetectSourceLanguageConfig()
        )

        recognizer = speechsdk.SpeechRecognizer(
            speech_config=speech_config,
            audio_config=audio_config,
            auto_detect_source_language_config=auto_detect_config,
        )

    # 4. Store recognition results.
    segments = []
    detected_languages = set()

    recognition_finished = threading.Event()
    recognition_errors = []

    # 5. Handle recognized speech.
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

        detected_language = language

        # Extract the language identified by Azure.
        if language is None:
            detected_language = (
                speechsdk.AutoDetectSourceLanguageResult(result).language
            )

        if detected_language:
            detected_languages.add(detected_language)

        segments.append({
            "start": round(start_seconds, 3),
            "end": round(
                start_seconds + duration_seconds,
                3
            ),
            "text": result.text,
            "language": detected_language,
        })

    # 6. Handle Azure cancellation and errors.
    def handle_canceled(event):

        details = event.cancellation_details

        if details.reason == speechsdk.CancellationReason.EndOfStream:
            return

        recognition_errors.append({
            "reason": str(details.reason),
            "error_details": details.error_details,
        })

        recognition_finished.set()

    # 7. Detect when recognition finishes.
    def handle_session_stopped(event):
        recognition_finished.set()

    # 8. Connect event handlers.
    recognizer.recognized.connect(handle_recognized)
    recognizer.canceled.connect(handle_canceled)
    recognizer.session_stopped.connect(handle_session_stopped)

    # 9. Start continuous recognition.
    finished = False
    recognition_started = False

    try:
        recognizer.start_continuous_recognition_async().get()
        recognition_started = True

        finished = recognition_finished.wait(timeout=300)

    finally:
        if recognition_started:
            try:
                recognizer.stop_continuous_recognition_async().get()
            except Exception:
                logger.warning(
                    "Failed to stop Azure Speech recognizer cleanly",
                    exc_info=True,
                )

    # 10. Check for errors.
    if not finished:
        raise TimeoutError(
            "Azure Speech recognition timed out."
        )

    if recognition_errors:
        raise RuntimeError(
            f"Azure Speech recognition failed: {recognition_errors}"
        )

    logger.info(
        "Azure Speech recognition completed with %s segments",
        len(segments),
    )

    # 11. Combine all recognized segments.
    full_text = " ".join(
        segment["text"] for segment in segments
    )

    # 12. Determine the final language deterministically (first recognized segment).
    actual_language = next(
        (segment["language"] for segment in segments if segment.get("language")),
        language,
    )

    return {
        "language": actual_language,
        "detected_languages": sorted(detected_languages),
        "full_text": full_text,
        "segments": segments,
    }
