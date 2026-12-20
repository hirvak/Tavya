
from contextlib import nullcontext

from app.schemas.ai_notes import AINoteRequest
from app.schemas.ai_workspace import (
    AIWorkspaceRequest,
    AIWorkspaceResponse,
)
from app.services.ai_notes_service import generate_ai_notes
from app.services.ai_summary_service import generate_summary
from app.services.ai_rewrite_service import rewrite_text
from app.services.ai_question_service import generate_questions
from app.services.ai_flashcard_service import generate_flashcards
from app.services.azure_openai_service import (
    ResolvedAzureOpenAIConfig,
    use_openai_config,
)
from app.services.azure_translation_service import translate_text


def run_ai_workspace(
    request: AIWorkspaceRequest,
    *,
    openai_config: ResolvedAzureOpenAIConfig | None = None,
) -> AIWorkspaceResponse:
    cleaned_text = request.text.strip()

    if not cleaned_text:
        raise ValueError("Text cannot be empty.")

    ctx = (
        use_openai_config(openai_config)
        if openai_config is not None
        else nullcontext()
    )

    with ctx:
        return _dispatch_ai_workspace(request, cleaned_text)


def _dispatch_ai_workspace(
    request: AIWorkspaceRequest,
    cleaned_text: str,
) -> AIWorkspaceResponse:

    if request.tool == "notes":
        note_request = AINoteRequest(
            note_type=request.note_type,
            language=request.language,
            title=request.title,
        )

        result = generate_ai_notes(
            transcript=cleaned_text,
            request=note_request,
        )

        return AIWorkspaceResponse(
            tool="notes",
            result=result.model_dump(),
            language=request.language,
        )

    if request.tool == "summary":
        result = generate_summary(
            transcript=cleaned_text,
            language=request.language,
        )

        return AIWorkspaceResponse(
            tool="summary",
            result=result.model_dump(),
            language=request.language,
        )

    if request.tool == "translation":
        if not request.target_language:
            raise ValueError("Target language is required for translation.")

        result = translate_text(
            text=cleaned_text,
            source_language=request.source_language,
            target_language=request.target_language,
        )

        return AIWorkspaceResponse(
            tool="translation",
            result=result,
            language=request.target_language,
        )

    if request.tool == "rewrite":
        result = rewrite_text(
            text=cleaned_text,
            tone=request.tone,
            language=request.language,
        )

        return AIWorkspaceResponse(
            tool="rewrite",
            result=result,
            language=request.language,
        )

    if request.tool == "questions":
        result = generate_questions(
            text=cleaned_text,
            question_type=request.question_type,
            difficulty=request.difficulty,
            question_count=request.question_count,
            language=request.language,
        )

        return AIWorkspaceResponse(
            tool="questions",
            result=result,
            language=request.language,
        )

    if request.tool == "flashcards":
        result = generate_flashcards(
            text=cleaned_text,
            flashcard_count=request.flashcard_count,
            language=request.language,
        )

        return AIWorkspaceResponse(
            tool="flashcards",
            result=result,
            language=request.language,
        )

    raise ValueError(
        f"The AI Workspace tool '{request.tool}' "
        "has not been implemented yet."
    )
