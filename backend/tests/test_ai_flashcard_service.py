
import json
from types import SimpleNamespace

import pytest

from app.services import ai_flashcard_service
from app.services.ai_errors import AIProviderResponseError


def make_flashcard(
    front="What is Python?",
    back="Python is a programming language.",
    explanation="Python is widely used for software development.",
):
    return {
        "front": front,
        "back": back,
        "explanation": explanation,
    }


def make_response(flashcards=None, language="en"):
    if flashcards is None:
        flashcards = [make_flashcard()]

    return SimpleNamespace(
        output_text=json.dumps({
            "flashcards": flashcards,
            "language": language,
        })
    )


class FakeResponses:
    def __init__(self, response):
        self.response = response
        self.call_arguments = None

    def create(self, **kwargs):
        self.call_arguments = kwargs
        return self.response


class FakeClient:
    def __init__(self, response):
        self.responses = FakeResponses(response)


def mock_azure_client(monkeypatch, response):
    client = FakeClient(response)

    monkeypatch.setattr(
        ai_flashcard_service,
        "get_azure_openai_client",
        lambda: client,
    )

    return client


def test_generate_flashcards_success(monkeypatch):
    flashcards = [
        make_flashcard(),
        make_flashcard(
            front="What is FastAPI?",
            back="A Python web framework.",
            explanation="FastAPI is used to build APIs.",
        ),
    ]

    client = mock_azure_client(
        monkeypatch,
        make_response(flashcards=flashcards),
    )

    result = ai_flashcard_service.generate_flashcards(
        text="Python is a programming language. FastAPI is a Python web framework.",
        flashcard_count=2,
        language="en",
    )

    assert len(result["flashcards"]) == 2
    assert result["flashcard_count"] == 2
    assert result["language"] == "en"
    assert result["flashcards"][0]["front"] == "What is Python?"
    assert result["flashcards"][0]["back"] == "Python is a programming language."
    assert result["flashcards"][0]["explanation"]
    assert client.responses.call_arguments["text"]["format"]["strict"] is True


@pytest.mark.parametrize("language", ["en", "hi", "gu"])
def test_generate_flashcards_supports_languages(
    monkeypatch,
    language,
):
    mock_azure_client(
        monkeypatch,
        make_response(language=language),
    )

    result = ai_flashcard_service.generate_flashcards(
        text="Sample educational content.",
        flashcard_count=1,
        language=language,
    )

    assert result["language"] == language


def test_generate_flashcards_strips_source_text(monkeypatch):
    client = mock_azure_client(
        monkeypatch,
        make_response(),
    )

    ai_flashcard_service.generate_flashcards(
        text="  Python is useful.  ",
        flashcard_count=1,
        language="en",
    )

    sent_input = client.responses.call_arguments["input"][1]["content"]

    assert "<source_text>\nPython is useful.\n</source_text>" in sent_input


def test_generate_flashcards_strips_generated_content(monkeypatch):
    flashcard = make_flashcard(
        front="  What is Python?  ",
        back="  A programming language.  ",
        explanation="  Python is widely used.  ",
    )

    mock_azure_client(
        monkeypatch,
        make_response(flashcards=[flashcard]),
    )

    result = ai_flashcard_service.generate_flashcards(
        text="Python is a programming language.",
        flashcard_count=1,
        language="en",
    )

    generated = result["flashcards"][0]

    assert generated["front"] == "What is Python?"
    assert generated["back"] == "A programming language."
    assert generated["explanation"] == "Python is widely used."


# User input validation: these remain ValueError.

def test_generate_flashcards_rejects_empty_text():
    with pytest.raises(ValueError, match="Text cannot be empty."):
        ai_flashcard_service.generate_flashcards(
            text="   ",
            flashcard_count=1,
            language="en",
        )


@pytest.mark.parametrize(
    "flashcard_count",
    [0, 21, True, 2.5],
)
def test_generate_flashcards_rejects_invalid_count(
    flashcard_count,
):
    with pytest.raises(ValueError):
        ai_flashcard_service.generate_flashcards(
            text="Sample text.",
            flashcard_count=flashcard_count,
            language="en",
        )


def test_generate_flashcards_rejects_unsupported_language():
    with pytest.raises(ValueError, match="Unsupported language."):
        ai_flashcard_service.generate_flashcards(
            text="Sample text.",
            flashcard_count=1,
            language="fr",
        )


# AI provider response validation: these use AIProviderResponseError.

def test_generate_flashcards_rejects_empty_azure_response(monkeypatch):
    mock_azure_client(
        monkeypatch,
        SimpleNamespace(output_text=""),
    )

    with pytest.raises(
        AIProviderResponseError,
        match="empty flashcards response",
    ):
        ai_flashcard_service.generate_flashcards(
            text="Sample text.",
            flashcard_count=1,
            language="en",
        )


def test_generate_flashcards_rejects_invalid_json(monkeypatch):
    mock_azure_client(
        monkeypatch,
        SimpleNamespace(output_text='{"flashcards":'),
    )

    with pytest.raises(
        AIProviderResponseError,
        match="invalid flashcards JSON",
    ):
        ai_flashcard_service.generate_flashcards(
            text="Sample text.",
            flashcard_count=1,
            language="en",
        )


def test_generate_flashcards_rejects_non_object_response(monkeypatch):
    mock_azure_client(
        monkeypatch,
        SimpleNamespace(output_text=json.dumps(["invalid"])),
    )

    with pytest.raises(
        AIProviderResponseError,
        match="invalid flashcards response",
    ):
        ai_flashcard_service.generate_flashcards(
            text="Sample text.",
            flashcard_count=1,
            language="en",
        )


def test_generate_flashcards_rejects_missing_flashcards(monkeypatch):
    mock_azure_client(
        monkeypatch,
        SimpleNamespace(
            output_text=json.dumps({"language": "en"})
        ),
    )

    with pytest.raises(
        AIProviderResponseError,
        match="invalid flashcards",
    ):
        ai_flashcard_service.generate_flashcards(
            text="Sample text.",
            flashcard_count=1,
            language="en",
        )


def test_generate_flashcards_rejects_wrong_count(monkeypatch):
    mock_azure_client(
        monkeypatch,
        make_response(flashcards=[make_flashcard()]),
    )

    with pytest.raises(
        AIProviderResponseError,
        match="incorrect number",
    ):
        ai_flashcard_service.generate_flashcards(
            text="Sample text.",
            flashcard_count=2,
            language="en",
        )


def test_generate_flashcards_rejects_invalid_flashcard(monkeypatch):
    mock_azure_client(
        monkeypatch,
        make_response(flashcards=["invalid"]),
    )

    with pytest.raises(
        AIProviderResponseError,
        match="invalid flashcard",
    ):
        ai_flashcard_service.generate_flashcards(
            text="Sample text.",
            flashcard_count=1,
            language="en",
        )


@pytest.mark.parametrize(
    "field,value,error_message",
    [
        ("front", "   ", "empty front"),
        ("back", "   ", "empty back"),
        ("explanation", "   ", "empty explanation"),
        ("front", 123, "empty front"),
        ("back", None, "empty back"),
        ("explanation", [], "empty explanation"),
    ],
)
def test_generate_flashcards_rejects_invalid_fields(
    monkeypatch,
    field,
    value,
    error_message,
):
    flashcard = make_flashcard()
    flashcard[field] = value

    mock_azure_client(
        monkeypatch,
        make_response(flashcards=[flashcard]),
    )

    with pytest.raises(
        AIProviderResponseError,
        match=error_message,
    ):
        ai_flashcard_service.generate_flashcards(
            text="Sample text.",
            flashcard_count=1,
            language="en",
        )


def test_generate_flashcards_rejects_language_mismatch(monkeypatch):
    mock_azure_client(
        monkeypatch,
        make_response(language="hi"),
    )

    with pytest.raises(
        AIProviderResponseError,
        match="different language",
    ):
        ai_flashcard_service.generate_flashcards(
            text="Sample text.",
            flashcard_count=1,
            language="en",
        )
