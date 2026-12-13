
from openai import APIError

from app.core.config import settings
from app.services.azure_openai_service import get_azure_openai_client


EMBEDDING_DIMENSIONS = 3072


def generate_embedding(text: str) -> list[float]:
    """
    Generate a 3072-dimensional embedding using Azure OpenAI.
    """

    if not text or not text.strip():
        raise ValueError("Text cannot be empty.")

    if not settings.AZURE_OPENAI_EMBEDDING_DEPLOYMENT:
        raise RuntimeError(
            "Azure OpenAI embedding deployment is not configured."
        )

    client = get_azure_openai_client()

    try:
        response = client.embeddings.create(
            model=settings.AZURE_OPENAI_EMBEDDING_DEPLOYMENT,
            input=text.strip(),
        )

        embedding = response.data[0].embedding

        if len(embedding) != EMBEDDING_DIMENSIONS:
            raise RuntimeError(
                f"Expected {EMBEDDING_DIMENSIONS} dimensions, "
                f"received {len(embedding)}."
            )

        return embedding

    except APIError as exc:
        raise RuntimeError(
            f"Azure OpenAI embedding generation failed: {exc}"
        ) from exc
