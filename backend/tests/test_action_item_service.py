
import pytest

from app.services import action_item_service


def test_extract_action_items_success(monkeypatch):
    expected_items = [
        {
            "task": "Prepare database documentation",
            "assignee": "Hirva",
            "deadline": "Friday",
            "priority": "high",
            "source_quote": "Hirva will prepare database documentation by Friday.",
        }
    ]

    monkeypatch.setattr(
        action_item_service,
        "get_azure_openai_client",
        lambda: None,
    )

    class FakeMessage:
        content = (
            '{"action_items": ['
            '{"task": "Prepare database documentation",'
            '"assignee": "Hirva",'
            '"deadline": "Friday",'
            '"priority": "high",'
            '"source_quote": "Hirva will prepare database documentation by Friday."}'
            ']}'
        )

    class FakeChoice:
        message = FakeMessage()

    class FakeResponse:
        choices = [FakeChoice()]

    class FakeCompletions:
        def create(self, **kwargs):
            return FakeResponse()

    class FakeChat:
        completions = FakeCompletions()

    class FakeClient:
        chat = FakeChat()

    monkeypatch.setattr(
        action_item_service,
        "get_azure_openai_client",
        lambda: FakeClient(),
    )

    result = action_item_service.extract_action_items(
        "Hirva will prepare database documentation by Friday."
    )

    assert result == expected_items


def test_extract_action_items_empty_text():
    with pytest.raises(ValueError, match="Text cannot be empty"):
        action_item_service.extract_action_items("   ")


def test_extract_action_items_no_tasks(monkeypatch):
    class FakeMessage:
        content = '{"action_items": []}'

    class FakeChoice:
        message = FakeMessage()

    class FakeResponse:
        choices = [FakeChoice()]

    class FakeCompletions:
        def create(self, **kwargs):
            return FakeResponse()

    class FakeChat:
        completions = FakeCompletions()

    class FakeClient:
        chat = FakeChat()

    monkeypatch.setattr(
        action_item_service,
        "get_azure_openai_client",
        lambda: FakeClient(),
    )

    result = action_item_service.extract_action_items(
        "We discussed the project architecture."
    )

    assert result == []


def test_extract_action_items_invalid_json(monkeypatch):
    class FakeMessage:
        content = "not valid json"

    class FakeChoice:
        message = FakeMessage()

    class FakeResponse:
        choices = [FakeChoice()]

    class FakeCompletions:
        def create(self, **kwargs):
            return FakeResponse()

    class FakeChat:
        completions = FakeCompletions()

    class FakeClient:
        chat = FakeChat()

    monkeypatch.setattr(
        action_item_service,
        "get_azure_openai_client",
        lambda: FakeClient(),
    )

    with pytest.raises(RuntimeError, match="invalid action-item data"):
        action_item_service.extract_action_items("Complete the assignment.")
