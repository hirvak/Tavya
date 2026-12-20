# Tavya

**Text. Audio. Voice. You. Ask.**

An AI-powered audio, multilingual transcription, and personal knowledge workspace combining browser and uploaded audio capture, asynchronous speech-to-text, neural text-to-speech, segment-aligned translation, structured note-taking, `pgvector` semantic search, citation-grounded RAG Q&A, persistent action items, role-based administration, Bring Your Own Key (BYOK) Azure OpenAI support, background knowledge re-indexing, and explicit AI provider access gating.

![Python](https://img.shields.io/badge/Python-3.13-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.165.1-009688?logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16%20%2B%20pgvector-336791?logo=postgresql&logoColor=white)
![Azure AI](https://img.shields.io/badge/Azure%20AI-Speech%20%7C%20Translator%20%7C%20OpenAI-0078D4?logo=microsoftazure&logoColor=white)

> **Detailed Technical Reference:** See [VOICENOTE_COMPLETE_TECHNICAL_DOCUMENTATION_PHASE_0_TO_10.md](VOICENOTE_COMPLETE_TECHNICAL_DOCUMENTATION_PHASE_0_TO_10.md) for the complete phase-by-phase engineering reference, ER diagrams, full API tables, Alembic migration history, and security audit notes. *(Repository directories, Docker containers, PostgreSQL databases, `.env` keys, and browser storage keys retain their `voicenote` / `VoiceNote` identifiers for backwards compatibility.)*

---

## Table of Contents

- [1. Project Overview](#1-project-overview)
- [2. Problem Statement & Solution](#2-problem-statement--solution)
- [3. Key Features](#3-key-features)
- [4. Technology Stack](#4-technology-stack)
- [5. System Architecture Overview](#5-system-architecture-overview)
- [6. AI Capabilities](#6-ai-capabilities)
- [7. Bring Your Own Key (BYOK)](#7-bring-your-own-key-byok)
- [8. Provider Selection & AI Access Gating](#8-provider-selection--ai-access-gating)
- [9. Background Knowledge Re-Indexing](#9-background-knowledge-re-indexing)
- [10. Installation & Local Setup](#10-installation--local-setup)
- [11. Environment Configuration](#11-environment-configuration)
- [12. Database Setup & Migrations](#12-database-setup--migrations)
- [13. Running Frontend, Backend & Workers](#13-running-frontend-backend--workers)
- [14. Admin Bootstrap CLI & Testing](#14-admin-bootstrap-cli--testing)
- [15. Project Structure](#15-project-structure)
- [16. Security Considerations](#16-security-considerations)
- [17. Current Implementation Status](#17-current-implementation-status)
- [18. Future Enhancements](#18-future-enhancements)

*(No UI screenshots are checked into this repository yet.)*

---

## 1. Project Overview

**Tavya** brings spoken audio, multilingual transcription, personal notes, and grounded AI knowledge retrieval together into a single full-stack SaaS-style workspace built with **React 19 + Vite 6 + Tailwind CSS 4**, **FastAPI**, **PostgreSQL 16 (`pgvector`)**, and **Azure AI services**.

It supports two themes — **Deep Teal Studio** (default) and **Paper** — across light and dark modes, strict per-user data isolation, `USER` / `ADMIN` Role-Based Access Control (RBAC), immutable admin audit logs, and per-user Bring Your Own Key (BYOK) Azure OpenAI management with enforced AI provider access gating.

---

## 2. Problem Statement & Solution

Spoken meetings, lectures, interviews, and voice notes are difficult to skim, search, cite, and convert into follow-up tasks when raw audio lives separately from written notes.

Tavya solves this by:
1. Capturing or importing audio and processing it asynchronously into timestamped, speaker-labeled, translatable transcripts.
2. Indexing notes and completed transcripts into 3,072-dimensional vector chunks (`pgvector`) scoped strictly to the owning user.
3. Pairing ordinary note/recording workflows with citation-grounded RAG Q&A, semantic search, structured AI generation, and persistent action items — while allowing users to either opt into Tavya's server-managed Azure OpenAI configuration or bring and verify their own encrypted Azure OpenAI resource.

---

## 3. Key Features

### Audio Capture, Library & Playback
- **In-Browser Audio Recorder (`/record`):** `MediaRecorder` capture (`audio/webm` / `audio/mp4`) with live Web Audio waveform visualization, pause/resume/stop controls, microphone selection, local preview, downloads (`tavya-<timestamp>.<ext>`), and direct upload/transcribe workflows.
- **Audio Library (`/library`):** Drag-and-drop multi-file upload tray with per-file progress and request cancellation, source/status filters (`All`, `Recorded`, `Uploaded`, `Generated`, `Ready`), inline authenticated Blob audio playback with seek scrubbing, status badges (`transcription_status`, `transcription_language`, diarization state), and visibility-aware polling.
- **Synchronized Transcript Player (`/recordings/:id`):** Clickable segment timestamps, active segment highlighting with optional follow-audio scrolling, keyboard shortcuts (`Space`, `J`/`K` ±5 s seek), playback speed (`1x`–`2x`), mobile sticky mini-player, inline segment editing, and `.txt` / `.srt` / `.vtt` subtitle exports.

### Multilingual Speech-to-Text & Neural Text-to-Speech
- **Languages Supported:** English (`en-IN`), Hindi (`hi-IN`), Gujarati (`gu-IN`), bilingual code-mixed pairs (`hi-en` Hindi-English, `gu-en` Gujarati-English), and **Auto-detect**.
- **Constrained Continuous Language Identification:** Automatic detection (`language=None`) uses Azure Speech's Universal v2 WebSocket endpoint (`/speech/universal/v2`) with `LanguageIdMode = "Continuous"` constrained to `["en-IN", "hi-IN", "gu-IN"]`, preserving genuine code-mixed speech while preventing unrelated script hallucinations.
- **Long-Audio Chunking & Recovery:** Splits normalized 16 kHz mono PCM WAVs into 300-second chunks (`ffmpeg`), checkpoints segments incrementally, maintains lease liveness via a 30-second `_Heartbeat` thread, enforces lease fencing (`processing_started_at`), and supports stale-job recovery (`WORKER_STALE_JOB_SECONDS = 900`) plus up to 3 manual retries.
- **Opt-In Speaker Diarization:** Uses Azure `ConversationTranscriber` when enabled, storing chunk-safe speaker labels (`Guest-1`, `Chunk-2:Guest-1`, etc.).
- **Segment-Aligned Translation:** Translates and caches transcript segments across `en`, `hi`, and `gu` (`POST /recordings/{id}/transcription/translate`, `GET /recordings/{id}/transcription/translations`) with Bilingual / Translated / Original display toggles and translated `.txt` / `.srt` / `.vtt` exports.
- **Neural Text-to-Speech (`/text-to-speech`):** 6 Azure Neural voices across `en-IN`, `hi-IN`, and `gu-IN` (`Aarav`, `Ananya`, `Dhwani`, `Niranjan`) with optional source auto-translation, saved to Audio Library (`source="tts"`) and forwarded with `suggestedLanguage`.

### Notes, Favourites & Productivity
- **My Notes & Favourites (`/notes`, `?favourite=true`):** Full CRUD notes with normalized (`NFC + casefold`) user tags, favourite filtering, optional recording provenance links, inline markdown-safe editing, and **Convert to Speech** handoff.
- **Global Command Palette (`Ctrl+K` / `Cmd+K`) & Shortcuts Modal:** Quick navigation, recording/note creation, theme switching, and recent notes/recordings lookup.

### Admin Console & Role-Based Access Control (RBAC)
- **Strict Role Enforcement:** Enforces `USER` and `ADMIN` roles (`users.role`, `users.is_active`), database-backed `get_current_user` checks (`403 Forbidden` on deactivated accounts), and `require_admin` lock-safe guards preventing self-demotion or demoting/deactivating the last active Admin.
- **Private Data Isolation:** Admin endpoints (`/admin/*`) never expose another user's private notes, recordings, transcripts, BYOK credentials, or AI content.
- **Admin Pages:** Aggregate dashboard (`/admin`), user directory & role/status management (`/admin/users`), immutable allowlist-sanitized audit logs (`/admin/audit-logs`), and profile/theme preferences (`/admin/profile`).

---

## 4. Technology Stack

| Layer | Technologies & Libraries | Role in Tavya |
| --- | --- | --- |
| **Frontend** | React `19.0.0`, Vite `6.2.0`, Tailwind CSS `4.0.9`, React Router `7.1.5`, Axios `1.7.9`, Lucide React `0.475.0` | Deep Teal Studio & Paper UI (light/dark modes), RBAC routing, Settings BYOK UI, AI Workspace gating, MediaRecorder & Transcript workspace |
| **Backend** | Python `3.13`, FastAPI `0.165.1`, Uvicorn `0.55.0`, SQLAlchemy `2.1.9`, Pydantic `2.14.4` (`pydantic-settings==2.16.4`), Alembic `1.20.1` | 13 domain routers + `/health`, ORM models (13 tables), schema validation, BYOK encryption & gating, migrations |
| **Database & Vector Search** | PostgreSQL `16` (`pgvector/pgvector:pg16`), `psycopg==3.3.9`, `pgvector` (`Vector(3072)`) | Relational data, `JSONB` structured AI notes & audit details, 3,072-dim vector embeddings, background job queues |
| **Azure OpenAI** | `openai==2.54.0` (`gpt-4.1-mini`, `text-embedding-3-large`) | AI Workspace tools, Summaries, AI Notes, Action-Item extraction, RAG Q&A, semantic search & embedding indexing *(governed by per-user provider selection & BYOK)* |
| **Azure AI Speech** | `azure-cognitiveservices-speech==1.53.1` | Speech-to-Text (`en-IN`, `hi-IN`, `gu-IN`, Universal v2 LID, diarization) and Neural TTS *(server-managed environment configuration)* |
| **Azure AI Translator** | Azure AI Translator REST API v3.0 (`https://api.cognitive.microsofttranslator.com`) | Single-text and cached segment-aligned translations across `en`, `hi`, and `gu` *(server-managed environment configuration)* |
| **Audio & Security** | `ffmpeg` / `ffprobe`, `PyJWT==2.15.1` (HS256), `argon2-cffi==25.1.0`, `cryptography==51.0.1` | Media inspection/transcoding/chunking, Argon2 passwords, HS256 JWT auth, AES-256-GCM BYOK encryption |

> **Azure OpenAI vs. Azure Speech & Translator Scope:** Per-user provider selection and BYOK control **Azure OpenAI operations only** (AI Workspace, Summaries, AI Notes, Action-Item extraction, Ask My Recordings / RAG, semantic search, and embedding indexing). **Azure AI Speech** (STT/TTS) and **Azure AI Translator** remain configured globally via server environment variables and are not controlled by BYOK settings.

---

## 5. System Architecture Overview

Tavya separates HTTP API handling, PostgreSQL relational/vector storage, and asynchronous worker processing cleanly:

```mermaid
flowchart LR
    U["User & Admin Browser (React 19 + Vite 6)"] -->|"JWT Auth, Workspace CRUD, BYOK Settings, AI, Admin RBAC"| API["FastAPI Backend (:8000)"]
    API -->|"SQLAlchemy CRUD + JSONB + Vector(3072) + Jobs + Audit Logs"| DB[("PostgreSQL 16 + pgvector (:5433)")]
    API -->|"Save / Stream Audio"| FS["Local Audio Storage (backend/storage/audio)"]
    API -->|"Provider-Gated Chat, Structured JSON, RAG & Embeddings"| AOAI["Azure OpenAI (Server Default or Verified User BYOK)"]
    API -->|"Text & Segment Translation"| TR["Azure AI Translator v3.0"]
    API -->|"Neural Speech MP3"| TTS["Azure AI Speech TTS"]
    W["Background Worker (transcription_worker.py)"] -->|"Claim Pending Transcriptions & Re-index Jobs (SKIP LOCKED)"| DB
    W -->|"Read Source / Clean Temp Chunks"| FS
    W -->|"16kHz Mono WAV + 300s Chunks"| FF["FFmpeg / FFprobe"]
    FF -->|"PCM WAV Chunks"| STT["Azure AI Speech STT (Single-Locale / Universal v2 Continuous LID / Diarization)"]
    STT -->|"Timestamped Segments, Languages, Speakers"| W
    W -->|"Provider-Gated Transcript Auto-Indexing & Batched Re-Indexing"| AOAI
```

Key runtime flows:
- **Per-request credential isolation:** Authenticated AI endpoints resolve the caller's unlocked configuration via `resolve_custom_openai_config_if_enabled()` / `resolve_user_openai_config()` and bind it to the current execution context via a `ContextVar` (`use_openai_config()`), reset unconditionally in `finally`.
- **Unified worker loop:** `python -m app.worker.transcription_worker` runs `run_worker()`, recovering stale transcription jobs, stale knowledge re-index jobs, and eligible failed transcript indexing runs; claiming pending transcription jobs first; and yielding active re-index jobs cleanly whenever a new transcription is queued.

---

## 6. AI Capabilities

When a user's AI provider is unlocked (`/ai-workspace` and recording detail inspector):
- **Semantic Search (`GET /search/semantic`):** Cosine-similarity search over `pgvector` `Vector(3072)` chunks (`1,000`-character chunks with `150`-character overlap) spanning notes and transcript segments, surfacing `needs_reindex` compatibility telemetry and clickable timestamp deep-links (`/recordings/:id?t=...`).
- **Ask My Recordings / RAG (`POST /ask`):** Single-turn Retrieval-Augmented Generation grounded strictly in the user's retrieved chunks, returning `[Source N]` and `[Source N | MM:SS - MM:SS]` citations that jump directly to referenced notes or playback timestamps.
- **AI Workspace Tools (`POST /ai-workspace/generate`):** Strict JSON-schema powered generation for **Notes** (`detailed`, `meeting`, `study`), **Summary**, **Rewrite** (`professional`, `friendly`, `formal`, `concise`), **Translation**, interactive **Questions** (`mcq`, `short_answer`, `true_false`, `mixed`), and **Flashcards** — savable via `content_type` + `JSONB structured_content`.
- **Recording Detail AI Modals (`POST /recordings/{id}/transcription/summary`, `/ai-notes`):** Generate structured summaries or study/meeting notes directly from completed transcripts.
- **Action-Item Extraction & Tracking (`POST /action-items/extract*`, `/save`, `GET/PATCH/DELETE /action-items`):** Extracts tasks (`task`, `assignee`, `deadline`, `priority`, `source_quote`, `start_sec`/`end_sec`) from pasted text, notes, or transcripts and tracks completion (`pending` / `completed`).

---

## 7. Bring Your Own Key (BYOK)

In **Settings → AI & API Key (`/settings#settings-ai`)**, each user can switch between **Use Tavya Default AI** and **Use My Own Azure OpenAI Key**.

- **Required User Inputs (BYOK):** Azure OpenAI endpoint (`https://...`), Azure OpenAI API key, chat deployment name (suggested default: `gpt-4.1-mini`), and embedding deployment name (suggested default: `text-embedding-3-large`).
- **Encryption at Rest:** API keys are encrypted server-side using **AES-256-GCM** (`cryptography.hazmat.primitives.ciphers.aead.AESGCM`) with a random 12-byte nonce, the `v1:` token prefix, and AEAD associated data bound to the owning user (`tavya:user_ai_config:v1:{user_id}`). `AI_CREDENTIALS_ENCRYPTION_KEY` is mandatory — saving or reading BYOK credentials fails closed if the master key is missing or invalid (`EncryptionConfigError`).
- **Browser & Response Privacy:** Plaintext API keys are never returned to the frontend after saving (only a masked tail such as `••••abcd`) and are **never stored in `localStorage`, `sessionStorage`, or frontend environment variables**. `AiCredentialsSection` clears the typed key state immediately after save.
- **SSRF & Endpoint Allowlist Validation (`backend/app/core/ai_endpoint_validation.py`):** Accepts only HTTPS single-label resource URLs under `*.openai.azure.com`, `*.cognitiveservices.azure.com`, `*.services.ai.azure.com`, `*.openai.azure.us`, or `*.cognitiveservices.azure.us` — rejecting IP literals, private/loopback/link-local DNS resolutions, credentials in URLs, custom ports, query strings, fragments, arbitrary paths, and HTTP redirects (`follow_redirects=False`).
- **Connection Testing (`POST /settings/ai/test`):** Validates both capabilities Tavya actually uses:
  1. Azure OpenAI v1 **Responses API + strict JSON-schema structured output** on the chat deployment.
  2. **Embeddings API + 3,072-dimension vector validation** on the embedding deployment.
  - Updates `last_tested_at` and `last_test_status` (`"valid"` / `"invalid"`) **only** when the tested endpoint, API key (`hmac.compare_digest`), and both deployments match the exact currently saved BYOK configuration (`tested_source == "saved"`). Testing unsaved form inputs returns `tested_source == "custom_input"` without unlocking saved BYOK.
- **Automatic Re-Verification & Runtime Invalidation:**
  - Any edit to saved BYOK credentials or deployments (`PUT /settings/ai`) resets `last_tested_at = None` and `last_test_status = None`, locking AI access until **Test Connection** succeeds again.
  - Runtime authentication/deployment failures (`HTTP 401`, `403`, or `404` on custom credentials across interactive AI routes, `reindex_worker`, or `_index_completed_transcript` in `transcription_worker`) invoke `handle_runtime_byok_failure()`, marking `last_test_status = "invalid"` and locking BYOK access.
  - Transient network errors, timeouts (`APITimeoutError`), rate limits (`429`), and Azure `5xx` responses do **not** invalidate saved credentials.
- **Strict No-Fallback Guarantee:** When BYOK (`custom`) mode is active, Tavya **never** silently falls back to server default Azure OpenAI credentials on missing, unverified, revoked, unreachable, or failing BYOK credentials. Deleting saved BYOK credentials (`DELETE /settings/ai`) clears the `user_ai_configs` row cleanly (`mode = "unset"`) while preserving existing notes and `knowledge_chunks`.

---

## 8. Provider Selection & AI Access Gating

Every user has an explicit AI provider selection state (`UserAIConfig.selected_provider` + `last_test_status`), evaluated identically by both `GET /settings/ai` (`ai_access_unlocked`, `ai_lock_reason`) and backend enforcement guards:

| State (`mode`) | Condition | AI Workspace & Endpoint Access |
| --- | --- | --- |
| **`unset`** | New user or deleted config (`selected_provider IS NULL`) | **Locked (`HTTP 403`)** — user must pick Default AI or verify BYOK in Settings. *(Migration `f6b8d30a1c42` backfills pre-existing configured rows so existing users keep their selected mode.)* |
| **`default`** | User chose **Use Tavya Default AI** (`selected_provider = 'default'`) | **Unlocked immediately** if server `AZURE_OPENAI_*` credentials are configured (`default_available == true`); otherwise **Locked (`HTTP 403`)**. |
| **`custom`** | User chose **Use My Own Azure OpenAI Key** (`selected_provider = 'custom'`) | **Unlocked only when** a complete BYOK config exists, `last_test_status == "valid"` for the exact saved credentials/deployments, the endpoint validates, and the key decrypts cleanly. Otherwise **Locked (`HTTP 403`)**. |

- **Backend Enforcement (Not Just UI Hiding):** Every OpenAI-backed endpoint (`POST /ai-workspace/generate`, `POST /ask`, `GET /search/semantic`, `POST /action-items/extract*`, `POST /recordings/{id}/transcription/summary`, `POST /recordings/{id}/transcription/ai-notes`, `POST /recordings/{id}/transcription/reindex`, `POST /settings/ai/reindex`) and background indexing (`_index_completed_transcript`, `reindex_worker`) enforces `resolve_custom_openai_config_if_enabled()` or `resolve_user_openai_config()`. Locked requests return `HTTP 403 Forbidden` with a descriptive reason without calling Azure OpenAI.
- **Session Preservation on `403`:** Frontend Axios interceptors (`frontend/src/api/client.js`) clear auth tokens and sign users out **only** on `HTTP 401` or `HTTP 403` with `detail === "Account is deactivated"`. AI lock `403` responses leave the user signed in and transition locked panels cleanly to `AiLockedState` (linking to `/settings#settings-ai`).
- **Ownership Before Lock Check:** Resource-backed AI routes (`/action-items/extract/note/{note_id}`, `/action-items/extract/recording/{recording_id}`, `/recordings/{id}/transcription/summary`, `/ai-notes`, `/reindex`) still check `user_id == current_user.id` first (`404 Not Found` for foreign resources) before checking AI lock status (`403 Forbidden`).
- **Non-AI Functionality Remains Accessible:** Account auth, My Notes CRUD & tags, Favourites, Audio Recorder, Audio Library upload/playback/rename/delete, Transcription triggering/polling/editing/export, `/search/segments` keyword search, saved action-item tracking (`GET/PATCH/DELETE /action-items`), segment-aligned translation (`/translation/translate`, `.../transcription/translate`), and Neural TTS remain completely usable even while AI Workspace is locked. *(Automatic note/transcript indexing on CRUD commits best-effort and rolls back only the indexing step if AI is locked.)*

---

## 9. Background Knowledge Re-Indexing

Because users can switch between Tavya Default AI and custom Azure OpenAI deployments, `knowledge_chunks` tracks `embedding_provider`, `embedding_model`, and `embedding_profile_hash` (`SHA-256(f"{source}|{normalized_endpoint}|{deployment}")`, excluding the API key so key rotation alone does not force re-indexing).

- **Asynchronous Job Queue (`knowledge_reindex_jobs`):** `POST /settings/ai/reindex` queues a job (`HTTP 202 Accepted`) and enforces a PostgreSQL partial unique index (`ix_knowledge_reindex_jobs_one_active_per_user`) preventing concurrent `pending`/`processing` jobs for the same user.
- **Worker Execution & Priority Yielding:** `reindex_worker.py` claims queued jobs inside `transcription_worker.run_worker()`, maintains a background heartbeat lease (`_ReindexHeartbeat`), checks `_shutdown_requested`, and yields mid-job (`_release_job_lease`) if a higher-priority transcription job arrives, preserving committed item progress.
- **Progress Tracking & Polling:** Settings (`AiCredentialsSection.jsx`) polls `GET /settings/ai/reindex/status` while a job is `pending` or `processing`, displaying live item/chunk progress bars (`processed_items` / `total_items`, `processed_chunks` / `total_chunks`), `completed`, and `failed` states.
- **Batched Embeddings & Retries (`embedding_service.py`):** Groups chunks into bounded batches (`16` inputs max, `24,000` characters max per request), reuses one HTTP client per job, respects HTTP `Retry-After` headers with exponential backoff + jitter (up to `4` attempts on transient `429`/timeout/`5xx` errors), fails fast on fatal HTTP `400`/`401`/`403`/`404`/`422`, and validates exact vector counts and **3,072 dimensions** (`EMBEDDING_DIMENSIONS = 3072`).
- **Provider Consistency & Crash Recovery:** Existing chunks for each note/transcript remain untouched until replacement embeddings succeed and commit. Before each work item, `_verify_active_job_config()` re-validates the user's active `UserAIConfig` — aborting safely if the user changed endpoints, deployments, mode, or credentials mid-job. Stale/interrupted `processing` jobs are automatically recovered back to `pending` (bounded by `MAX_RETRIES = 3`) on worker startup or recovery intervals.

---

## 10. Installation & Local Setup

> **Repository layout:** Application code (`backend/`, `frontend/`), `docker-compose.yml`, and root `.env.example` live inside the `voicenote/` directory.

### Prerequisites
- **Python:** `3.13+`
- **Node.js & npm:** Node.js `24+` (verified with Node `24.18.0` / `npm 11.16.0`)
- **Docker Desktop:** Docker Compose v2 (`docker compose`)
- **FFmpeg & FFprobe:** Installed on `PATH` or configured via `FFMPEG_BINARY` / `FFPROBE_BINARY`
- **Azure Resources:** Azure AI Speech (STT & Neural TTS), Azure AI Translator v3.0, and Azure OpenAI (`gpt-4.1-mini` chat & `text-embedding-3-large` 3,072-dim embeddings) — optional on server if users exclusively use BYOK

### 1. Clone and enter the project directory
```powershell
git clone https://github.com/hirvak/Tavya.git
cd Tavya\voicenote
```
*(Legacy remote alias: `https://github.com/hirvak/VoiceNote.git`.)*

### 2. Start PostgreSQL (`pgvector`) via Docker Compose
On a fresh setup, create the external Docker volume once, copy `.env.example` to `.env`, set `POSTGRES_PASSWORD`, and start PostgreSQL:

```powershell
docker volume create voicenote_pgdata
Copy-Item .env.example .env
# Edit .env to set POSTGRES_PASSWORD
docker compose up -d
```

This starts `voicenote_db` (`pgvector/pgvector:pg16`) on host port `5433`.

### 3. Install backend dependencies & prepare environment
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
pip install -r requirements-dev.txt
```

> **Packaging Note (`pgvector`):** The `pgvector` Python package is required by `KnowledgeChunk` and Alembic migration `0b2ed959b641`, and is not currently pinned inside `backend/requirements.txt`. On a fresh environment, install it before running Alembic:
> ```powershell
> pip install pgvector
> ```

---

## 11. Environment Configuration

> Never commit real `.env` files, passwords, API keys, encryption keys, or JWT secrets. `.gitignore` excludes `.env` and `.env.*` while preserving `.env.example` templates.

### Generating `AI_CREDENTIALS_ENCRYPTION_KEY` (and `SECRET_KEY`)
Generate a dedicated 256-bit (32-byte) key for `AI_CREDENTIALS_ENCRYPTION_KEY` — **never reuse `SECRET_KEY`**:

```powershell
# Option A: 64-character hex string (32 bytes)
python -c "import secrets; print(secrets.token_hex(32))"

# Option B: URL-safe base64 string (44 characters, 32 bytes)
python -c "import os, base64; print(base64.urlsafe_b64encode(os.urandom(32)).decode())"
```

Store the generated value only in `voicenote/backend/.env` (never in frontend files or Git).

### Root Docker Compose (`voicenote/.env` from `voicenote/.env.example`)
| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `POSTGRES_USER` | No | `voicenote` | PostgreSQL database username |
| `POSTGRES_PASSWORD` | Yes | — | PostgreSQL password |
| `POSTGRES_DB` | No | `voicenote` | PostgreSQL database name |

### Backend (`voicenote/backend/.env` from `backend/.env.example` & `app/core/config.py`)
| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `DATABASE_URL` | Yes | — | PostgreSQL SQLAlchemy connection URL (`postgresql+psycopg://voicenote:<password>@localhost:5433/voicenote`) |
| `SECRET_KEY` | Yes | — | Cryptographic signing secret for HS256 JWT tokens |
| `ALGORITHM` | No | `HS256` | JWT signing algorithm |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | No | `30` | JWT expiration window in minutes |
| `AI_CREDENTIALS_ENCRYPTION_KEY` | Yes (for BYOK) | `None` | 32-byte hex or URL-safe base64 master key used by AES-256-GCM to encrypt/decrypt user BYOK keys (`save`, `test`, `resolve` fail closed without it) |
| `AZURE_OPENAI_API_KEY` | Optional* | `None` | Server default Azure OpenAI API key (*required for **Use Tavya Default AI** mode) |
| `AZURE_OPENAI_ENDPOINT` | Optional* | `None` | Server default Azure OpenAI base endpoint (*required for **Use Tavya Default AI** mode) |
| `AZURE_OPENAI_CHAT_DEPLOYMENT` | No | `gpt-4.1-mini` | Server default chat deployment name |
| `AZURE_OPENAI_EMBEDDING_DEPLOYMENT` | No | `text-embedding-3-large` | Server default embedding deployment name (3,072 dims) |
| `AZURE_OPENAI_TIMEOUT_SECONDS` | No | `60` | Azure OpenAI HTTP request timeout in seconds |
| `AZURE_SPEECH_KEY` | Yes (STT/TTS) | `None` | Azure AI Speech subscription key (server-managed, independent of BYOK) |
| `AZURE_SPEECH_REGION` | Yes (STT/TTS) | `None` | Azure AI Speech region |
| `AZURE_TRANSLATOR_KEY` | Yes (Translation) | `None` | Azure AI Translator subscription key (server-managed, independent of BYOK) |
| `AZURE_TRANSLATOR_ENDPOINT` | No | `https://api.cognitive.microsofttranslator.com` | Azure AI Translator endpoint |
| `AZURE_TRANSLATOR_REGION` | No | `None` | Optional region header for regional Azure Translator resources |
| `AUDIO_STORAGE_DIR` | No | `<backend>/storage/audio` | Local directory for audio uploads, TTS MP3s, and `_processing/` WAVs |
| `MAX_AUDIO_SIZE_MB` | No | `50` | Maximum audio upload size in MB |
| `MAX_AUDIO_DURATION_SECONDS` | No | `7200` | Maximum allowed audio duration in seconds (2 hours) |
| `FFMPEG_BINARY` | No | `ffmpeg` | Path or executable for FFmpeg |
| `FFPROBE_BINARY` | No | `ffprobe` | Path or executable for FFprobe |
| `WORKER_POLL_INTERVAL_SECONDS` | No | `3` | Polling interval in seconds when idle |
| `WORKER_STALE_JOB_SECONDS` | No | `900` | Lease timeout in seconds before stale job recovery reclaims a job |
| `WORKER_RECOVERY_INTERVAL_SECONDS` | No | `60` | Periodic stale-job recovery & retry interval in seconds |
| `TRANSCRIPTION_CHUNK_DURATION_SECONDS` | No | `300` | Audio chunk length (seconds) for long-audio splitting (`60–600`) |

### Frontend (`voicenote/frontend/.env` from `frontend/.env.example`)
| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `VITE_API_BASE_URL` | No | `http://localhost:8000` | Base URL for Axios API requests (`apiClient`) |

---

## 12. Database Setup & Migrations

Tavya uses **13 PostgreSQL tables** across **17 Alembic revisions** (`13d0192e2e1e` through `f6b8d30a1c42`). Ensure `CREATE EXTENSION IF NOT EXISTS vector;` exists in the target PostgreSQL database before running migration `0b2ed959b641`.

### Recent BYOK, Re-Indexing & Access-Gating Migrations
- **`d4f1a8c2b903` (`add_user_ai_configs_and_byok_tracking`):** Creates `user_ai_configs` (`use_custom_openai`, `azure_openai_endpoint`, `encrypted_api_key`, `api_key_last4`, `chat_deployment`, `embedding_deployment`, `last_tested_at`, `last_test_status`), adds `embedding_provider`, `embedding_model`, and `embedding_profile_hash` to `knowledge_chunks`, and adds `indexing_status`, `indexing_error`, `indexing_attempts`, and `indexed_at` to `transcriptions`.
- **`e5a7c91f3b24` (`add_knowledge_reindex_jobs_table`):** Creates `knowledge_reindex_jobs` with `status` check constraints, lease/heartbeat columns (`processing_started_at`, `heartbeat_at`), item/chunk progress counters, and unique partial index `ix_knowledge_reindex_jobs_one_active_per_user`.
- **`f6b8d30a1c42` (`add_ai_provider_selection_state` — head):** Adds nullable `user_ai_configs.selected_provider` (`ck_user_ai_configs_selected_provider`: `IS NULL OR IN ('default', 'custom')`) and safely backfills existing rows (`CASE WHEN use_custom_openai THEN 'custom' ELSE 'default' END`) without deleting credentials or knowledge chunks.

### Applying Migrations
From `voicenote/backend` (with `.venv` activated and `DATABASE_URL` set in `.env`):

```powershell
# Inspect current revision and pending head
python -m alembic current
python -m alembic heads

# Apply all migrations up to head (f6b8d30a1c42)
python -m alembic upgrade head
```

---

## 13. Running Frontend, Backend & Workers

Run each service in its own terminal once PostgreSQL (`docker compose up -d`) and migrations (`alembic upgrade head`) are ready:

- **Terminal 1 — FastAPI Backend (`voicenote\backend`, `.venv` activated):**
  ```powershell
  uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
  ```
- **Terminal 2 — Background Worker (`voicenote\backend`, `.venv` activated):**
  ```powershell
  .\.venv\Scripts\Activate.ps1
  python -m app.worker.transcription_worker
  ```
  *Note: This single worker process runs both asynchronous audio transcriptions and background `knowledge_reindex_jobs`.*
- **Terminal 3 — React Frontend (`voicenote\frontend`):**
  ```powershell
  Copy-Item .env.example .env
  npm install
  npm run dev
  ```

Local URLs:
- **Frontend UI:** `http://localhost:5173`
- **Backend API:** `http://localhost:8000`
- **Swagger / OpenAPI Docs:** `http://localhost:8000/docs`
- **Health Check:** `http://localhost:8000/health`

---

## 14. Admin Bootstrap CLI & Testing

### Bootstrap an Initial Admin Account
From `voicenote/backend` (with `.venv` activated):
```powershell
python -m scripts.create_admin --email admin@example.com --name "Admin User"
# Or promote an existing USER account:
python -m scripts.create_admin --email existing@example.com --promote
```
Supports `--password-env`, `--reactivate`, and `--reset-password`. Never accepts plaintext passwords on command-line flags.

### Run Automated Backend Tests (`pytest`)
`backend/tests/conftest.py` strictly enforces `TEST_DATABASE_URL` pointing to `voicenote_test` (exiting if missing or pointing to `voicenote`). First ensure `voicenote_test` is migrated (`$env:DATABASE_URL = $env:TEST_DATABASE_URL; python -m alembic upgrade head`):

```powershell
$env:TEST_DATABASE_URL = "postgresql+psycopg://voicenote:<your-db-password>@localhost:5433/voicenote_test"
.\.venv\Scripts\python.exe -m pytest tests/ -q
```

**Latest verified result across 30 test modules:** **457 passed, 1 skipped** (`125.17s`). *(The single skipped test is `test_w22_process_transcription_rejects_symlink_escape` on Windows when symlink creation lacks OS privilege `WinError 1314`.)*

### Run Frontend Verification (`voicenote\frontend`)
```powershell
npm run lint:type
npm run build
```

**Latest verified result:** `npm run lint:type` passed with **0** typography rule violations; `npm run build` (`vite v6.4.6`) passed cleanly (`1777` modules transformed, `5.77s`).

---

## 15. Project Structure

```text
voicenote/
├── .env.example                     # Docker Compose PostgreSQL environment template
├── .gitattributes
├── .gitignore
├── README.md
├── VOICENOTE_COMPLETE_TECHNICAL_DOCUMENTATION_PHASE_0_TO_10.md
├── docker-compose.yml               # pgvector/pgvector:pg16 container (port 5433:5432, external volume voicenote_pgdata)
├── backend/
│   ├── .env.example
│   ├── alembic.ini
│   ├── pytest.ini
│   ├── requirements.txt
│   ├── requirements-dev.txt
│   ├── alembic/
│   │   ├── env.py                   # Imports all 12 ORM model classes across 13 tables
│   │   └── versions/                # 17 Alembic migrations (13d0192e2e1e through f6b8d30a1c42)
│   ├── scripts/
│   │   └── create_admin.py          # Secure CLI utility for bootstrapping/promoting ADMIN accounts
│   ├── app/
│   │   ├── db.py
│   │   ├── dependencies.py          # JWT + is_active check + require_admin guard
│   │   ├── main.py                  # FastAPI app, CORS, 13 routers + /health
│   │   ├── core/                    # config, constants, security, encryption (AES-256-GCM), ai_endpoint_validation (SSRF), transcription_languages
│   │   ├── models/                  # user, user_ai_config, admin_audit_log, recording, transcription, transcript_segment, transcript_segment_translation, note, tag, knowledge_chunk, knowledge_reindex_job, action_item
│   │   ├── routers/                 # admin, ai_config, auth, notes, tags, recordings, transcriptions, tts, translation, search, ai_workspace, rag, action_items
│   │   ├── schemas/                 # Pydantic request/response schemas for all routers
│   │   ├── services/                # ai_config_service, azure_openai_service, embedding_service, knowledge_service, rag_service, ai_*, action_item_service, audio_*, storage_service, azure_speech/tts/translation, segment_translation, subtitle_service, audit_service
│   │   └── worker/
│   │       ├── transcription_worker.py  # Main worker loop (transcriptions + priority yield for re-indexing)
│   │       └── reindex_worker.py        # Background knowledge re-index claiming, heartbeat & execution
│   └── tests/                       # 30 pytest integration & unit test modules + conftest.py
└── frontend/
    ├── .env.example
    ├── index.html                   # Synchronous palette/theme/motion loader, Tavya title & /favicon.svg
    ├── package.json                 # dev, build, preview, lint:type
    ├── vite.config.js
    ├── public/
    │   └── favicon.svg              # Standalone Tavya T + waveform icon
    ├── scripts/
    │   └── lint-type.js             # Typography consistency guard
    └── src/
        ├── App.jsx
        ├── main.jsx
        ├── api/                     # client (401 & deactivated-account 403 logout only), auth, admin, aiConfig, aiWorkspace, notes, tags, recordings, transcriptions, tts, search, actionItems
        ├── components/
        │   ├── admin/               # AdminShell, AdminSidebar, AdminMobileNav, UserManagementTable, AuditLogTable
        │   ├── ai/                  # AiLockedState, SemanticSearchPanel, AskRecordingsPanel, ActionItemMeta, ExtractedActionItemsList, SavedActionItemsSection, AiWorkspaceResult, AiStructuredNoteView, AiSummaryDisplay, AiQuestionsInteractive, AiFlashcardsInteractive, FormattedAiText
        │   ├── charts/              # BarChart, DonutChart, LineChart, Sparkline
        │   ├── dashboard/           # DashboardHeader, StatsCard, QuickActions, RecentNotes, RecentRecordings, FavouriteNotes, ActionItemsWidget, DashboardEmptyState
        │   ├── layout/              # AppShell, AuthSplitLayout, BrandMark, TavyaSplash, CommandPalette, ShortcutsModal, MobileBottomNav, MobileDrawer, Sidebar, Topbar
        │   ├── library/             # RecordingCard, UploadTray
        │   ├── notes/               # NoteCard, NoteToolbar, NoteForm, NoteTagsSelector, TagBadgeList, FavouriteButton, ManageTagsModal, DeleteNoteModal
        │   ├── recorder/            # AudioPreviewCard, RecorderControls, SaveRecordingCard, WaveformVisualizer
        │   ├── settings/            # AiCredentialsSection (provider selector, BYOK form, Test Connection, re-index polling)
        │   ├── transcription/       # TranscriptionPanel (gates OpenAI actions when locked), TranscriptSegments, TranscriptSearchResults, SegmentTranslationSection, StickyAudioBar, SaveTranscriptNoteModal, AiNotesModal, AiSummaryModal
        │   └── ui/                  # Badge, Button, Card, ConfirmDialog, EmptyState, Input, Modal, Skeleton, Tabs, Toast, Tooltip
        ├── context/                 # AuthContext.jsx (role, isAdmin, deactivated-account 403 logout handling)
        ├── hooks/                   # useAudioRecorder, useDebounce, useInlineAudioPlayer, useSegmentTranslations, useSoundFeedback, useTagsCatalog, useTheme, useTranscription
        ├── lib/                     # brand.js, soundFeedback.js, aiFormatting.js, audio.js, formatDate.js
        ├── pages/                   # Dashboard, Login, Register, Notes, NoteCreate, NoteDetail, NoteEdit, AudioRecorder, AudioLibrary, RecordingDetail, TextToSpeech, AiWorkspace, Stage2WorkspacePages, NotFound, DesignSystemPreview, TypographySpecimen, admin/*
        ├── routes/                  # AppRoutes, ProtectedRoute, AdminRoute, PublicOnlyRoute
        └── styles/                  # index.css (Deep Teal Studio & Paper light/dark tokens + animations)
```

---

## 16. Security Considerations

- **Authentication & RBAC:** Argon2 password hashing (`argon2-cffi`), 30-minute HS256 JWTs, per-request PostgreSQL `role`/`is_active` checks (`403` if deactivated), lock-safe admin guards (`FOR UPDATE`, last-active-admin & self-protection), strict `user_id` ownership isolation across personal content (including for Admin accounts), and immutable allowlist-sanitized `admin_audit_logs`.
- **BYOK & Provider Security:**
  - AES-256-GCM encryption bound per `user_id` via AEAD associated data (`AI_CREDENTIALS_ENCRYPTION_KEY`); plaintext keys never leave the server after save and never touch browser `localStorage`/`sessionStorage`.
  - Strict Azure endpoint allowlist + private/loopback/link-local DNS SSRF blocking + HTTP redirects disabled.
  - Mandatory explicit provider selection and saved-credential Test Connection before unlocking AI routes (`HTTP 403` backend enforcement, `ContextVar` isolation, zero fallback to server defaults).
- **Audio & AI Input Safety:** Extension, size, duration, `ffprobe`, and `is_relative_to` path-containment validation; prompt-injection delimiters (`<transcript>`, `<source_material>`); sanitized database/log errors.
- **Known Limitations:**
  - `pgvector` Python package must be installed alongside `backend/requirements.txt` until pinned there.
  - `allow_origins` in `backend/app/main.py` targets `http://localhost:5173` directly for local development.
  - `GET /notes/` returns matching notes without pagination and uses unescaped `LIKE` (unlike `GET /search/segments`).
  - Frontend verification uses `npm run lint:type`, `npm run build`, and live browser testing; no Vitest/Playwright runner is committed.
  - `TranscriptionResponse` (`backend/app/schemas/transcription.py`) does not expose `total_chunks`/`completed_chunks` progress fields to the UI.

---

## 17. Current Implementation Status

- **Implemented & Verified Locally (`7ca6df1`):** Authentication, Notes & Tags, Audio Recorder & Library, Async Chunked Transcription + Continuous LID + Diarization, Segment-Aligned Translation & Export, Neural TTS, AI Workspace (6 tools), Semantic Search (`pgvector`), Ask My Recordings (RAG), Action Items, Admin Console & Immutable Audit Logs, Per-User BYOK Azure OpenAI Configuration, Background Knowledge Re-Indexing, and Explicit AI Provider Access Gating.
- **Deployment Status:** Tavya currently runs locally (`localhost:5173` / `:8000` / `:5433`). **Production cloud deployment on Microsoft Azure has not been completed and remains future work.**

---

## 18. Future Enhancements

- **Microsoft Azure Deployment:** Deploying frontend (Azure Static Web Apps), API & continuous worker (Azure Container Apps), PostgreSQL Flexible Server (`pgvector`), Blob Storage audio persistence, Key Vault secrets, and configurable `CORS_ORIGINS`.
- **Rate Limiting & Quota Controls:** Adding per-user/IP throttling across auth, uploads, TTS, BYOK connection tests, and OpenAI endpoints.
- **Server-Side JWT Revocation & Notes Pagination:** Adding `token_version` revocation and paginated/escaped `/notes/` querying.
- **Automated Frontend Test Suite:** Adding Vitest / Playwright regression tests and pinning `pgvector` in `backend/requirements.txt`.
