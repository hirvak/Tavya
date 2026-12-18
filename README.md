# Tavya

**Text. Audio. Voice. You. Ask.**

An AI-powered audio, multilingual transcription, and personal knowledge workspace combining browser/uploaded audio capture, asynchronous speech-to-text, neural text-to-speech, segment-aligned translation, structured note-taking, `pgvector` semantic search, citation-grounded RAG Q&A, persistent action items, and role-based administration.

![Python](https://img.shields.io/badge/Python-3.13-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.165.1-009688?logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16%20%2B%20pgvector-336791?logo=postgresql&logoColor=white)
![Azure AI](https://img.shields.io/badge/Azure%20AI-Speech%20%7C%20Translator%20%7C%20OpenAI-0078D4?logo=microsoftazure&logoColor=white)

> **Detailed Technical Reference:** See [VOICENOTE_COMPLETE_TECHNICAL_DOCUMENTATION_PHASE_0_TO_10.md](VOICENOTE_COMPLETE_TECHNICAL_DOCUMENTATION_PHASE_0_TO_10.md) for the complete phase-by-phase engineering deep dive, data flow diagrams, Alembic migration log, and security notes. *(Note: Repository directories, Docker containers, PostgreSQL databases, `.env` keys, and browser storage keys retain their `voicenote` / `VoiceNote` technical identifiers for backwards compatibility.)*

---

## Table of Contents

- [1. Project Overview & Purpose](#1-project-overview--purpose)
- [2. Key Capabilities](#2-key-capabilities)
- [3. Technology Stack](#3-technology-stack)
- [4. System Architecture](#4-system-architecture)
- [5. Database Structure](#5-database-structure)
- [6. API Reference Summary](#6-api-reference-summary)
- [7. Local Setup & Installation](#7-local-setup--installation)
- [8. Environment Configuration](#8-environment-configuration)
- [9. Admin Bootstrap CLI & Testing](#9-admin-bootstrap-cli--testing)
- [10. Repository Structure](#10-repository-structure)
- [11. Security & Known Limitations](#11-security--known-limitations)

---

## 1. Project Overview & Purpose

**Tavya** brings spoken audio and written knowledge together in a single full-stack workspace built with **React 19 + Vite**, **FastAPI**, **PostgreSQL (`pgvector`)**, and **Azure AI services**.

Spoken meetings, lectures, and voice memos are hard to skim, search, verify, and turn into structured follow-up work when raw audio is separated from notes. Tavya solves this by converting audio into timestamped, speaker-labeled, translatable transcripts indexed alongside personal notes with 3,072-dimensional vector embeddings—letting users listen, read, ask grounded questions with clickable second-level timestamps, extract persistent tasks, and manage workspaces cleanly across **Deep Teal Studio** and **Paper** themes (light & dark modes).

---

## 2. Key Capabilities

### Audio Capture, Library & Playback
- **In-Browser Audio Recorder (`/record`):** `MediaRecorder` capture (`audio/webm` / `audio/mp4`) with live Web Audio waveform metering, pause/resume/stop controls, optional microphone selection, local preview playback, local downloads (`tavya-<timestamp>.<ext>`), and direct upload/transcribe workflows.
- **Audio Library (`/library`):** Drag-and-drop multi-file upload tray with per-file progress and `AbortController` cancellation, source/status filters (`All`, `Recorded`, `Uploaded`, `Generated`, `Ready`), inline authenticated Blob audio playback with seek scrubbing, status badges (`transcription_status`, `transcription_language`, diarization state), and visibility-aware polling.
- **Synchronized Transcript Player (`/recordings/:id`):** Clickable timestamps, active segment auto-highlight with optional follow-audio scrolling, keyboard shortcuts (`Space`, `J`/`K` ±5 s seek), playback speed (`1x`–`2x`), mobile sticky mini-player, inline segment editing, and `.txt` / `.srt` / `.vtt` subtitle exports.

### Multilingual Speech-to-Text & Neural Text-to-Speech
- **Languages Supported:** English (`en-IN`), Hindi (`hi-IN`), Gujarati (`gu-IN`), bilingual code-mixed pairs (`hi-en` Hindi-English, `gu-en` Gujarati-English), and **Auto-detect**.
- **Constrained Continuous Language Identification:** Automatic language detection (`language=None`) uses Azure Speech's Universal v2 WebSocket endpoint (`/speech/universal/v2`) with `LanguageIdMode = "Continuous"` constrained strictly to `["en-IN", "hi-IN", "gu-IN"]`, preserving genuine multilingual and code-mixed speech while preventing unrelated script hallucinations (such as Arabic or unintended Devanagari segments on Gujarati audio).
- **Long-Audio Chunking & Recovery:** Splits normalized 16 kHz mono PCM WAVs into 300-second chunks (`ffmpeg`), checkpoints segments incrementally, maintains worker liveness via a 30-second `_Heartbeat` thread, enforces lease fencing (`processing_started_at`), and supports stale-job recovery plus up to 3 manual retries.
- **Opt-In Speaker Diarization:** Uses Azure `ConversationTranscriber` when enabled, storing chunk-safe speaker labels (`Guest-1`, `Chunk-2:Guest-1`, etc.).
- **Segment-Aligned Translation:** Translates and caches transcript segments across `en`, `hi`, and `gu` with Bilingual / Translated / Original display toggles and translated `.txt` / `.srt` / `.vtt` exports.
- **Neural Text-to-Speech (`/text-to-speech`):** 6 Azure Neural voices across `en-IN`, `hi-IN`, and `gu-IN` (`Aarav`, `Ananya`, `Dhwani`, `Niranjan`) with optional source auto-translation, saved directly to Audio Library (`source="tts"`) and forwarded with its voice locale (`suggestedLanguage`) when opening the recording detail view.

### Notes, AI Workspace & Knowledge Search
- **My Notes & Favourites (`/notes`, `?favourite=true`):** Full CRUD notes with normalized (`NFC + casefold`) user tags, favourite filtering, optional recording links, inline markdown-safe editing, and **Convert to Speech** handoff.
- **Semantic Search (`GET /search/semantic` in `/ai-workspace`):** Cosine-similarity search over `pgvector` `Vector(3072)` chunks (`text-embedding-3-large`, `1000`-char chunks / `150`-char overlap) spanning both personal notes and transcript segments, with clickable timestamp deep-links (`/recordings/:id?t=...`).
- **Ask My Recordings (`POST /ask` in `/ai-workspace`):** Retrieval-Augmented Generation (RAG) Q&A grounded strictly in retrieved user chunks, returning inline `[Source N]` and `[Source N | MM:SS - MM:SS]` citations that jump directly to the referenced note or exact playback second.
- **AI Studio Tools (`/ai-workspace` & Recording Modals):** Strict JSON-schema powered **AI Notes** (`detailed`, `meeting`, `study`), **AI Summaries** (`summary`, `key_points`, `action_items`), **AI Rewriting** (`professional`, `friendly`, `formal`, `concise`), **Translation**, interactive **Question Generator** (`mcq`, `short_answer`, `true_false`, `mixed`), and **Flashcards**—persisted via `content_type` + PostgreSQL `JSONB structured_content`.
- **Action-Item Extraction & Tracking:** Extracts tasks (`task`, `assignee`, `deadline`, `priority`, `source_quote`, `start_sec`/`end_sec`) from pasted text, notes, or transcripts (`POST /action-items/extract*`) and persists completion state (`pending` / `completed`) cleanly.

### Productivity, UX, Admin Console & RBAC
- **Global Command Palette (`Ctrl+K` / `Cmd+K`) & Shortcuts Modal:** Quick navigation, instant recording/note creation, theme switching, and recent notes/recordings search.
- **Theme System & Tavya Brand:** Dual **Deep Teal Studio** (default) and **Paper** palettes in light/dark modes, strict `Inter` / `Fraunces` / `JetBrains Mono` typography lint (`npm run lint:type`), responsive shell & mobile drawer navigation, custom Tavya SVG brand emblem & `/favicon.svg`, `prefers-reduced-motion` support, optional opt-in sound chimes, and session-scoped Deep Teal opening splash (`TavyaSplash`).
- **Role-Based Access Control (RBAC) & Admin Console (`/admin/*`):**
  - Strictly enforces `USER` and `ADMIN` roles (`users.role`, `users.is_active`), database-backed `get_current_user` checks (`403 Forbidden` on deactivated accounts), and `require_admin` lock-safe guards preventing self-demotion or demoting/deactivating the last active Admin.
  - **Private User Data Isolation:** Admins manage users and view aggregate counts without bypassing per-user `user_id` ownership isolation on private notes, recordings, transcripts, or AI queries.
  - **Admin Dashboard (`/admin`):** Real-time aggregate platform counts, transcription status breakdown, and account health cards.
  - **User Management (`/admin/users`):** Search, role/status filtering, pagination, confirmation dialogs for role promotion/demotion and account activation/deactivation.
  - **Immutable Admin Audit Logs (`/admin/audit-logs`):** Atomically persisted audit trail (`USER_PROMOTED_TO_ADMIN`, `USER_DEMOTED_TO_USER`, `ACCOUNT_DEACTIVATED`, `ACCOUNT_REACTIVATED`) with allowlisted metadata sanitization, action/actor/target/timezone-aware date filters, and pagination.

---

## 3. Technology Stack

| Layer | Technologies & Libraries | Role in Tavya |
| --- | --- | --- |
| **Frontend** | React `19.0.0`, Vite `6.2.0` (`6.4.6`), Tailwind CSS `4.0.9`, React Router `7.1.5`, Axios `1.7.9`, Lucide React `0.475.0` | Deep Teal Studio & Paper UI (light & dark modes), RBAC routing, Command Palette, MediaRecorder studio, interactive AI & Admin workspaces |
| **Backend** | Python `3.13`, FastAPI `0.165.1`, Uvicorn `0.55.0`, SQLAlchemy `2.1.9`, Alembic `1.20.1`, Pydantic `2.14.4`, `pydantic-settings==2.16.4` | REST APIs (12 domain routers), ORM models, Pydantic v2 validation, migrations, settings |
| **Database & Vector Search** | PostgreSQL `16` (`pgvector/pgvector:pg16`), `psycopg==3.3.9`, `pgvector` SQLAlchemy `Vector(3072)` | Relational storage (`11` tables), `JSONB` structured AI notes & audit details, 3,072-dim vector cosine search |
| **AI & NLP** | Azure OpenAI (`openai==2.54.0`, `gpt-4.1-mini`, `text-embedding-3-large`) | AI Notes, Summaries, Rewriting, Questions, Flashcards, Action Items, RAG Q&A, 3,072-dim multilingual embeddings |
| **Speech Services** | Azure AI Speech SDK (`azure-cognitiveservices-speech==1.53.1`) | Monolingual STT (`en-IN`, `hi-IN`, `gu-IN`), Universal v2 Continuous LID (auto-detect & code-mixed `hi-en`/`gu-en`), `ConversationTranscriber` diarization, Neural MP3 TTS |
| **Translation** | Azure AI Translator REST API v3.0 (`https://api.cognitive.microsofttranslator.com`) | Single-text and cached segment-aligned translations across `en`, `hi`, and `gu` |
| **Audio Processing** | `ffmpeg`, `ffprobe` | Stream/packet validation, 16 kHz mono 16-bit PCM WAV transcoding, 300s chunk splitting |
| **Auth & RBAC Security** | `PyJWT==2.15.1` (HS256), `argon2-cffi==25.1.0`, `OAuth2PasswordBearer`, `email-validator==2.4.0` | Argon2 password hashing, JWT auth, `USER`/`ADMIN` RBAC guards, transaction-safe `FOR UPDATE` admin checks, `admin_audit_logs` |
| **Infrastructure & Worker** | Docker / Docker Compose (`pgvector/pgvector:pg16`), PostgreSQL `FOR UPDATE SKIP LOCKED` Python worker | Isolated Postgres container (`voicenote_db`) and heartbeat-aware background transcription worker |

---

## 4. System Architecture

Tavya separates low-latency API requests, asynchronous audio processing/recognition, AI vector indexing/retrieval, and administrative auditing:

```mermaid
flowchart LR
    U["User & Admin Browser (React 19 + Vite)"] -->|"JWT Auth, Workspace CRUD, AI, Admin RBAC"| API["FastAPI Backend (:8000)"]
    API -->|"SQLAlchemy CRUD + JSONB + Vector(3072) + Audit Logs"| DB[("PostgreSQL 16 + pgvector (:5433)")]
    API -->|"Save / Stream Audio"| FS["Local Audio Storage (backend/storage/audio)"]
    API -->|"LLM Generation / RAG / Embeddings"| AOAI["Azure OpenAI (gpt-4.1-mini & text-embedding-3-large)"]
    API -->|"Text & Segment Translation"| TR["Azure AI Translator v3.0"]
    API -->|"Neural Speech MP3"| TTS["Azure AI Speech TTS"]
    W["Transcription Worker (Python)"] -->|"SKIP LOCKED, 30s Heartbeat, 900s Lease Recovery"| DB
    W -->|"Read Source / Clean Temp Chunks"| FS
    W -->|"16kHz Mono WAV + 300s Chunks"| FF["FFmpeg / FFprobe"]
    FF -->|"PCM WAV Chunks"| STT["Azure AI Speech STT (Single-Locale / Universal v2 Continuous LID / Diarization)"]
    STT -->|"Timestamped Segments, Languages, Speakers"| W
    W -->|"Auto-Index Transcript Chunks"| AOAI
```

---

## 5. Database Structure

Tavya manages **11 PostgreSQL tables** across **14 Alembic revisions** (`13d0192e2e1e` through `c9e2a41d7f08`):

- **`users`**: `id`, `name`, unique normalized `email`, Argon2 `password_hash`, `role` (`'USER'` | `'ADMIN'`), `is_active` (default `true`), `created_at`.
- **`admin_audit_logs`**: Immutable administrative audit log (`actor_user_id` `ON DELETE RESTRICT`, `action`, `target_user_id` `ON DELETE SET NULL`, `previous_value`, `new_value`, allowlisted `JSONB details`, `created_at`).
- **`recordings`**: `user_id`, `title`, `file_path`, `duration >= 0`, `source IN ('uploaded', 'recorded', 'tts')`, `created_at`.
- **`transcriptions`**: 1-to-1 with `recordings` (`ON DELETE CASCADE`); stores `status`, `requested_language`, `enable_diarization`, `language`, `error_message`, `retry_count`, chunk checkpoints (`total_chunks`, `completed_chunks`, `last_completed_chunk`), `heartbeat_at`, `full_text`, `processing_started_at`, `completed_at`.
- **`transcript_segments`**: Ordered segments (`start_sec`, `end_sec`, `text`, optional `speaker_label`).
- **`transcript_segment_translations`**: Cached per-segment translations unique on `(segment_id, target_language)`.
- **`notes`**: User notes with optional `recording_id` (`ON DELETE SET NULL`), `content_type`, `JSONB structured_content`, and `is_favourite`.
- **`tags` & `note_tags`**: User tags (`UNIQUE(user_id, normalized_name)`) and many-to-many join table.
- **`knowledge_chunks`**: `Vector(3072)` embeddings (`text-embedding-3-large`) scoped per `user_id`, linked to `note_id` XOR `transcript_segment_id` (`ck_knowledge_chunks_single_source`).
- **`action_items`**: Extracted tasks (`task`, `assignee`, `deadline`, `priority`, `status`, `source_quote`, `start_sec`/`end_sec`) linked to `note_id` XOR `recording_id` (`ck_action_items_single_source`).

---

## 6. API Reference Summary

All routes except `/health`, `/auth/register`, and `/auth/login` require `Authorization: Bearer <access_token>`. Admin routes additionally require `ADMIN` role (`require_admin`).

- **Health & Auth (`/health`, `/auth/*`)**: `GET /health`, `POST /auth/register`, `POST /auth/login`, `GET /auth/me`.
- **Notes & Tags (`/notes/*`, `/tags/*`)**: `POST/GET /notes/`, `GET/PATCH/DELETE /notes/{note_id}`, `PUT /notes/{note_id}/tags`, `POST/GET /tags/`, `PATCH/DELETE /tags/{tag_id}`.
- **Recordings & Transcriptions (`/recordings/*`)**: `POST /recordings/upload`, `GET /recordings/` (returns additive `transcription_status`, `transcription_language`, `enable_diarization`, `transcript_preview`), `GET /recordings/{id}/audio`, `PATCH/DELETE /recordings/{id}`, `POST .../transcribe`, `GET .../transcription`, `POST .../transcription/retry`, `POST .../notes`, `PATCH .../transcription/segments/{segment_id}`, `POST/GET .../transcription/translate[ions]`, `GET .../transcription/export?format={txt|srt|vtt}&target_language={en|hi|gu}`, `POST .../transcription/summary`, `POST .../transcription/ai-notes`.
- **TTS & Translation (`/tts/*`, `/translation/*`)**: `GET /tts/voices`, `POST /tts/synthesize`, `POST /translation/translate`.
- **Search, AI Workspace, RAG & Action Items**: `GET /search/segments`, `GET /search/semantic`, `POST /ai-workspace/generate`, `POST /ask`, `POST /action-items/extract`, `POST /action-items/extract/note/{note_id}`, `POST /action-items/extract/recording/{recording_id}`, `POST /action-items/save`, `GET /action-items`, `PATCH/DELETE /action-items/{action_item_id}`.
- **Admin RBAC & Audit Logs (`/admin/*`)**: `GET /admin/users`, `PATCH /admin/users/{user_id}/role`, `PATCH /admin/users/{user_id}/status`, `GET /admin/stats`, `GET /admin/audit-logs`.

---

## 7. Local Setup & Installation

> **Repository layout:** Application code, `docker-compose.yml`, and root `.env.example` live inside the `voicenote/` directory.

### Prerequisites
- **Python:** `3.13+`
- **Node.js & npm:** Node.js `24+` (verified with Node `24.18.0` / `npm 11.16.0`)
- **Docker Desktop:** Docker Compose v2 (`docker compose`)
- **FFmpeg & FFprobe:** Installed on `PATH` or set via `FFMPEG_BINARY` / `FFPROBE_BINARY`
- **Azure Resources:** Azure AI Speech (STT & Neural TTS), Azure AI Translator v3.0, Azure OpenAI (`gpt-4.1-mini` chat & `text-embedding-3-large` embeddings)

### 1. Clone and enter the project directory
```powershell
git clone https://github.com/hirvak/Tavya.git
cd Tavya\voicenote
```
*(If cloning the legacy repository URL, use `https://github.com/hirvak/VoiceNote.git` and `cd VoiceNote\voicenote`.)*

### 2. Start PostgreSQL (`pgvector`) via Docker Compose
On a fresh setup, create the external Docker volume once, copy `.env.example` to `.env`, set `POSTGRES_PASSWORD`, and start PostgreSQL:

```powershell
docker volume create voicenote_pgdata
Copy-Item .env.example .env
# Edit .env to set POSTGRES_PASSWORD
docker compose up -d
```

This starts `voicenote_db` (`pgvector/pgvector:pg16`) on host port `5433`.

### 3. Install backend dependencies & run migrations
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
pip install -r requirements-dev.txt
```

> **Packaging Note (`pgvector`):** `pgvector` is required by `KnowledgeChunk` and Alembic migrations (`0b2ed959b641`) and is not currently listed in `backend/requirements.txt`. On a fresh environment, install `pgvector` into `.venv` (`pip install pgvector`) before running Alembic.

Copy `backend/.env.example` to `backend/.env`, configure `DATABASE_URL`, `SECRET_KEY`, and Azure credentials, then migrate:

```powershell
python -m alembic upgrade head
```

### 4. Start backend API, background worker, and frontend
- **Terminal 1 — FastAPI API (`voicenote\backend`, `.venv` activated):**
  ```powershell
  uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
  ```
- **Terminal 2 — Transcription Worker (`voicenote\backend`, `.venv` activated):**
  ```powershell
  .\.venv\Scripts\Activate.ps1
  python -m app.worker.transcription_worker
  ```
- **Terminal 3 — React Frontend (`voicenote\frontend`):**
  ```powershell
  Copy-Item .env.example .env
  npm install
  npm run dev
  ```

Open `http://localhost:5173` (UI) or `http://localhost:8000/docs` (Swagger API docs).

---

## 8. Environment Configuration

> Never commit real `.env` files, passwords, keys, or JWT secrets. `.gitignore` ignores `.env` and `.env.*` while preserving `.env.example` templates.

### Root Docker Compose (`voicenote/.env` from `.env.example`)
| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `POSTGRES_USER` | No | `voicenote` | PostgreSQL database username |
| `POSTGRES_PASSWORD` | Yes | — | PostgreSQL password |
| `POSTGRES_DB` | No | `voicenote` | PostgreSQL database name |

### Backend (`voicenote/backend/.env` from `backend/.env.example` & `app/core/config.py`)
| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `DATABASE_URL` | Yes | — | PostgreSQL SQLAlchemy connection URL (`postgresql+psycopg://...localhost:5433/voicenote`) |
| `SECRET_KEY` | Yes | — | Cryptographic signing secret for HS256 JWT tokens |
| `ALGORITHM` | No | `HS256` | JWT signing algorithm |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | No | `30` | JWT expiration window in minutes |
| `AUDIO_STORAGE_DIR` | No | `<backend>/storage/audio` | Local directory for uploaded/TTS audio and `_processing/` WAVs |
| `MAX_AUDIO_SIZE_MB` | No | `50` | Maximum audio upload size in MB |
| `MAX_AUDIO_DURATION_SECONDS` | No | `7200` | Maximum allowed audio duration in seconds (2 hours) |
| `FFMPEG_BINARY` | No | `ffmpeg` | Path or executable for FFmpeg |
| `FFPROBE_BINARY` | No | `ffprobe` | Path or executable for FFprobe |
| `WORKER_POLL_INTERVAL_SECONDS` | No | `3` | Polling interval in seconds for the transcription worker |
| `WORKER_STALE_JOB_SECONDS` | No | `900` | Lease timeout in seconds before stale job recovery reclaims a job |
| `WORKER_RECOVERY_INTERVAL_SECONDS` | No | `60` | Periodic stale-job recovery interval in seconds |
| `TRANSCRIPTION_CHUNK_DURATION_SECONDS` | No | `300` | Audio chunk length (seconds) for long-audio splitting (`60–600`) |
| `AZURE_SPEECH_KEY` | Yes (STT/TTS) | `None` | Azure AI Speech subscription key |
| `AZURE_SPEECH_REGION` | Yes (STT/TTS) | `None` | Azure AI Speech region |
| `AZURE_TRANSLATOR_KEY` | Yes (Translator) | `None` | Azure AI Translator subscription key |
| `AZURE_TRANSLATOR_ENDPOINT` | No | `https://api.cognitive.microsofttranslator.com` | Azure AI Translator endpoint |
| `AZURE_TRANSLATOR_REGION` | Optional | `None` | Region header when using regional Translator resources |
| `AZURE_OPENAI_API_KEY` | Yes (AI/RAG) | `None` | Azure OpenAI API key |
| `AZURE_OPENAI_ENDPOINT` | Yes (AI/RAG) | `None` | Azure OpenAI endpoint URL |
| `AZURE_OPENAI_CHAT_DEPLOYMENT` | No | `gpt-4.1-mini` | Chat deployment for AI Workspace, Summaries, RAG, & Action Items |
| `AZURE_OPENAI_EMBEDDING_DEPLOYMENT` | No | `text-embedding-3-large` | Embedding deployment (must output 3,072-dimensional vectors) |
| `AZURE_OPENAI_TIMEOUT_SECONDS` | No | `60` | Azure OpenAI request timeout in seconds |

### Frontend (`voicenote/frontend/.env` from `frontend/.env.example`)
| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `VITE_API_BASE_URL` | No | `http://localhost:8000` | Base URL for Axios requests (`apiClient`) |

---

## 9. Admin Bootstrap CLI & Testing

### Bootstrap an Initial Admin Account
From `voicenote/backend` (with `.venv` activated):
```powershell
python -m scripts.create_admin --email admin@example.com --name "Admin User"
# Or promote an existing USER account:
python -m scripts.create_admin --email existing@example.com --promote
```
Supports `--password-env`, `--reactivate`, and `--reset-password`. Never accepts plaintext passwords on command-line flags.

### Run Automated Tests & Frontend Checks
- **Backend pytest (`voicenote_test` isolation enforced in `backend/tests/conftest.py`):**
  ```powershell
  $env:TEST_DATABASE_URL = "postgresql+psycopg://voicenote:<your-db-password>@localhost:5433/voicenote_test"
  .\.venv\Scripts\python.exe -m pytest tests/ -q
  ```
  **Verified latest run (26 test modules):** **400 passed, 1 skipped** (`82.13s`). *(The single skipped test is `test_w22_process_transcription_rejects_symlink_escape` on Windows without symlink privileges.)*

- **Frontend checks (from `voicenote/frontend`):**
  ```powershell
  npm run lint:type
  npm run build
  ```
  **Verified latest run:** `npm run lint:type` passed with **0** typography rule violations; `npm run build` (`vite v6.4.6`) passed cleanly (`1774 modules transformed`, `8.78s`).

---

## 10. Repository Structure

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
│   │   ├── env.py                   # Imports all 10 SQLAlchemy model classes across 11 tables
│   │   └── versions/                # 14 Alembic migrations (13d0192e2e1e through c9e2a41d7f08)
│   ├── scripts/
│   │   └── create_admin.py          # Secure CLI utility for bootstrapping/promoting ADMIN accounts
│   ├── app/
│   │   ├── db.py
│   │   ├── dependencies.py          # JWT + is_active check + require_admin guard
│   │   ├── main.py                  # FastAPI app, CORS, 12 routers + /health
│   │   ├── core/                    # config, constants (roles/audit actions), security, transcription_languages
│   │   ├── models/                  # user, admin_audit_log, recording, transcription, transcript_segment, transcript_segment_translation, note, tag, knowledge_chunk, action_item
│   │   ├── routers/                 # admin, auth, notes, tags, recordings, transcriptions, tts, translation, search, ai_workspace, rag, action_items
│   │   ├── schemas/                 # Pydantic request/response schemas for all routers
│   │   ├── services/                # audio_processing, audio_chunking, storage, azure_speech, azure_tts, azure_translation, segment_translation, subtitle, azure_openai, ai_*, action_item, embedding, knowledge, rag, audit
│   │   └── worker/
│   │       └── transcription_worker.py
│   └── tests/                       # 26 pytest integration & unit test modules + conftest.py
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
        ├── api/                     # client, auth, admin, notes, tags, recordings, transcriptions, tts, search, aiWorkspace, actionItems
        ├── components/
        │   ├── admin/               # AdminShell, AdminSidebar, AdminMobileNav, UserManagementTable, AuditLogTable
        │   ├── ai/                  # SemanticSearchPanel, AskRecordingsPanel, ActionItemMeta, ExtractedActionItemsList, SavedActionItemsSection, AiWorkspaceResult, AiStructuredNoteView, AiSummaryDisplay, AiQuestionsInteractive, AiFlashcardsInteractive, FormattedAiText
        │   ├── charts/              # BarChart, DonutChart, LineChart, Sparkline
        │   ├── dashboard/           # DashboardHeader, StatsCard, QuickActions, RecentNotes, RecentRecordings, FavouriteNotes, ActionItemsWidget, DashboardEmptyState
        │   ├── layout/              # AppShell, AuthSplitLayout, BrandMark, TavyaSplash, CommandPalette, ShortcutsModal, MobileBottomNav, MobileDrawer, Sidebar, Topbar
        │   ├── library/             # RecordingCard, UploadTray
        │   ├── notes/               # NoteCard, NoteToolbar, NoteForm, NoteTagsSelector, TagBadgeList, FavouriteButton, ManageTagsModal, DeleteNoteModal
        │   ├── recorder/            # AudioPreviewCard, RecorderControls, SaveRecordingCard, WaveformVisualizer
        │   ├── transcription/       # TranscriptionPanel, TranscriptSegments, TranscriptSearchResults, SegmentTranslationSection, StickyAudioBar, SaveTranscriptNoteModal, AiNotesModal, AiSummaryModal
        │   └── ui/                  # Badge, Button, Card, ConfirmDialog, EmptyState, Input, Modal, Skeleton, Tabs, Toast, Tooltip
        ├── context/                 # AuthContext.jsx (role, isAdmin, deactivated-account 403 logout handling)
        ├── hooks/                   # useAudioRecorder, useDebounce, useInlineAudioPlayer, useSegmentTranslations, useSoundFeedback, useTagsCatalog, useTheme, useTranscription
        ├── lib/                     # brand.js, soundFeedback.js, aiFormatting.js, audio.js, formatDate.js
        ├── pages/                   # Dashboard, Login, Register, Notes, NoteCreate, NoteDetail, NoteEdit, AudioRecorder, AudioLibrary, RecordingDetail, TextToSpeech, AiWorkspace, Stage2WorkspacePages, NotFound, DesignSystemPreview, TypographySpecimen, admin/*
        ├── routes/                  # AppRoutes, ProtectedRoute, AdminRoute, PublicOnlyRoute
        └── styles/                  # index.css (Deep Teal Studio & Paper light/dark tokens + animations)
```

---

## 11. Security & Known Limitations

- **Implemented Security Controls:** Argon2 password hashing (`argon2-cffi`), short-lived HS256 JWTs (`30 min`), database-backed `role`/`is_active` validation per request (`403 Forbidden` when deactivated), lock-safe admin self-protection and last-active-admin protection, strict per-user `user_id` ownership isolation across personal data (including for Admin users), immutable allowlist-sanitized `admin_audit_logs`, audio extension/duration/FFprobe checks with `is_relative_to` path containment, prompt-injection delimiters (`<transcript>`, `<source_material>`), and sanitized error/log outputs.
- **Known Limitations:**
  - `pgvector` Python package must be installed alongside `backend/requirements.txt` on fresh environments until pinned there.
  - `allow_origins` in `backend/app/main.py` targets `http://localhost:5173` directly for local development (make configurable via settings before multi-origin deployment).
  - `GET /notes/` returns all matching notes without pagination and uses unescaped `LIKE` (unlike `GET /search/segments`).
  - Frontend uses `npm run lint:type` and `npm run build` plus manual/live browser checks; no automated Vitest/Playwright runner is committed yet.
  - `TranscriptionResponse` (`backend/app/schemas/transcription.py`) does not currently expose `total_chunks`/`completed_chunks` fields to show chunk progress percentages in the UI.
