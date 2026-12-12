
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

    # 1. Validate input.
    if not text or not text.strip():
        raise ValueError("Text cannot be empty.")

    text = text.strip()

    if len(text) > MAX_TRANSLATION_CHARACTERS:
        raise ValueError(
            f"Text cannot exceed {MAX_TRANSLATION_CHARACTERS} characters."
        )

    if target_language not in SUPPORTED_TRANSLATION_LANGUAGES:
        raise ValueError(f"Unsupported target language: {target_language}")

    if (
        source_language is not None
        and source_language not in SUPPORTED_TRANSLATION_LANGUAGES
    ):
        raise ValueError(f"Unsupported source language: {source_language}")

    # 2. Validate Azure credentials.
    if not settings.AZURE_TRANSLATOR_KEY:
        raise AIProviderUnavailableError(
            "Azure Translator key is not configured."
        )

    if not settings.AZURE_TRANSLATOR_ENDPOINT:
        raise AIProviderUnavailableError(
            "Azure Translator endpoint is not configured."
        )

    # 3. Avoid an unnecessary API call for same-language translation.
    if source_language == target_language:
        return {
            "original_text": text,
            "translated_text": text,
            "source_language": source_language,
            "target_language": target_language,
        }

    # 4. Build the Azure Translator request URL.
    query_params = {
        "api-version": "3.0",
        "to": target_language,
    }

    if source_language:
        query_params["from"] = source_language

    endpoint = settings.AZURE_TRANSLATOR_ENDPOINT.rstrip("/")
    url = f"{endpoint}/translate?{urlencode(query_params)}"

    # 5. Prepare request headers.
    headers = {
        "Ocp-Apim-Subscription-Key": settings.AZURE_TRANSLATOR_KEY,
        "Content-Type": "application/json; charset=UTF-8",
    }

    if settings.AZURE_TRANSLATOR_REGION:
        headers["Ocp-Apim-Subscription-Region"] = (
            settings.AZURE_TRANSLATOR_REGION
        )

    # 6. Prepare request body.
    request_body = json.dumps([{"text": text}]).encode("utf-8")

    request = Request(
        url=url,
        data=request_body,
        headers=headers,
        method="POST",
    )

    # 7. Send request to Azure.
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
        raise AIProviderUnavailableError(
            "Unable to connect to Azure Translator."
        ) from exc

    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise AIProviderResponseError(
            "Azure Translator returned an invalid response."
        ) from exc

    # 8. Validate the Azure response structure.
    if (
        not isinstance(response_data, list)
        or not response_data
        or not isinstance(response_data[0], dict)
    ):
        raise AIProviderResponseError(
            "Azure Translator returned an unexpected response."
        )

    result = response_data[0]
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

    # 9. Read the detected source language, if available.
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
        "original_text": text,
        "translated_text": translated_text,
        "source_language": actual_source_language,
        "target_language": target_language,
    }
