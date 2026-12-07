
import json
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from app.core.config import settings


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

    Args:
        text: Text to translate.
        target_language: Target language code (en, hi, gu).
        source_language: Optional source language code.
            None enables automatic source-language detection.

    Returns:
        Dictionary containing:
        - original_text
        - translated_text
        - source_language
        - target_language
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
        raise ValueError(
            f"Unsupported target language: {target_language}"
        )

    if (
        source_language is not None
        and source_language not in SUPPORTED_TRANSLATION_LANGUAGES
    ):
        raise ValueError(
            f"Unsupported source language: {source_language}"
        )

    # 2. Validate Azure credentials.
    if not settings.AZURE_TRANSLATOR_KEY:
        raise RuntimeError(
            "Azure Translator key is not configured."
        )

    if not settings.AZURE_TRANSLATOR_ENDPOINT:
        raise RuntimeError(
            "Azure Translator endpoint is not configured."
        )

    # 3. Handle same-language translation.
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

    url = (
        f"{endpoint}/translate?"
        f"{urlencode(query_params)}"
    )

    # 5. Prepare request headers.
    headers = {
        "Ocp-Apim-Subscription-Key": settings.AZURE_TRANSLATOR_KEY,
        "Content-Type": "application/json; charset=UTF-8",
    }

    # Global Translator resources do not require a region header.
    if settings.AZURE_TRANSLATOR_REGION:
        headers["Ocp-Apim-Subscription-Region"] = (
            settings.AZURE_TRANSLATOR_REGION
        )

    # 6. Prepare request body.
    request_body = json.dumps([
        {"text": text}
    ]).encode("utf-8")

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
        error_body = exc.read().decode("utf-8", errors="replace")

        print("Azure Translator HTTP status:", exc.code)
        print("Azure Translator error response:", error_body)

        raise RuntimeError(
            f"Azure Translator returned HTTP {exc.code}: {error_body}"
        ) from exc

    except URLError as exc:
        raise RuntimeError(
            "Unable to connect to Azure Translator."
        ) from exc

    except TimeoutError as exc:
        raise RuntimeError(
            "Azure Translator request timed out."
        ) from exc

    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise RuntimeError(
            "Azure Translator returned an invalid response."
        ) from exc

    # 8. Validate Azure response.
    if (
        not isinstance(response_data, list)
        or not response_data
        or not isinstance(response_data[0], dict)
    ):
        raise RuntimeError(
            "Azure Translator returned an unexpected response."
        )

    result = response_data[0]

    translations = result.get("translations", [])

    if not translations or not isinstance(translations[0], dict):
        raise RuntimeError(
            "No translation was returned by Azure."
        )

    translated_text = translations[0].get("text")
    returned_language = translations[0].get("to")

    if not translated_text or returned_language != target_language:
        raise RuntimeError(
            "Azure returned an incomplete translation."
        )

    # 9. Get detected source language.
    detected_language = result.get(
        "detectedLanguage", {}
    ).get("language")

    actual_source_language = source_language or detected_language

    return {
        "original_text": text,
        "translated_text": translated_text,
        "source_language": actual_source_language,
        "target_language": target_language,
    }
