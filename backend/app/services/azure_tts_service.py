
import azure.cognitiveservices.speech as speechsdk

from app.core.config import settings


SUPPORTED_VOICES = [
    {
        "voice_name": "en-IN-AaravNeural",
        "locale": "en-IN",
        "language": "English (India)",
        "display_name": "Aarav",
        "gender": "Male",
        "is_default": True,
    },
    {
        "voice_name": "en-IN-AnanyaNeural",
        "locale": "en-IN",
        "language": "English (India)",
        "display_name": "Ananya",
        "gender": "Female",
        "is_default": False,
    },
    {
        "voice_name": "hi-IN-AaravNeural",
        "locale": "hi-IN",
        "language": "Hindi (India)",
        "display_name": "Aarav",
        "gender": "Male",
        "is_default": True,
    },
    {
        "voice_name": "hi-IN-AnanyaNeural",
        "locale": "hi-IN",
        "language": "Hindi (India)",
        "display_name": "Ananya",
        "gender": "Female",
        "is_default": False,
    },
    {
        "voice_name": "gu-IN-DhwaniNeural",
        "locale": "gu-IN",
        "language": "Gujarati (India)",
        "display_name": "Dhwani",
        "gender": "Female",
        "is_default": True,
    },
    {
        "voice_name": "gu-IN-NiranjanNeural",
        "locale": "gu-IN",
        "language": "Gujarati (India)",
        "display_name": "Niranjan",
        "gender": "Male",
        "is_default": False,
    },
]


def get_supported_voices() -> list[dict]:
    """Return the supported TTS voice catalogue."""
    return [voice.copy() for voice in SUPPORTED_VOICES]


def synthesize_text(text: str, voice_name: str) -> bytes:
    """Convert text into MP3 audio using Azure Neural TTS."""

    if not text or not text.strip():
        raise ValueError("Text cannot be empty.")

    if not any(
        voice["voice_name"] == voice_name
        for voice in SUPPORTED_VOICES
    ):
        raise ValueError(f"Unsupported voice: {voice_name}")

    if not settings.AZURE_SPEECH_KEY or not settings.AZURE_SPEECH_REGION:
        raise RuntimeError("Azure Speech is not configured.")

    speech_config = speechsdk.SpeechConfig(
        subscription=settings.AZURE_SPEECH_KEY,
        region=settings.AZURE_SPEECH_REGION,
    )

    speech_config.speech_synthesis_voice_name = voice_name

    speech_config.set_speech_synthesis_output_format(
        speechsdk.SpeechSynthesisOutputFormat.Audio24Khz96KBitRateMonoMp3
    )

    synthesizer = speechsdk.SpeechSynthesizer(
        speech_config=speech_config,
        audio_config=None,
    )

    result = synthesizer.speak_text_async(text.strip()).get()

    if result.reason == speechsdk.ResultReason.Canceled:
        cancellation = result.cancellation_details
        details = (
            cancellation.error_details
            if cancellation
            else "Unknown Azure Speech error."
        )
        raise RuntimeError(f"Azure synthesis failed: {details}")

    if result.reason != speechsdk.ResultReason.SynthesizingAudioCompleted:
        raise RuntimeError("Azure did not complete speech synthesis.")

    audio_data = result.audio_data

    if not audio_data:
        raise RuntimeError("Azure returned empty audio data.")

    return audio_data
