"""Pytest configuration and isolated test fixtures for VoiceNote backend."""

import os
from itertools import count
from urllib.parse import urlsplit
from pathlib import Path
from dotenv import load_dotenv
import pytest

EXPECTED_TEST_DB_NAME = "voicenote_test"
APP_TABLES = (
    "rate_limit_buckets",
    "admin_audit_logs",
    "knowledge_reindex_jobs",
    "user_ai_configs",
    "knowledge_chunks",
    "action_items",
    "note_tags",
    "transcript_segment_translations",
    "transcript_segments",
    "transcriptions",
    "notes",
    "tags",
    "recordings",
    "users",
)
# Load the dedicated test environment before validating the database URL.
TEST_ENV_FILE = Path(__file__).resolve().parents[1] / ".env.test"
load_dotenv(TEST_ENV_FILE, override=False)

def _validate_test_database_url(raw_url: str | None) -> str:
    """Validate that TEST_DATABASE_URL is explicitly set and targets voicenote_test."""
    if not raw_url or not raw_url.strip():
        pytest.exit(
            "TEST_DATABASE_URL must be explicitly set and target 'voicenote_test'. "
            "Falling back to development DATABASE_URL is disabled.",
            returncode=2,
        )

    cleaned = raw_url.strip()
    try:
        parsed = urlsplit(cleaned)
    except ValueError:
        pytest.exit(
            "TEST_DATABASE_URL could not be parsed. "
            "Expected a PostgreSQL URL targeting 'voicenote_test'.",
            returncode=2,
        )

    if not parsed.scheme.startswith("postgresql") or not parsed.hostname:
        pytest.exit(
            "Invalid TEST_DATABASE_URL: must be a PostgreSQL URL with a valid host "
            "targeting 'voicenote_test'.",
            returncode=2,
        )

    db_name = parsed.path.lstrip("/")
    if db_name == "voicenote":
        pytest.exit(
            "Refusing to run tests against development database 'voicenote'. "
            "Set TEST_DATABASE_URL to target 'voicenote_test'.",
            returncode=2,
        )

    if db_name != EXPECTED_TEST_DB_NAME:
        safe_name = db_name or "<empty>"
        pytest.exit(
            f"Refusing to run tests against database '{safe_name}'. "
            f"TEST_DATABASE_URL must target exactly '{EXPECTED_TEST_DB_NAME}'.",
            returncode=2,
        )

    return cleaned


def pytest_configure(config: pytest.Config) -> None:
    """Fail fast before test collection if TEST_DATABASE_URL is missing or unsafe."""
    _validate_test_database_url(os.environ.get("TEST_DATABASE_URL"))


# Validate and bind test environment BEFORE importing any application modules.
_VALIDATED_TEST_DB_URL = _validate_test_database_url(
    os.environ.get("TEST_DATABASE_URL")
)
os.environ["DATABASE_URL"] = _VALIDATED_TEST_DB_URL
os.environ.setdefault(
    "SECRET_KEY",
    "test-only-jwt-secret-key-not-for-production-use-32bytes",
)
# Prevent real Azure credentials in backend/.env from entering test settings by default.
os.environ["AZURE_SPEECH_KEY"] = ""
os.environ["AZURE_SPEECH_REGION"] = ""
os.environ["AZURE_TRANSLATOR_KEY"] = ""
os.environ["AZURE_TRANSLATOR_REGION"] = ""
os.environ["AZURE_OPENAI_API_KEY"] = ""
os.environ["AZURE_OPENAI_ENDPOINT"] = ""
os.environ.setdefault(
    "AI_CREDENTIALS_ENCRYPTION_KEY",
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
)

import azure.cognitiveservices.speech as speechsdk  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import inspect, text  # noqa: E402

from app.core.config import settings  # noqa: E402
from app.core.constants import ROLE_ADMIN  # noqa: E402
from app.db import SessionLocal, engine, get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models.user import User  # noqa: E402
from app.services import azure_translation_service  # noqa: E402
from app.worker import transcription_worker  # noqa: E402


def _assert_engine_on_test_db(db_engine) -> None:
    """Verify the SQLAlchemy engine and active PostgreSQL connection target voicenote_test."""
    if db_engine.url.database != EXPECTED_TEST_DB_NAME:
        raise RuntimeError(
            f"Engine database mismatch: expected '{EXPECTED_TEST_DB_NAME}', "
            f"got '{db_engine.url.database}'."
        )

    with db_engine.connect() as conn:
        current_db = conn.execute(text("SELECT current_database()")).scalar_one()

    if current_db != EXPECTED_TEST_DB_NAME:
        raise RuntimeError(
            f"Active PostgreSQL database mismatch: expected '{EXPECTED_TEST_DB_NAME}', "
            f"got '{current_db}'."
        )


def _truncate_existing_test_tables(db_engine) -> None:
    """Truncate existing application tables strictly inside voicenote_test."""
    _assert_engine_on_test_db(db_engine)
    with db_engine.begin() as conn:
        inspector = inspect(conn)
        existing = [table for table in APP_TABLES if inspector.has_table(table)]
        if existing:
            table_list = ", ".join(existing)
            conn.execute(text(f"TRUNCATE TABLE {table_list} RESTART IDENTITY CASCADE"))


@pytest.fixture(autouse=True)
def temp_audio_storage(tmp_path, monkeypatch):
    """Isolate file storage per test inside pytest's temporary directory."""
    audio_dir = tmp_path / "storage" / "audio"
    audio_dir.mkdir(parents=True, exist_ok=True)
    monkeypatch.setattr(settings, "AUDIO_STORAGE_DIR", audio_dir)
    return audio_dir


@pytest.fixture(autouse=True)
def block_external_azure_calls(monkeypatch):
    """Prevent accidental paid Azure Speech, TTS, or Translator calls during tests."""

    def _blocked_speech(*args, **kwargs):
        raise RuntimeError(
            "Real Azure Speech SDK calls are disabled in pytest. "
            "Mock the service or speechsdk in tests that exercise speech/TTS."
        )

    def _blocked_translator(*args, **kwargs):
        raise RuntimeError(
            "Real Azure Translator network calls are disabled in pytest. "
            "Mock translate_text or urlopen in tests that exercise translation."
        )

    monkeypatch.setattr(speechsdk, "SpeechConfig", _blocked_speech)
    monkeypatch.setattr(speechsdk, "SpeechRecognizer", _blocked_speech)
    monkeypatch.setattr(speechsdk, "SpeechSynthesizer", _blocked_speech)
    monkeypatch.setattr(
        speechsdk.transcription,
        "ConversationTranscriber",
        _blocked_speech,
    )
    monkeypatch.setattr(azure_translation_service, "urlopen", _blocked_translator)


@pytest.fixture(scope="session")
def db_engine():
    """Provide the verified voicenote_test SQLAlchemy engine without mutating schema."""
    _assert_engine_on_test_db(engine)
    yield engine
    engine.dispose()


@pytest.fixture(scope="session")
def db_session_factory(db_engine):
    """Provide the session factory bound to the verified test database."""
    return SessionLocal


@pytest.fixture
def _clean_test_db(db_engine):
    """Ensure voicenote_test tables are truncated once per test teardown."""
    yield
    _truncate_existing_test_tables(db_engine)


@pytest.fixture
def worker_session_factory(db_session_factory, monkeypatch):
    """Bind background worker SessionLocal to the isolated test session factory."""
    monkeypatch.setattr(transcription_worker, "SessionLocal", db_session_factory)
    return db_session_factory


@pytest.fixture
def db_session(_clean_test_db, worker_session_factory):
    """Yield an isolated SQLAlchemy session; _clean_test_db truncates once on teardown."""
    session = worker_session_factory()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture
def client(_clean_test_db, db_session_factory):
    """Provide a FastAPI TestClient with get_db overridden and once-per-test DB cleanup."""

    def _override_get_db():
        db = db_session_factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_get_db
    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.fixture
def create_authenticated_user(client):
    """Factory fixture registering and logging in an isolated user via API."""
    seq = count(1)

    def _create_user(
        *,
        name: str = "Test User",
        email: str | None = None,
        password: str = "StrongPass123!",
    ) -> tuple[dict, dict[str, str]]:
        idx = next(seq)
        target_email = email or f"test.user.{idx}@example.com"

        reg_resp = client.post(
            "/auth/register",
            json={"name": name, "email": target_email, "password": password},
        )
        assert reg_resp.status_code == 201, (
            f"Expected HTTP 201 from /auth/register, got {reg_resp.status_code}"
        )
        user_data = reg_resp.json()

        login_resp = client.post(
            "/auth/login",
            data={"username": user_data["email"], "password": password},
        )
        assert login_resp.status_code == 200, (
            f"Expected HTTP 200 from /auth/login, got {login_resp.status_code}"
        )
        token = login_resp.json()["access_token"]
        return user_data, {"Authorization": f"Bearer {token}"}

    return _create_user


@pytest.fixture
def authenticated_user(create_authenticated_user):
    """Provide a primary authenticated user and Authorization headers."""
    return create_authenticated_user(name="Primary User", email="primary.user@example.com")


@pytest.fixture
def second_authenticated_user(create_authenticated_user):
    """Provide a second independent authenticated user for isolation checks."""
    return create_authenticated_user(name="Secondary User", email="secondary.user@example.com")


@pytest.fixture
def ai_unlocked_user(authenticated_user, db_session, monkeypatch):
    """Provide an authenticated user who selected Tavya Default AI with configured server defaults."""
    from app.core.config import settings
    from app.models.user_ai_config import UserAIConfig

    user, headers = authenticated_user
    monkeypatch.setattr(settings, "AZURE_OPENAI_API_KEY", "test-tavya-default-key")
    monkeypatch.setattr(
        settings,
        "AZURE_OPENAI_ENDPOINT",
        "https://test-tavya-default.openai.azure.com",
    )
    monkeypatch.setattr(settings, "AZURE_OPENAI_CHAT_DEPLOYMENT", "gpt-4.1-mini")
    monkeypatch.setattr(
        settings,
        "AZURE_OPENAI_EMBEDDING_DEPLOYMENT",
        "text-embedding-3-large",
    )
    db_session.add(
        UserAIConfig(
            user_id=user["id"],
            selected_provider="default",
            use_custom_openai=False,
        )
    )
    db_session.commit()
    return user, headers


@pytest.fixture
def create_admin_user(create_authenticated_user, db_session_factory):
    """Factory fixture registering a user, promoting them to ADMIN in DB, and returning headers."""
    seq = count(1)

    def _create_admin(
        *,
        name: str = "Admin User",
        email: str | None = None,
        password: str = "StrongAdminPass123!",
    ) -> tuple[dict, dict[str, str]]:
        idx = next(seq)
        target_email = email or f"admin.user.{idx}@example.com"
        user_data, headers = create_authenticated_user(
            name=name,
            email=target_email,
            password=password,
        )

        db = db_session_factory()
        try:
            db_user = db.query(User).filter(User.id == user_data["id"]).first()
            assert db_user is not None
            db_user.role = ROLE_ADMIN
            db_user.is_active = True
            db.commit()
        finally:
            db.close()

        user_data = {**user_data, "role": ROLE_ADMIN, "is_active": True}
        return user_data, headers

    return _create_admin


@pytest.fixture
def admin_user(create_admin_user):
    """Provide a primary active ADMIN user and Authorization headers."""
    return create_admin_user(name="Primary Admin", email="primary.admin@example.com")
