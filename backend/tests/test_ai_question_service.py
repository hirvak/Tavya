
import json
from types import SimpleNamespace

import pytest

from app.services import ai_question_service
from app.services.ai_errors import AIProviderResponseError


def make_question(
    question_type="mcq",
    options=None,
    correct_answer=None,
):
    if options is None:
        options = ["Option A", "Option B", "Option C", "Option D"]

    if correct_answer is None:
        correct_answer = options[0] if options else "Sample answer"

    return {
        "question": "What is the main topic?",
        "question_type": question_type,
        "options": options,
        "correct_answer": correct_answer,
        "explanation": "This answer is supported by the source material.",
    }


def make_response(
    questions=None,
    language="en",
    difficulty="medium",
):
    if questions is None:
        questions = [make_question()]

    return SimpleNamespace(
        output_text=json.dumps({
            "questions": questions,
            "language": language,
            "difficulty": difficulty,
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
        ai_question_service,
        "get_azure_openai_client",
        lambda: client,
    )

    return client


def test_generate_mcq_questions_success(monkeypatch):
    questions = [
        make_question(),
        make_question(),
    ]

    client = mock_azure_client(
        monkeypatch,
        make_response(questions=questions),
    )

    result = ai_question_service.generate_questions(
        text="Python is a programming language.",
        question_type="mcq",
        difficulty="medium",
        question_count=2,
        language="en",
    )

    assert len(result["questions"]) == 2
    assert result["question_type"] == "mcq"
    assert result["difficulty"] == "medium"
    assert result["question_count"] == 2
    assert result["language"] == "en"

    assert client.responses.call_arguments["text"]["format"]["strict"] is True


@pytest.mark.parametrize(
    "question_type,questions",
    [
        ("mcq", [make_question()]),
        (
            "short_answer",
            [make_question(
                question_type="short_answer",
                options=[],
                correct_answer="Python",
            )],
        ),
        (
            "true_false",
            [make_question(
                question_type="true_false",
                options=["True", "False"],
                correct_answer="True",
            )],
        ),
        (
            "mixed",
            [
                make_question(),
                make_question(
                    question_type="short_answer",
                    options=[],
                    correct_answer="Python",
                ),
                make_question(
                    question_type="true_false",
                    options=["True", "False"],
                    correct_answer="True",
                ),
            ],
        ),
    ],
)
def test_generate_supported_question_types(
    monkeypatch,
    question_type,
    questions,
):
    mock_azure_client(
        monkeypatch,
        make_response(
            questions=questions,
            difficulty="easy",
        ),
    )

    result = ai_question_service.generate_questions(
        text="Python is a programming language.",
        question_type=question_type,
        difficulty="easy",
        question_count=len(questions),
        language="en",
    )

    assert result["question_type"] == question_type
    assert result["difficulty"] == "easy"
    assert len(result["questions"]) == len(questions)


def test_generate_questions_strips_source_text(monkeypatch):
    client = mock_azure_client(
        monkeypatch,
        make_response(),
    )

    result = ai_question_service.generate_questions(
        text="  Python is useful.  ",
        question_type="mcq",
        difficulty="medium",
        question_count=1,
        language="en",
    )

    sent_input = client.responses.call_arguments["input"][1]["content"]

    assert "<source_text>\nPython is useful.\n</source_text>" in sent_input
    assert result["questions"]


def test_generate_questions_rejects_empty_text():
    with pytest.raises(ValueError, match="Text cannot be empty."):
        ai_question_service.generate_questions(
            text="   ",
            question_type="mcq",
            difficulty="medium",
            question_count=1,
            language="en",
        )


def test_generate_questions_rejects_unsupported_type():
    with pytest.raises(ValueError, match="Unsupported question type."):
        ai_question_service.generate_questions(
            text="Sample text",
            question_type="essay",
            difficulty="medium",
            question_count=1,
            language="en",
        )


def test_generate_questions_rejects_unsupported_difficulty():
    with pytest.raises(ValueError, match="Unsupported difficulty."):
        ai_question_service.generate_questions(
            text="Sample text",
            question_type="mcq",
            difficulty="expert",
            question_count=1,
            language="en",
        )


@pytest.mark.parametrize("question_count", [0, 21, True, 2.5])
def test_generate_questions_rejects_invalid_count(question_count):
    with pytest.raises(ValueError):
        ai_question_service.generate_questions(
            text="Sample text",
            question_type="mcq",
            difficulty="medium",
            question_count=question_count,
            language="en",
        )


def test_generate_questions_rejects_unsupported_language():
    with pytest.raises(ValueError, match="Unsupported language."):
        ai_question_service.generate_questions(
            text="Sample text",
            question_type="mcq",
            difficulty="medium",
            question_count=1,
            language="fr",
        )


def test_generate_questions_rejects_empty_azure_response(monkeypatch):
    mock_azure_client(
        monkeypatch,
        SimpleNamespace(output_text=""),
    )

    with pytest.raises(
        AIProviderResponseError,
        match="empty questions response",
    ):
        ai_question_service.generate_questions(
            text="Sample text",
            question_type="mcq",
            difficulty="medium",
            question_count=1,
            language="en",
        )


def test_generate_questions_rejects_invalid_json(monkeypatch):
    mock_azure_client(
        monkeypatch,
        SimpleNamespace(output_text='{"questions":'),
    )

    with pytest.raises(
        AIProviderResponseError,
        match="invalid questions JSON",
    ):
        ai_question_service.generate_questions(
            text="Sample text",
            question_type="mcq",
            difficulty="medium",
            question_count=1,
            language="en",
        )


def test_generate_questions_rejects_wrong_question_count(monkeypatch):
    mock_azure_client(
        monkeypatch,
        make_response(questions=[make_question()]),
    )

    with pytest.raises(
        AIProviderResponseError,
        match="incorrect number",
    ):
        ai_question_service.generate_questions(
            text="Sample text",
            question_type="mcq",
            difficulty="medium",
            question_count=2,
            language="en",
        )


def test_generate_questions_rejects_empty_question(monkeypatch):
    question = make_question()
    question["question"] = "   "

    mock_azure_client(
        monkeypatch,
        make_response(questions=[question]),
    )

    with pytest.raises(
        AIProviderResponseError,
        match="question is empty",
    ):
        ai_question_service.generate_questions(
            text="Sample text",
            question_type="mcq",
            difficulty="medium",
            question_count=1,
            language="en",
        )


def test_generate_questions_rejects_invalid_question_type(monkeypatch):
    question = make_question()
    question["question_type"] = "essay"

    mock_azure_client(
        monkeypatch,
        make_response(questions=[question]),
    )

    with pytest.raises(
        AIProviderResponseError,
        match="invalid question type",
    ):
        ai_question_service.generate_questions(
            text="Sample text",
            question_type="mixed",
            difficulty="medium",
            question_count=1,
            language="en",
        )


def test_generate_questions_rejects_invalid_mcq_options(monkeypatch):
    question = make_question(
        options=["Option A", "Option B"],
        correct_answer="Option A",
    )

    mock_azure_client(
        monkeypatch,
        make_response(questions=[question]),
    )

    with pytest.raises(
        AIProviderResponseError,
        match="Invalid MCQ",
    ):
        ai_question_service.generate_questions(
            text="Sample text",
            question_type="mcq",
            difficulty="medium",
            question_count=1,
            language="en",
        )


def test_generate_questions_rejects_mcq_answer_not_in_options(monkeypatch):
    question = make_question(correct_answer="Option E")

    mock_azure_client(
        monkeypatch,
        make_response(questions=[question]),
    )

    with pytest.raises(
        AIProviderResponseError,
        match="Invalid MCQ",
    ):
        ai_question_service.generate_questions(
            text="Sample text",
            question_type="mcq",
            difficulty="medium",
            question_count=1,
            language="en",
        )


def test_generate_questions_rejects_short_answer_options(monkeypatch):
    question = make_question(
        question_type="short_answer",
        options=["Option A"],
        correct_answer="Python",
    )

    mock_azure_client(
        monkeypatch,
        make_response(questions=[question]),
    )

    with pytest.raises(
        AIProviderResponseError,
        match="Short-answer",
    ):
        ai_question_service.generate_questions(
            text="Sample text",
            question_type="short_answer",
            difficulty="medium",
            question_count=1,
            language="en",
        )


def test_generate_questions_rejects_invalid_true_false_options(monkeypatch):
    question = make_question(
        question_type="true_false",
        options=["True"],
        correct_answer="True",
    )

    mock_azure_client(
        monkeypatch,
        make_response(questions=[question]),
    )

    with pytest.raises(
        AIProviderResponseError,
        match="true-or-false",
    ):
        ai_question_service.generate_questions(
            text="Sample text",
            question_type="true_false",
            difficulty="medium",
            question_count=1,
            language="en",
        )


def test_generate_questions_rejects_question_type_mismatch(monkeypatch):
    question = make_question(
        question_type="short_answer",
        options=[],
        correct_answer="Python",
    )

    mock_azure_client(
        monkeypatch,
        make_response(questions=[question]),
    )

    with pytest.raises(
        AIProviderResponseError,
        match="different question type",
    ):
        ai_question_service.generate_questions(
            text="Sample text",
            question_type="mcq",
            difficulty="medium",
            question_count=1,
            language="en",
        )


def test_generate_questions_rejects_language_mismatch(monkeypatch):
    mock_azure_client(
        monkeypatch,
        make_response(language="hi"),
    )

    with pytest.raises(
        AIProviderResponseError,
        match="different language",
    ):
        ai_question_service.generate_questions(
            text="Sample text",
            question_type="mcq",
            difficulty="medium",
            question_count=1,
            language="en",
        )


def test_generate_questions_rejects_difficulty_mismatch(monkeypatch):
    mock_azure_client(
        monkeypatch,
        make_response(difficulty="easy"),
    )

    with pytest.raises(
        AIProviderResponseError,
        match="different difficulty",
    ):
        ai_question_service.generate_questions(
            text="Sample text",
            question_type="mcq",
            difficulty="medium",
            question_count=1,
            language="en",
        )
