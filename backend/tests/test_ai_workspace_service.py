
import pytest
from pydantic import ValidationError

from app.schemas.ai_notes import AINoteResponse
from app.schemas.ai_summary import AISummaryResponse
from app.schemas.ai_workspace import AIWorkspaceRequest
from app.services import ai_workspace_service


def test_workspace_notes_calls_existing_service(monkeypatch):
    expected = AINoteResponse(
        title="Project Notes",
        content="These are detailed project notes.",
        note_type="detailed",
        language="en",
    )

    state = {}

    def fake_generate_ai_notes(transcript, request):
        state["transcript"] = transcript
        state["request"] = request
        return expected

    monkeypatch.setattr(
        ai_workspace_service,
        "generate_ai_notes",
        fake_generate_ai_notes,
    )

    request = AIWorkspaceRequest(
        tool="notes",
        text="  Project discussion transcript.  ",
        language="en",
        note_type="detailed",
        title="Project Notes",
    )

    result = ai_workspace_service.run_ai_workspace(request)

    assert result.tool == "notes"
    assert result.language == "en"
    assert result.result == expected.model_dump()
    assert state["transcript"] == "Project discussion transcript."
    assert state["request"].title == "Project Notes"
    assert state["request"].note_type == "detailed"


def test_workspace_summary_calls_existing_service(monkeypatch):
    expected = AISummaryResponse(
        summary="The team discussed the project.",
        key_points=["The deadline is Friday."],
        action_items=["Complete testing."],
        language="en",
    )

    state = {}

    def fake_generate_summary(transcript, language):
        state["transcript"] = transcript
        state["language"] = language
        return expected

    monkeypatch.setattr(
        ai_workspace_service,
        "generate_summary",
        fake_generate_summary,
    )

    request = AIWorkspaceRequest(
        tool="summary",
        text="The team discussed the project.",
        language="en",
    )

    result = ai_workspace_service.run_ai_workspace(request)

    assert result.tool == "summary"
    assert result.language == "en"
    assert result.result == expected.model_dump()
    assert state["transcript"] == "The team discussed the project."
    assert state["language"] == "en"


def test_workspace_translation_calls_existing_service(monkeypatch):
    expected = {
        "original_text": "Hello",
        "translated_text": "નમસ્તે",
        "source_language": "en",
        "target_language": "gu",
    }

    state = {}

    def fake_translate_text(text, source_language, target_language):
        state["text"] = text
        state["source_language"] = source_language
        state["target_language"] = target_language
        return expected

    monkeypatch.setattr(
        ai_workspace_service,
        "translate_text",
        fake_translate_text,
    )

    request = AIWorkspaceRequest(
        tool="translation",
        text="Hello",
        source_language="en",
        target_language="gu",
    )

    result = ai_workspace_service.run_ai_workspace(request)

    assert result.tool == "translation"
    assert result.language == "gu"
    assert result.result == expected
    assert state["text"] == "Hello"
    assert state["source_language"] == "en"
    assert state["target_language"] == "gu"


def test_workspace_translation_supports_auto_detection(monkeypatch):
    expected = {
        "original_text": "Hello",
        "translated_text": "નમસ્તે",
        "source_language": "en",
        "target_language": "gu",
    }

    state = {}

    def fake_translate_text(text, source_language, target_language):
        state["source_language"] = source_language
        return expected

    monkeypatch.setattr(
        ai_workspace_service,
        "translate_text",
        fake_translate_text,
    )

    request = AIWorkspaceRequest(
        tool="translation",
        text="Hello",
        target_language="gu",
    )

    result = ai_workspace_service.run_ai_workspace(request)

    assert result.result == expected
    assert state["source_language"] is None


def test_workspace_rewrite_calls_existing_service(monkeypatch):
    expected = {
        "original_text": "hey how are you",
        "rewritten_text": "Hello, how are you?",
        "tone": "professional",
        "language": "en",
    }

    state = {}

    def fake_rewrite_text(text, tone, language):
        state["text"] = text
        state["tone"] = tone
        state["language"] = language
        return expected

    monkeypatch.setattr(
        ai_workspace_service,
        "rewrite_text",
        fake_rewrite_text,
    )

    request = AIWorkspaceRequest(
        tool="rewrite",
        text="  hey how are you  ",
        tone="professional",
        language="en",
    )

    result = ai_workspace_service.run_ai_workspace(request)

    assert result.tool == "rewrite"
    assert result.language == "en"
    assert result.result == expected
    assert state["text"] == "hey how are you"
    assert state["tone"] == "professional"
    assert state["language"] == "en"


def test_workspace_questions_calls_existing_service(monkeypatch):
    expected = {
        "questions": [
            {
                "question": "What is the main topic?",
                "question_type": "mcq",
                "options": [
                    "Option A",
                    "Option B",
                    "Option C",
                    "Option D",
                ],
                "correct_answer": "Option A",
                "explanation": "This answer is supported by the source material.",
            }
        ],
        "question_type": "mcq",
        "difficulty": "easy",
        "question_count": 1,
        "language": "en",
    }

    state = {}

    def fake_generate_questions(
        text,
        question_type,
        difficulty,
        question_count,
        language,
    ):
        state["text"] = text
        state["question_type"] = question_type
        state["difficulty"] = difficulty
        state["question_count"] = question_count
        state["language"] = language
        return expected

    monkeypatch.setattr(
        ai_workspace_service,
        "generate_questions",
        fake_generate_questions,
    )

    request = AIWorkspaceRequest(
        tool="questions",
        text="  Python is a programming language.  ",
        question_type="mcq",
        difficulty="easy",
        question_count=1,
        language="en",
    )

    result = ai_workspace_service.run_ai_workspace(request)

    assert result.tool == "questions"
    assert result.language == "en"
    assert result.result == expected

    assert state["text"] == "Python is a programming language."
    assert state["question_type"] == "mcq"
    assert state["difficulty"] == "easy"
    assert state["question_count"] == 1
    assert state["language"] == "en"


def test_workspace_flashcards_calls_existing_service(monkeypatch):
    expected = {
        "flashcards": [
            {
                "front": "What is Python?",
                "back": "A high-level programming language.",
                "explanation": "Python is known for readable syntax.",
            }
        ],
        "flashcard_count": 1,
        "language": "en",
    }

    state = {}

    def fake_generate_flashcards(text, flashcard_count, language):
        state["text"] = text
        state["flashcard_count"] = flashcard_count
        state["language"] = language
        return expected

    monkeypatch.setattr(
        ai_workspace_service,
        "generate_flashcards",
        fake_generate_flashcards,
    )

    request = AIWorkspaceRequest(
        tool="flashcards",
        text="  Python is a high-level programming language.  ",
        flashcard_count=1,
        language="en",
    )

    result = ai_workspace_service.run_ai_workspace(request)

    assert result.tool == "flashcards"
    assert result.language == "en"
    assert result.result == expected
    assert state["text"] == "Python is a high-level programming language."
    assert state["flashcard_count"] == 1
    assert state["language"] == "en"


def test_workspace_rejects_empty_text():
    with pytest.raises(
        ValidationError,
        match="Text cannot be empty.",
    ):
        AIWorkspaceRequest(
            tool="summary",
            text="   ",
            language="en",
        )
