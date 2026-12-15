from collections.abc import Iterator
from http.client import HTTPException
import json
import logging
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen


from app.core.config import settings
from app.services.ai_errors import (
    AIProviderResponseError,
    AIProviderTimeoutError,
    AIProviderUnavailableError,
)


logger = logging.getLogger(__name__)

SUPPORTED_TRANSLATION_LANGUAGES = {
    "en": "English",
    "hi": "Hindi",
    "gu": "Gujarati",
}

TRANSLATION_TIMEOUT_SECONDS = 30
MAX_TRANSLATION_CHARACTERS = 5000
MAX_TRANSLATION_BATCH_ITEMS = 25
MAX_TRANSLATION_BATCH_CHARACTERS = 5000


def _validate_languages(
    target_language: str,
    source_language: str | None = None,
) -> None:
    """Validate source and target translation language codes."""
    if target_language not in SUPPORTED_TRANSLATION_LANGUAGES:
        raise ValueError(f"Unsupported target language: {target_language}")

    if (
        source_language is not None
        and source_language not in SUPPORTED_TRANSLATION_LANGUAGES
    ):
        raise ValueError(f"Unsupported source language: {source_language}")


def _validate_translator_credentials() -> None:
    """Ensure Azure Translator subscription key and endpoint are configured."""
    if not settings.AZURE_TRANSLATOR_KEY:
        raise AIProviderUnavailableError(
            "Azure Translator key is not configured."
        )

    if not settings.AZURE_TRANSLATOR_ENDPOINT:
        raise AIProviderUnavailableError(
            "Azure Translator endpoint is not configured."
        )


def _clean_translation_text(text: str) -> str:
    """Validate and trim a single input text for Azure Translator."""
    if not text or not text.strip():
        raise ValueError("Text cannot be empty.")

    cleaned = text.strip()

    if len(cleaned) > MAX_TRANSLATION_CHARACTERS:
        raise ValueError(
            f"Text cannot exceed {MAX_TRANSLATION_CHARACTERS} characters."
        )

    return cleaned


def _parse_translation_item(
    result: object,
    original_text: str,
    target_language: str,
    source_language: str | None,
) -> dict:
    """Validate and normalize one item from Azure Translator's JSON array response."""
    if not isinstance(result, dict):
        raise AIProviderResponseError(
            "Azure Translator returned an unexpected response."
        )

    translations = result.get("translations")

    if (
        not isinstance(translations, list)
        or not translations
        or not isinstance(translations[0], dict)
    ):
        raise AIProviderResponseError(
            "No valid translation was returned by Azure."
        )

    translation = translations[0]
    translated_text = translation.get("text")
    returned_language = translation.get("to")

    if (
        not isinstance(translated_text, str)
        or not translated_text.strip()
        or returned_language != target_language
    ):
        raise AIProviderResponseError(
            "Azure returned an incomplete translation."
        )

    detected_language = None
    detected_language_data = result.get("detectedLanguage")

    if detected_language_data is not None:
        if not isinstance(detected_language_data, dict):
            raise AIProviderResponseError(
                "Azure returned invalid detected-language information."
            )

        detected_language = detected_language_data.get("language")

        if (
            detected_language is not None
            and detected_language not in SUPPORTED_TRANSLATION_LANGUAGES
        ):
            raise AIProviderResponseError(
                "Azure returned an unsupported detected language."
            )

    actual_source_language = source_language or detected_language

    return {
        "original_text": original_text,
        "translated_text": translated_text,
        "source_language": actual_source_language,
        "target_language": target_language,
    }


def _request_azure_translations(
    texts: list[str],
    target_language: str,
    source_language: str | None = None,
) -> list[dict]:
    """Send a validated batch of texts to Azure AI Translator."""
    query_params = {
        "api-version": "3.0",
        "to": target_language,
    }

    if source_language:
        query_params["from"] = source_language

    endpoint = settings.AZURE_TRANSLATOR_ENDPOINT.rstrip("/")
    url = f"{endpoint}/translate?{urlencode(query_params)}"

    headers = {
        "Ocp-Apim-Subscription-Key": settings.AZURE_TRANSLATOR_KEY,
        "Content-Type": "application/json; charset=UTF-8",
    }

    if settings.AZURE_TRANSLATOR_REGION:
        headers["Ocp-Apim-Subscription-Region"] = (
            settings.AZURE_TRANSLATOR_REGION
        )

    request_body = json.dumps(
        [{"text": item} for item in texts]
    ).encode("utf-8")

    request = Request(
        url=url,
        data=request_body,
        headers=headers,
        method="POST",
    )

    try:
        with urlopen(
            request,
            timeout=TRANSLATION_TIMEOUT_SECONDS,
        ) as response:
            response_data = json.loads(
                response.read().decode("utf-8")
            )

    except HTTPError as exc:
        logger.warning(
            "Azure Translator returned HTTP status %s.",
            exc.code,
        )

        if exc.code == 408:
            raise AIProviderTimeoutError(
                "The translation service request timed out."
            ) from exc

        if exc.code == 429 or exc.code >= 500:
            raise AIProviderUnavailableError(
                "The translation service is temporarily unavailable."
            ) from exc

        raise AIProviderResponseError(
            "The translation service rejected the request."
        ) from exc

    except TimeoutError as exc:
        raise AIProviderTimeoutError(
            "The translation service request timed out."
        ) from exc

    except URLError as exc:
        if isinstance(exc.reason, TimeoutError):
            raise AIProviderTimeoutError(
                "The translation service request timed out."
            ) from exc
        raise AIProviderUnavailableError(
            "Unable to connect to Azure Translator."
        ) from exc

    except (HTTPException, OSError) as exc:
        raise AIProviderUnavailableError(
            "Unable to connect to Azure Translator."
        ) from exc

    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise AIProviderResponseError(
            "Azure Translator returned an invalid response."
        ) from exc

    if not isinstance(response_data, list) or len(response_data) != len(texts):
        raise AIProviderResponseError(
            "Azure Translator returned an unexpected response."
        )

    return [
        _parse_translation_item(
            result=item,
            original_text=original_text,
            target_language=target_language,
            source_language=source_language,
        )
        for item, original_text in zip(response_data, texts, strict=True)
    ]


def _validate_positive_int(value: object, param_name: str) -> int:
    """Validate that a batching parameter is a strictly positive non-bool integer."""
    if isinstance(value, bool) or not isinstance(value, int) or value <= 0:
        raise ValueError(f"{param_name} must be a positive integer.")
    return value


def iter_translation_batches(
    texts: list[str],
    target_language: str,
    source_language: str | None = None,
    *,
    batch_size: int = MAX_TRANSLATION_BATCH_ITEMS,
    max_batch_chars: int = MAX_TRANSLATION_BATCH_CHARACTERS,
) -> Iterator[list[tuple[int, dict]]]:
    """
    Translate a sequence of texts in bounded Azure Translator batches.

    Yields lists of (original_index, translation_dict) per completed batch so callers
    can persist progress incrementally and deduplicates identical strings within
    a single run without redundant API calls.
    """
    valid_batch_size = _validate_positive_int(batch_size, "batch_size")
    valid_max_batch_chars = _validate_positive_int(max_batch_chars, "max_batch_chars")
    _validate_languages(target_language, source_language)

    cleaned_texts = [_clean_translation_text(item) for item in texts]
    for item in cleaned_texts:
        if len(item) > valid_max_batch_chars:
            raise ValueError(
                f"Text cannot exceed max_batch_chars ({valid_max_batch_chars} characters)."
            )

    def _generate_batches() -> Iterator[list[tuple[int, dict]]]:
        if not cleaned_texts:
            return

        _validate_translator_credentials()

        if source_language == target_language:
            yield [
                (
                    index,
                    {
                        "original_text": item,
                        "translated_text": item,
                        "source_language": source_language,
                        "target_language": target_language,
                    },
                )
                for index, item in enumerate(cleaned_texts)
            ]
            return

        # Deduplicate repeated segment texts while preserving positional mapping.
        text_to_indices: dict[str, list[int]] = {}
        for index, item in enumerate(cleaned_texts):
            text_to_indices.setdefault(item, []).append(index)

        unique_texts = list(text_to_indices.keys())
        current_batch: list[str] = []
        current_chars = 0

        def _flush_batch(batch: list[str]) -> list[tuple[int, dict]]:
            batch_results = _request_azure_translations(
                texts=batch,
                target_language=target_language,
                source_language=source_language,
            )
            mapped: list[tuple[int, dict]] = []
            for unique_text, result in zip(batch, batch_results, strict=True):
                for idx in text_to_indices[unique_text]:
                    mapped.append((idx, dict(result)))
            mapped.sort(key=lambda pair: pair[0])
            return mapped

        for item in unique_texts:
            item_len = len(item)
            if current_batch and (
                len(current_batch) >= valid_batch_size
                or current_chars + item_len > valid_max_batch_chars
            ):
                yield _flush_batch(current_batch)
                current_batch = []
                current_chars = 0

            current_batch.append(item)
            current_chars += item_len

        if current_batch:
            yield _flush_batch(current_batch)

    return _generate_batches()


def translate_texts(
    texts: list[str],
    target_language: str,
    source_language: str | None = None,
) -> list[dict]:
    """Translate multiple texts and return results aligned to the input order."""
    ordered_results: dict[int, dict] = {}
    for batch in iter_translation_batches(
        texts=texts,
        target_language=target_language,
        source_language=source_language,
    ):
        for index, result in batch:
            ordered_results[index] = result

    return [ordered_results[idx] for idx in range(len(texts))]


def translate_text(
    text: str,
    target_language: str,
    source_language: str | None = None,
) -> dict:
    """
    Translate text using Azure AI Translator.

    If source_language is None, Azure automatically detects the language.

    Returns:
        Dictionary containing original_text, translated_text,
        source_language and target_language.
    """
    cleaned_text = _clean_translation_text(text)
    _validate_languages(target_language, source_language)
    _validate_translator_credentials()

    if source_language == target_language:
        return {
            "original_text": cleaned_text,
            "translated_text": cleaned_text,
            "source_language": source_language,
            "target_language": target_language,
        }

    return _request_azure_translations(
        texts=[cleaned_text],
        target_language=target_language,
        source_language=source_language,
    )[0]
