
from openai import OpenAI

from app.core.config import settings


def get_azure_openai_client() -> OpenAI:
    """
    Create an Azure OpenAI client using the Azure v1 endpoint.
    """

    if not settings.AZURE_OPENAI_API_KEY:
        raise RuntimeError("Azure OpenAI API key is not configured.")

    if not settings.AZURE_OPENAI_ENDPOINT:
        raise RuntimeError("Azure OpenAI endpoint is not configured.")

    base_url = (
        f"{settings.AZURE_OPENAI_ENDPOINT.rstrip('/')}/openai/v1/"
    )

    return OpenAI(
        api_key=settings.AZURE_OPENAI_API_KEY,
        base_url=base_url,
        timeout=settings.AZURE_OPENAI_TIMEOUT_SECONDS,
    )
