"""Pydantic schemas for user Bring Your Own Key (BYOK) Azure OpenAI settings."""

from datetime import datetime
import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.core.ai_endpoint_validation import validate_azure_openai_endpoint

DEFAULT_CHAT_DEPLOYMENT_SUGGESTION = "gpt-4.1-mini"
DEFAULT_EMBEDDING_DEPLOYMENT_SUGGESTION = "text-embedding-3-large"
_DEPLOYMENT_NAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")


def _validate_deployment_name(raw_value: str, field_label: str) -> str:
    cleaned = raw_value.strip()
    if not cleaned:
        raise ValueError(f"{field_label} is required.")
    if not _DEPLOYMENT_NAME_RE.fullmatch(cleaned):
        raise ValueError(
            f"{field_label} may only contain letters, numbers, '.', '_', and '-'."
        )
    return cleaned


class UserAIConfigUpdateRequest(BaseModel):
    use_custom_openai: bool = True
    azure_openai_endpoint: str = Field(min_length=1, max_length=500)
    azure_openai_api_key: str | None = Field(
        default=None,
        max_length=512,
    )
    chat_deployment: str = Field(
        default=DEFAULT_CHAT_DEPLOYMENT_SUGGESTION,
        min_length=1,
        max_length=128,
    )
    embedding_deployment: str = Field(
        default=DEFAULT_EMBEDDING_DEPLOYMENT_SUGGESTION,
        min_length=1,
        max_length=128,
    )

    model_config = ConfigDict(extra="forbid")

    @field_validator("azure_openai_endpoint")
    @classmethod
    def validate_endpoint(cls, value: str) -> str:
        return validate_azure_openai_endpoint(value)

    @field_validator("azure_openai_api_key")
    @classmethod
    def validate_optional_api_key(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("chat_deployment")
    @classmethod
    def validate_chat_deployment(cls, value: str) -> str:
        return _validate_deployment_name(value, "Chat deployment name")

    @field_validator("embedding_deployment")
    @classmethod
    def validate_embedding_deployment(cls, value: str) -> str:
        return _validate_deployment_name(value, "Embedding deployment name")


class UserAIConfigModeRequest(BaseModel):
    use_custom_openai: bool | None = None
    mode: Literal["default", "custom"] | None = None

    model_config = ConfigDict(extra="forbid")

    @model_validator(mode="after")
    def validate_choice(self):
        if self.mode is None and self.use_custom_openai is None:
            raise ValueError("Provide either 'mode' or 'use_custom_openai'.")
        if self.mode is not None and self.use_custom_openai is not None:
            expected_custom = self.mode == "custom"
            if expected_custom != self.use_custom_openai:
                raise ValueError("'mode' and 'use_custom_openai' must agree.")
        return self


class UserAIConfigTestRequest(BaseModel):
    azure_openai_endpoint: str | None = Field(default=None, max_length=500)
    azure_openai_api_key: str | None = Field(default=None, max_length=512)
    chat_deployment: str | None = Field(default=None, max_length=128)
    embedding_deployment: str | None = Field(default=None, max_length=128)

    model_config = ConfigDict(extra="forbid")

    @field_validator("azure_openai_endpoint")
    @classmethod
    def validate_optional_endpoint(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        return validate_azure_openai_endpoint(value)

    @field_validator("azure_openai_api_key")
    @classmethod
    def validate_optional_api_key(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("chat_deployment")
    @classmethod
    def validate_optional_chat_deployment(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        return _validate_deployment_name(value, "Chat deployment name")

    @field_validator("embedding_deployment")
    @classmethod
    def validate_optional_embedding_deployment(
        cls, value: str | None
    ) -> str | None:
        if value is None or not value.strip():
            return None
        return _validate_deployment_name(value, "Embedding deployment name")


class EmbeddingCompatibilitySummary(BaseModel):
    total_chunks: int = 0
    matching_chunks: int = 0
    outdated_chunks: int = 0
    needs_reindex: bool = False
    failed_transcripts_count: int = 0
    current_provider: Literal["unset", "default", "custom"]
    current_embedding_deployment: str


class DefaultDeploymentSuggestions(BaseModel):
    chat_deployment: str = DEFAULT_CHAT_DEPLOYMENT_SUGGESTION
    embedding_deployment: str = DEFAULT_EMBEDDING_DEPLOYMENT_SUGGESTION


class UserAIConfigResponse(BaseModel):
    mode: Literal["unset", "default", "custom"]
    selected_provider: Literal["default", "custom"] | None = None
    ai_access_unlocked: bool = False
    ai_lock_reason: str | None = None
    use_custom_openai: bool
    has_custom_config: bool
    has_saved_api_key: bool
    azure_openai_endpoint: str | None = None
    masked_api_key: str | None = None
    chat_deployment: str | None = None
    embedding_deployment: str | None = None
    default_suggestions: DefaultDeploymentSuggestions = Field(
        default_factory=DefaultDeploymentSuggestions
    )
    default_available: bool
    last_tested_at: datetime | None = None
    last_test_status: Literal["valid", "invalid"] | None = None
    updated_at: datetime | None = None
    embedding_status: EmbeddingCompatibilitySummary


class UserAIConfigTestResponse(BaseModel):
    success: bool
    tested_source: Literal["saved", "custom_input"]
    chat_ok: bool
    responses_api_ok: bool
    structured_output_ok: bool
    embedding_ok: bool
    embedding_dimensions: int | None = None
    expected_embedding_dimensions: int
    message: str
    tested_at: datetime


class UserKnowledgeReindexRequest(BaseModel):
    force: bool = False

    model_config = ConfigDict(extra="forbid")


class UserKnowledgeReindexResponse(BaseModel):
    notes_total: int
    notes_reindexed: int
    notes_failed: int
    transcripts_total: int
    transcripts_reindexed: int
    transcripts_failed: int
    outdated_chunks_remaining: int
    message: str


class KnowledgeReindexJobResponse(BaseModel):
    id: int
    status: Literal["pending", "processing", "completed", "failed"]
    force: bool
    target_provider: Literal["default", "custom"]
    target_model: str
    total_items: int
    processed_items: int
    succeeded_items: int
    failed_items: int
    total_chunks: int
    processed_chunks: int
    progress_percent: int
    error_message: str | None = None
    retry_count: int
    created_at: datetime
    processing_started_at: datetime | None = None
    completed_at: datetime | None = None
