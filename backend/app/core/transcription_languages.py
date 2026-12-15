"""Shared transcription language constants, normalization, and validation helpers."""

# Languages available for manual selection.
# Automatic multilingual detection uses open-range detection instead.
SUPPORTED_LANGUAGES = [
    "en-IN",
    "hi-IN",
    "gu-IN",
]

# Bilingual code-mixed recognition pairs supported via Azure Continuous LID.
CODE_MIXED_LANGUAGE_CANDIDATES = {
    "hi-en": ["hi-IN", "en-IN"],
    "gu-en": ["gu-IN", "en-IN"],
}

CODE_MIXED_LANGUAGE_ALIASES = {
    "en-hi": "hi-en",
    "en-gu": "gu-en",
}


def normalize_transcription_language(language: str | None) -> str | None:
    """Normalize explicit, code-mixed alias, or empty transcription language values."""
    if language is None:
        return None

    cleaned = language.strip()
    if not cleaned:
        return None

    lowered = cleaned.lower()
    if lowered in CODE_MIXED_LANGUAGE_ALIASES:
        return CODE_MIXED_LANGUAGE_ALIASES[lowered]
    if lowered in CODE_MIXED_LANGUAGE_CANDIDATES:
        return lowered
    return cleaned


def is_supported_transcription_language(language: str | None) -> bool:
    """Return True for None, supported single locales, or supported code-mixed pairs."""
    normalized = normalize_transcription_language(language)
    return (
        normalized is None
        or normalized in SUPPORTED_LANGUAGES
        or normalized in CODE_MIXED_LANGUAGE_CANDIDATES
    )
