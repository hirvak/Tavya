"""Unit tests for shared transcription language helpers and schema decoupling."""

from pathlib import Path
import subprocess
import sys

import pytest
from pydantic import ValidationError

from app.core.transcription_languages import (
    CODE_MIXED_LANGUAGE_ALIASES,
    CODE_MIXED_LANGUAGE_CANDIDATES,
    SUPPORTED_LANGUAGES,
    is_supported_transcription_language,
    normalize_transcription_language,
)
from app.schemas.transcription import TranscriptionCreate
from app.services import azure_speech_service


def test_transcription_languages_constants_and_service_reexports():
    assert SUPPORTED_LANGUAGES == ["en-IN", "hi-IN", "gu-IN"]
    assert CODE_MIXED_LANGUAGE_CANDIDATES == {
        "hi-en": ["hi-IN", "en-IN"],
        "gu-en": ["gu-IN", "en-IN"],
    }
    assert CODE_MIXED_LANGUAGE_ALIASES == {
        "en-hi": "hi-en",
        "en-gu": "gu-en",
    }

    assert azure_speech_service.SUPPORTED_LANGUAGES is SUPPORTED_LANGUAGES
    assert azure_speech_service.CODE_MIXED_LANGUAGE_CANDIDATES is CODE_MIXED_LANGUAGE_CANDIDATES
    assert azure_speech_service.CODE_MIXED_LANGUAGE_ALIASES is CODE_MIXED_LANGUAGE_ALIASES
    assert (
        azure_speech_service.normalize_transcription_language
        is normalize_transcription_language
    )
    assert (
        azure_speech_service.is_supported_transcription_language
        is is_supported_transcription_language
    )


@pytest.mark.parametrize(
    ("raw_value", "expected"),
    [
        (None, None),
        ("", None),
        ("   ", None),
        ("en-IN", "en-IN"),
        (" hi-IN ", "hi-IN"),
        ("gu-IN", "gu-IN"),
        ("hi-en", "hi-en"),
        ("HI-EN", "hi-en"),
        ("en-hi", "hi-en"),
        ("EN-HI", "hi-en"),
        ("gu-en", "gu-en"),
        ("en-gu", "gu-en"),
        ("fr-FR", "fr-FR"),
    ],
)
def test_normalize_transcription_language(raw_value, expected):
    assert normalize_transcription_language(raw_value) == expected


@pytest.mark.parametrize(
    ("raw_value", "expected_valid"),
    [
        (None, True),
        ("", True),
        ("en-IN", True),
        ("hi-IN", True),
        ("gu-IN", True),
        ("hi-en", True),
        ("en-hi", True),
        ("gu-en", True),
        ("en-gu", True),
        ("fr-FR", False),
        ("en", False),
        ("en-US", False),
    ],
)
def test_is_supported_transcription_language(raw_value, expected_valid):
    assert is_supported_transcription_language(raw_value) is expected_valid


def test_transcription_create_validation_preserves_behavior():
    assert TranscriptionCreate(language=None).language is None
    assert TranscriptionCreate(language="   ").language is None
    assert TranscriptionCreate(language="en-IN").language == "en-IN"
    assert TranscriptionCreate(language="en-hi").language == "hi-en"
    assert TranscriptionCreate(language="EN-GU").language == "gu-en"

    with pytest.raises(ValidationError, match="Unsupported language: fr-FR"):
        TranscriptionCreate(language="fr-FR")


def test_schema_import_does_not_load_azure_speech_sdk():
    backend_root = str(Path(__file__).resolve().parents[1])
    proc = subprocess.run(
        [
            sys.executable,
            "-c",
            (
                "import sys; "
                "import app.schemas.transcription; "
                "assert 'azure.cognitiveservices.speech' not in sys.modules; "
                "assert 'app.services.azure_speech_service' not in sys.modules"
            ),
        ],
        cwd=backend_root,
        check=False,
        capture_output=True,
        text=True,
    )
    assert proc.returncode == 0, proc.stderr
