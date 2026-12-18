# Tavya

**Text. Audio. Voice. You. Ask.**

An AI-powered speech productivity and knowledge workspace combining audio recording, multilingual transcription, neural text-to-speech, translation, structured note-taking, semantic vector retrieval, RAG Q&A, and action-item tracking.

![Python](https://img.shields.io/badge/Python-3.13-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.165.1-009688?logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16%20%2B%20pgvector-336791?logo=postgresql&logoColor=white)
![Azure AI](https://img.shields.io/badge/Azure%20AI-Speech%20%7C%20Translator%20%7C%20OpenAI-0078D4?logo=microsoftazure&logoColor=white)

---

## Table of Contents

- [1. Project Overview](#1-project-overview)
- [2. Complete Technology Stack](#2-complete-technology-stack)
- [3. Features Implemented (Phase 1–9)](#3-features-implemented-phase-19)
- [4. System Architecture](#4-system-architecture)
- [5. Database Structure](#5-database-structure)
- [6. API Documentation](#6-api-documentation)
- [7. Project Setup](#7-project-setup)
- [8. Environment Variables](#8-environment-variables)
- [9. Testing](#9-testing)
- [10. Repository Structure](#10-repository-structure)
- [11. Security and Limitations](#11-security-and-limitations)
- [12. Roadmap](#12-roadmap)

---

## 1. Project Overview

**Tavya** is a full-stack audio, transcription, and AI knowledge workspace built with React, FastAPI, PostgreSQL (`pgvector`), and Azure AI services. It brings spoken audio, timestamped multilingual transcripts, structured notes, AI study/productivity tools, semantic search, and persistent action items into one unified workflow.

### Problem It Solves
Spoken meetings, lectures, and voice memos are difficult to skim, search, revise, and turn into trackable work. Switching between separate voice recorders, external transcription websites, translation apps, and note editors fragments context and strips timestamps away from the original audio.

### Purpose & Target Users
- **Students & Researchers:** Record or upload lectures in English, Hindi, or Gujarati; generate structured Study Notes, Quizzes, and interactive Flashcards; and retain them natively inside **My Notes**.
- **Professionals & Teams:** Capture meetings, jump directly to spoken moments via clickable transcript timestamps, generate Meeting Notes or Summaries, and extract/track persistent **Action Items** with assignees, deadlines, priorities, and source timestamps.
- **Writers & Multilingual Creators:** Translate text across English, Hindi, and Gujarati, refine tone with AI Rewriting, or convert written notes into natural spoken MP3 recordings via Azure Neural Text-to-Speech.

---

## 2. Complete Technology Stack

| Layer | Technologies & Libraries | Role in Tavya |
| --- | --- | --- |
| **Frontend** | React `^19.0.0`, Vite `^6.2.0` (`6.4.6`), Tailwind CSS `^4.0.9`, React Router `^7.1.5`, Axios `^1.7.9`, Lucide React `^0.475.0` | Studio Paper UI (light & dark themes), protected/public-only routing, Axios JWT & 401 interceptors, MediaRecorder capture, interactive AI study tools & Action Items UI |
| **Backend** | Python `3.13`, FastAPI `0.165.1`, Uvicorn `0.55.0`, SQLAlchemy `2.1.9`, Alembic `1.20.1`, Pydantic `2.14.4`, `pydantic-settings==2.16.4` | REST APIs, ORM models, request/response validation, schema migrations, and settings management |
| **Database & Vector Search** | PostgreSQL `16` (`pgvector/pgvector:pg16`), `psycopg==3.3.9` / `psycopg-binary==3.3.9`, `pgvector` SQLAlchemy `Vector(3072)` | Relational persistence, `JSONB` structured AI notes, and cosine-distance vector similarity search |
| **AI & NLP** | Azure OpenAI (`openai==2.54.0`, `gpt-4.1-mini` chat & `text-embedding-3-large` embeddings) | AI Notes, AI Summaries, Rewriting, Question Generator, Flashcards, Action-Item Extraction, RAG Q&A, and 3072-dim multilingual embeddings |
| **Speech-to-Text** | Azure AI Speech SDK (`azure-cognitiveservices-speech==1.53.1`) | Continuous speech recognition with `en-IN`, `hi-IN`, `gu-IN` and open-range multilingual auto-detection (`PostRefinement`) |
| **Text-to-Speech** | Azure AI Speech SDK Neural TTS (`Audio24Khz96KBitRateMonoMp3`) | Generates MP3 speech across 6 English, Hindi, and Gujarati Neural voices (`en-IN`, `hi-IN`, `gu-IN`) |
| **Translation** | Azure AI Translator REST API v3.0 (`https://api.cognitive.microsofttranslator.com`) | Translates between `en`, `hi`, and `gu` with optional automatic source-language detection |
| **Audio Processing** | `ffmpeg`, `ffprobe` | Inspects container/packet metadata (with WebM packet fallback) and transcodes audio to 16 kHz mono 16-bit PCM WAV |
| **Auth & Security** | `PyJWT==2.15.1` (HS256), `argon2-cffi==25.1.0`, `OAuth2PasswordBearer`, `email-validator==2.4.0` | Argon2 password hashing, stateless Bearer JWTs, strict per-user ownership checks, and path-traversal guards |
| **Infrastructure & Worker** | Docker / Docker Compose (`pgvector/pgvector:pg16`), PostgreSQL `FOR UPDATE SKIP LOCKED` Python worker | Runs isolated PostgreSQL container (`voicenote_db`) and asynchronous lease-aware transcription worker |

---

## 3. Features Implemented (Phase 1–9)

| Phase | Feature Set | Status | Details |
| --- | --- | --- | --- |
| **Phase 1** | Authentication & Notes | **Backend + Frontend** | Email-normalized registration (`409` on duplicate), OAuth2 login issuing HS256 JWTs, `/auth/me` session rehydration, Argon2 hashing, Notes CRUD, Dashboard live stats (`Total`, `Favourites`, `Created Today`), and strict `user_id` ownership isolation. |
| **Phase 2** | Audio Upload & Library | **Backend + Frontend** | Upload `.mp3`, `.wav`, `.m4a`, `.webm` (default max 50 MB / 7,200 s), `ffprobe` stream & duration checks, UUID filenames under `storage/audio/<user_id>/`, authenticated Blob streaming playback, rename, and delete with disk cleanup. |
| **Phase 3** | Transcription Pipeline | **Backend + Frontend** | Asynchronous `pending` → `processing` → `completed` / `failed` job lifecycle, `SKIP LOCKED` worker claiming, 900 s lease-aware stale recovery, lease fencing, sanitized worker errors, up to `MAX_RETRIES = 3` manual retries, and 3-second visibility-aware frontend polling. |
| **Phase 4** | Transcript-to-Notes & Editing | **Backend + Frontend** | Timestamped segments (`start_sec`, `end_sec`), click-to-seek audio playback, active segment auto-highlight & scroll, multi-segment selection, saving full or selected segments to recording-linked notes, inline segment editing (rebuilding `full_text`), and UTF-8 `.txt` export. |
| **Phase 5** | Browser Audio Recorder | **Backend + Frontend** | In-browser `MediaRecorder` capture (`audio/webm` / `audio/mp4` MIME validation), live Web Audio waveform visualizer, pause/resume/stop, playback preview, local file download, and direct upload to Audio Library. |
| **Phase 6** | Text-to-Speech | **Backend + Frontend** | 6 Azure Neural voices across `en-IN` (`Aarav`, `Ananya`), `hi-IN` (`Aarav`, `Ananya`), and `gu-IN` (`Dhwani`, `Niranjan`); translates input when needed; saves MP3s into Audio Library (`source="tts"`); immediate playback; and **Convert to Speech** shortcut from Notes (Markdown stripped cleanly). |
| **Phase 7** | Search, Tags & Favourites | **Backend + Frontend** | Notes keyword search (`q`), completed transcript segment search (`GET /search/segments` with escaped `LIKE` wildcards, Unicode NFC, pagination, and timestamp deep-links `/recordings/:id?t=...`), normalized user tags (`NFC + casefold`), note-tag assignment/management modals, and note favourites filter. |
| **Phase 7.5** | Multilingual Translation | **Backend + Frontend** | Azure Translator (`en`, `hi`, `gu` + auto-detect) powering standalone `POST /translation/translate`, Translation-aware TTS (`POST /tts/synthesize`), and the AI Workspace **Translation** tool (enforcing the 5,000-character translation limit). *(Standalone `/translation/translate` has no separate UI page outside AI Workspace and TTS.)* |
| **Phase 8** | Config, Backend Testing & Worker Hardening | **Core Complete / Hardening Remaining** | **Implemented:** Environment templates (`.env.example`), `requirements.txt` / `requirements-dev.txt` split, `docker-compose.yml` external `voicenote_pgdata` volume protection, isolated `voicenote_test` pytest suite (`288 passed`), lease-aware stale-job recovery, 3-phase short-lived DB sessions, lease fencing, audio path containment, and sanitized worker errors.<br>**Remaining:** Worker lease heartbeat/recovery improvements, automated frontend testing, configurable production CORS, and backup automation & restore verification. |
| **Phase 9 (Part A)** | AI Workspace & Structured Notes | **Backend + Frontend** | Dedicated `/ai-workspace` page & Recording modals supporting **AI Notes** (`detailed`, `meeting`, `study`), **AI Summary** (`summary`, `key_points`, `action_items`), **AI Rewriting** (`professional`, `friendly`, `formal`, `concise` + compare original), **Translation**, **Question Generator** (`mcq`, `short_answer`, `true_false`, `mixed`; 1–20; interactive answer checking & explanations), and **Flashcards** (1–20; flip cards, progress bar, prev/next). Saved notes persist `content_type` + `JSONB structured_content` so saved outputs retain interactive/formatted rendering in **My Notes** and protect structured data during edits. |
| **Phase 9 (Part B)** | Action Items (Extract & Persist) | **Backend + Frontend** | Extract tasks (`task`, `assignee`, `deadline`, `priority`, `source_quote`, `start_sec`/`end_sec`) from Notes (`POST /action-items/extract/note/{id}`), Recordings (`POST /action-items/extract/recording/{id}`), or Pasted Text (`POST /action-items/extract`); save individually via `POST /action-items/save`; list persisted tasks (`GET /action-items`) across reloads; filter `All`/`Pending`/`Completed`; toggle status (`PATCH /action-items/{id}`); jump to source Note or Recording timestamp; and delete with confirmation modal (`DELETE /action-items/{id}`). *(Action Items browser UI live verification paused at user takeover; backend API endpoints verified live.)* |
| **Phase 9 (Part C)** | Knowledge Indexing, Semantic Search & Ask My Recordings (RAG) | **Backend Complete / Frontend Pending** | **Implemented in Backend:** `pgvector` `Vector(3072)` `knowledge_chunks` table (`text-embedding-3-large`); automatic chunking (`CHUNK_SIZE=1000`, `CHUNK_OVERLAP=150`) and indexing on note create/update and transcript completion/segment edit; `GET /search/semantic` cosine similarity search; and `POST /ask` RAG Q&A returning grounded answers with `[Source N]` and `[Source N \| MM:SS - MM:SS]` citations.<br>**Remaining in Phase 9:** Dedicated React frontend interfaces for **Semantic Search** and **Ask My Recordings** chat are still pending. |

---

## 4. System Architecture

Tavya separates low-latency API requests, asynchronous audio transcoding/speech recognition, and AI embedding/retrieval workflows:

1. **Client (`React + Vite`):** Communicates over Axios with `Authorization: Bearer <token>` headers and `401` session-expiration handling. Polls active transcriptions every 3 seconds and renders structured AI notes (`JSONB`), interactive flashcards/quizzes, and action items using the Studio Paper design system.
2. **API Server (`FastAPI`):** Validates payloads with Pydantic v2, enforces per-user `user_id` queries, streams stored audio blobs safely, exposes AI Workspace/Action Items/RAG/Semantic Search endpoints, and triggers synchronous `index_note()` on note create/update and `index_transcript()` on segment edits.
3. **Background Transcription Worker (`transcription_worker.py`):** Polls PostgreSQL for `pending` jobs using `FOR UPDATE SKIP LOCKED`, checks stale 900 s leases periodically, converts audio via `ffmpeg` to 16 kHz mono PCM WAV in `storage/audio/_processing/`, transcribes via Azure AI Speech, persists `TranscriptSegment` rows under lease fencing, and runs `index_transcript()` to populate `knowledge_chunks` embeddings.
4. **Database (`PostgreSQL 16 + pgvector`):** Stores relational records (`users`, `recordings`, `transcriptions`, `transcript_segments`, `notes`, `tags`, `note_tags`, `action_items`) plus 3072-dimensional vector embeddings in `knowledge_chunks`.

```mermaid
flowchart LR
    U["User Browser (React 19 + Vite)"] -->|"JWT Auth, Notes, Audio, AI Tools, Action Items"| API["FastAPI Backend (:8000)"]
    API -->|"SQLAlchemy CRUD + JSONB + pgvector Search"| DB[("PostgreSQL 16 + pgvector (:5433)")]
    API -->|"Save / Stream Audio"| FS["Local Audio Storage (backend/storage/audio)"]
    API -->|"LLM Generation / RAG / Embeddings"| AOAI["Azure OpenAI (gpt-4.1-mini & text-embedding-3-large)"]
    API -->|"Text Translation"| TR["Azure AI Translator v3.0"]
    API -->|"Neural Speech Synthesis"| TTS["Azure AI Speech TTS"]
    W["Transcription Worker (Python)"] -->|"Claim Jobs (SKIP LOCKED) & Lease Recovery"| DB
    W -->|"Read Source / Clean Temp WAV"| FS
    W -->|"Transcode 16kHz Mono WAV"| FF["FFmpeg / FFprobe"]
    FF -->|"WAV Audio"| STT["Azure AI Speech STT"]
    STT -->|"Segments & Full Text"| W
    W -->|"Auto-Index Transcript Chunks"| AOAI
    W -->|"Persist Transcript & Embeddings"| DB
```

---

## 5. Database Structure

Tavya currently manages **9 PostgreSQL tables** across **9 Alembic revisions** (`13d0192e2e1e` through `6e04918be66b`):

- **`users`**: Account credentials (`name`, unique `email`, Argon2 `password_hash`, `created_at`). Cascades deletes to owned notes, recordings, tags, and action items.
- **`recordings`**: Audio metadata (`user_id`, `title`, `file_path`, `duration >= 0`, `source IN ('uploaded', 'recorded', 'tts')`, `created_at`).
- **`transcriptions`**: One-to-one with `recordings` (`ON DELETE CASCADE`); stores `status`, `requested_language`, `language`, `error_message`, `retry_count`, `full_text`, `processing_started_at`, and `completed_at`.
- **`transcript_segments`**: Belongs to `transcriptions` (`ON DELETE CASCADE`); ordered segments enforcing `start_sec >= 0` and `end_sec >= start_sec`.
- **`notes`**: Belongs to `users` (`ON DELETE CASCADE`) with optional `recording_id` (`ON DELETE SET NULL`), `title`, `content`, `content_type` (`normal`, `ai_notes`, `ai_summary`, `ai_rewrite`, `ai_translation`, `ai_questions`, `ai_flashcards`), `JSONB structured_content`, and `is_favourite`.
- **`tags` & `note_tags`**: User-owned tags enforcing unique `(user_id, normalized_name)` paired with the `note_tags` join table (`ON DELETE CASCADE`).
- **`knowledge_chunks`**: Vector index rows (`user_id`, optional `note_id` OR `transcript_segment_id` enforced by `ck_knowledge_chunks_single_source`, `chunk_index`, `content`, `Vector(3072)` `embedding`).
- **`action_items`**: Persistent tasks (`user_id`, `task`, `assignee`, `deadline`, `priority IN ('high', 'medium', 'low')`, `status IN ('pending', 'completed')`, `source_quote`, `note_id` OR `recording_id` enforced by `ck_action_items_single_source`, optional `start_sec` / `end_sec`, `created_at`).

```mermaid
erDiagram
    USERS ||--o{ NOTES : "owns"
    USERS ||--o{ RECORDINGS : "owns"
    USERS ||--o{ TAGS : "owns"
    USERS ||--o{ ACTION_ITEMS : "owns"
    USERS ||--o{ KNOWLEDGE_CHUNKS : "owns"
    RECORDINGS ||--o| TRANSCRIPTIONS : "has one"
    RECORDINGS ||--o{ NOTES : "source (SET NULL)"
    RECORDINGS ||--o{ ACTION_ITEMS : "source (CASCADE)"
    NOTES ||--o{ ACTION_ITEMS : "source (CASCADE)"
    NOTES }o--o{ TAGS : "note_tags"
    NOTES ||--o{ KNOWLEDGE_CHUNKS : "indexed chunks"
    TRANSCRIPTIONS ||--o{ TRANSCRIPT_SEGMENTS : "contains"
    TRANSCRIPT_SEGMENTS ||--o{ KNOWLEDGE_CHUNKS : "indexed chunks"
```

---

## 6. API Documentation

All endpoints except `/health`, `/auth/register`, and `/auth/login` require `Authorization: Bearer <access_token>`.

### Health & Authentication
| Method | Path | Description | Auth |
| --- | --- | --- | --- |
| `GET` | `/health` | Service health check | No |
| `POST` | `/auth/register` | Register account (normalizes email, `409` on duplicate) | No |
| `POST` | `/auth/login` | `OAuth2PasswordRequestForm` login returning Bearer JWT | No |
| `GET` | `/auth/me` | Return authenticated user profile | Yes |

### Notes & Tags
| Method | Path | Description | Auth |
| --- | --- | --- | --- |
| `POST` | `/notes/` | Create normal or structured AI note (`recording_id`, `content_type`, `structured_content`), auto-indexes | Yes |
| `GET` | `/notes/` | List user notes (optional query params: `q`, `favourite`) | Yes |
| `GET` | `/notes/{note_id}` | Fetch one user-owned note | Yes |
| `PATCH` | `/notes/{note_id}` | Update `title`, `content`, `is_favourite`, or structured fields; re-indexes note | Yes |
| `DELETE` | `/notes/{note_id}` | Delete a user note (cascades `knowledge_chunks` & `action_items`) | Yes |
| `PUT` | `/notes/{note_id}/tags` | Replace all tags assigned to a note | Yes |
| `POST` | `/tags/` | Create a tag (unique per normalized `NFC + casefold` name) | Yes |
| `GET` | `/tags/` | List user tags ordered alphabetically | Yes |
| `PATCH` | `/tags/{tag_id}` | Rename a tag | Yes |
| `DELETE` | `/tags/{tag_id}` | Delete a tag | Yes |

### Recordings & Transcriptions
| Method | Path | Description | Auth |
| --- | --- | --- | --- |
| `POST` | `/recordings/upload` | Upload `.mp3`, `.wav`, `.m4a`, or `.webm` (`multipart/form-data`) | Yes |
| `GET` | `/recordings/` | List user recordings (newest first) | Yes |
| `GET` | `/recordings/{recording_id}/audio` | Stream stored audio file (with path containment checks) | Yes |
| `PATCH` | `/recordings/{recording_id}` | Rename a recording | Yes |
| `DELETE` | `/recordings/{recording_id}` | Delete recording metadata, transcript, and audio file | Yes |
| `POST` | `/recordings/{recording_id}/transcribe` | Queue `pending` transcription job (`202 Accepted`) | Yes |
| `GET` | `/recordings/{recording_id}/transcription` | Get status, `full_text`, detected language, and `segments` | Yes |
| `POST` | `/recordings/{recording_id}/transcription/retry` | Retry a `failed` transcription (up to 3 retries) | Yes |
| `POST` | `/recordings/{recording_id}/notes` | Create a recording-linked note from `"full"` or `"selected"` segments | Yes |
| `PATCH` | `/recordings/{recording_id}/transcription/segments/{segment_id}` | Update segment text, rebuild `full_text`, and re-index transcript | Yes |
| `GET` | `/recordings/{recording_id}/transcription/export` | Export `full_text` as UTF-8 `.txt` (`PlainTextResponse`) | Yes |
| `POST` | `/recordings/{recording_id}/transcription/summary` | Generate AI summary, key points, and action items (`en`/`hi`/`gu`) | Yes |
| `POST` | `/recordings/{recording_id}/transcription/ai-notes` | Generate AI Notes (`detailed`/`meeting`/`study`, `en`/`hi`/`gu`) | Yes |

### Text-to-Speech & Translation
| Method | Path | Description | Auth |
| --- | --- | --- | --- |
| `GET` | `/tts/voices` | List supported Azure Neural TTS voices (`en-IN`, `hi-IN`, `gu-IN`) | Yes |
| `POST` | `/tts/synthesize` | Translate (if needed), synthesize MP3, and save as a `Recording` (`source="tts"`) | Yes |
| `POST` | `/translation/translate` | Translate up to 5,000 characters between `en`, `hi`, and `gu` | Yes |

### Search, AI Workspace, Ask My Recordings (RAG), & Action Items
| Method | Path | Description | Auth |
| --- | --- | --- | --- |
| `GET` | `/search/segments` | Paginated keyword search (`q`, `page`, `page_size`) across completed transcript segments | Yes |
| `GET` | `/search/semantic` | `pgvector` semantic similarity search (`q`, `limit`) across user notes & transcripts | Yes |
| `POST` | `/ai-workspace/generate` | Unified endpoint for `notes`, `summary`, `rewrite`, `translation`, `questions`, `flashcards` | Yes |
| `POST` | `/ask` | RAG Q&A grounded in retrieved chunks with timestamped source citations | Yes |
| `POST` | `/action-items/extract` | Extract action items from pasted text (up to 15,000 chars) | Yes |
| `POST` | `/action-items/extract/note/{note_id}` | Extract action items linked to a saved note | Yes |
| `POST` | `/action-items/extract/recording/{recording_id}` | Extract action items with `start_sec`/`end_sec` from a completed recording | Yes |
| `POST` | `/action-items/save` | Persist an action item (`note_id` XOR `recording_id` required) | Yes |
| `GET` | `/action-items` | List saved action items for the authenticated user (newest first) | Yes |
| `PATCH` | `/action-items/{action_item_id}` | Update saved action item status (`"pending"` or `"completed"`) | Yes |
| `DELETE` | `/action-items/{action_item_id}` | Delete a saved action item (`204 No Content`) | Yes |

---

## 7. Project Setup

> **Repository layout:** Application code, `docker-compose.yml`, and root `.env.example` live inside the `voicenote/` directory of this repository.

### Prerequisites
- **Python:** 3.13+
- **Node.js & npm:** Node.js 24+ (tested with `v24.18.0` and `npm 11.16.0`)
- **Docker Desktop:** With Docker Compose v2 (`docker compose`)
- **FFmpeg & FFprobe:** Installed on `PATH` (or configured via `FFMPEG_BINARY` / `FFPROBE_BINARY`)
- **Azure Resources:**
  - Azure AI Speech (STT & Neural TTS)
  - Azure AI Translator (text translation & translation-aware TTS)
  - Azure OpenAI (`gpt-4.1-mini` chat deployment & `text-embedding-3-large` embedding deployment)

### 1. Clone the repository
```powershell
git clone https://github.com/hirvak/VoiceNote.git
cd VoiceNote\voicenote
```

### 2. Configure root environment & start PostgreSQL (`pgvector`)
Create the named Docker volume once on a fresh installation, copy `.env.example` to `.env`, set `POSTGRES_PASSWORD`, and start PostgreSQL:

```powershell
docker volume create voicenote_pgdata
Copy-Item .env.example .env
# Edit .env to set POSTGRES_PASSWORD
docker compose up -d
```

This starts `voicenote_db` (`pgvector/pgvector:pg16`) exposing PostgreSQL on host port `5433`.

### 3. Backend virtual environment, dependencies & migrations
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
pip install -r requirements-dev.txt
```

> **Reproducibility note (`pgvector`):** The `pgvector` Python package (used by `KnowledgeChunk` and Alembic migrations) is currently installed in the active backend environment, **but is missing from `backend/requirements.txt`**. Until it is pinned in `requirements.txt`, fresh environments must install `pgvector` separately after `pip install -r requirements.txt` before running `alembic upgrade head`.

Copy `backend/.env.example` to `backend/.env`, populate your secrets (`DATABASE_URL`, `SECRET_KEY`, and Azure credentials), then run Alembic migrations:

```powershell
python -m alembic upgrade head
```

### 4. Start the FastAPI backend
From `voicenote\backend` (with `.venv` activated):
```powershell
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

### 5. Start the background transcription worker
In a second terminal from `voicenote\backend` (with `.venv` activated):
```powershell
.\.venv\Scripts\Activate.ps1
python -m app.worker.transcription_worker
```

### 6. Install and start the React frontend
In a third terminal from `voicenote\frontend`:
```powershell
Copy-Item .env.example .env
npm install
npm run dev
```

### 7. Open the application & API docs
- **Frontend UI:** `http://localhost:5173`
- **Backend API:** `http://localhost:8000`
- **Swagger UI:** `http://localhost:8000/docs`
- **Health Check:** `http://localhost:8000/health`

---

## 8. Environment Variables

> Never commit real `.env` files, passwords, keys, or JWT secrets. `.gitignore` excludes `.env` and `.env.*` while preserving `.env.example` templates.

### Root Docker Compose (`voicenote/.env` — from `.env.example`)
| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `POSTGRES_USER` | No | `voicenote` | PostgreSQL database username |
| `POSTGRES_PASSWORD` | Yes | — | PostgreSQL password (required by `docker-compose.yml`) |
| `POSTGRES_DB` | No | `voicenote` | PostgreSQL database name |

### Backend (`voicenote/backend/.env` — from `backend/.env.example` & `app/core/config.py`)
| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `DATABASE_URL` | Yes | — | SQLAlchemy PostgreSQL connection string (`postgresql+psycopg://...localhost:5433/voicenote`) |
| `SECRET_KEY` | Yes | — | Cryptographic secret key for signing JWT access tokens |
| `ALGORITHM` | No | `HS256` | JWT signing algorithm |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | No | `30` | JWT token lifetime in minutes |
| `AUDIO_STORAGE_DIR` | No | `<backend>/storage/audio` | Local directory for uploaded/TTS audio and `_processing/` WAVs |
| `MAX_AUDIO_SIZE_MB` | No | `50` | Maximum audio upload size in MB |
| `MAX_AUDIO_DURATION_SECONDS` | No | `7200` | Maximum allowed audio duration in seconds (2 hours) |
| `FFMPEG_BINARY` | No | `ffmpeg` | Path or executable name for FFmpeg |
| `FFPROBE_BINARY` | No | `ffprobe` | Path or executable name for FFprobe |
| `WORKER_POLL_INTERVAL_SECONDS` | No | `3` | Polling interval in seconds for the transcription worker |
| `WORKER_STALE_JOB_SECONDS` | No | `900` | Processing lease timeout before stale job recovery reclaims a job |
| `WORKER_RECOVERY_INTERVAL_SECONDS` | No | `60` | Interval in seconds between periodic stale-job recovery sweeps |
| `AZURE_SPEECH_KEY` | Yes (STT/TTS) | `None` | Azure AI Speech subscription key |
| `AZURE_SPEECH_REGION` | Yes (STT/TTS) | `None` | Azure AI Speech service region |
| `AZURE_TRANSLATOR_KEY` | Yes (Translation/TTS) | `None` | Azure AI Translator subscription key |
| `AZURE_TRANSLATOR_ENDPOINT` | No | `https://api.cognitive.microsofttranslator.com` | Azure AI Translator API endpoint |
| `AZURE_TRANSLATOR_REGION` | Optional | `None` | Azure AI Translator region header (for regional resources) |
| `AZURE_OPENAI_API_KEY` | Yes (AI/RAG/Embeddings) | `None` | Azure OpenAI API key |
| `AZURE_OPENAI_ENDPOINT` | Yes (AI/RAG/Embeddings) | `None` | Azure OpenAI resource endpoint (`https://<resource>.openai.azure.com`) |
| `AZURE_OPENAI_CHAT_DEPLOYMENT` | No | `gpt-4.1-mini` | Chat deployment name for AI Workspace, AI Notes/Summaries, RAG, & Action Items |
| `AZURE_OPENAI_EMBEDDING_DEPLOYMENT` | No | `text-embedding-3-large` | Embedding deployment name (must produce 3072-dimensional vectors) |
| `AZURE_OPENAI_TIMEOUT_SECONDS` | No | `60` | Request timeout in seconds for Azure OpenAI SDK calls |

### Frontend (`voicenote/frontend/.env` — from `frontend/.env.example`)
| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `VITE_API_BASE_URL` | No | `http://localhost:8000` | Base URL for Axios requests (`apiClient`) |

---

## 9. Testing

### Backend Test Setup & Execution
The backend pytest suite ([`conftest.py`](backend/tests/conftest.py)) enforces strict database isolation:
- Requires `TEST_DATABASE_URL` pointing **exclusively** to `voicenote_test` (refuses to start if missing or pointed at `voicenote`).
- Clears Azure credentials in test setup and blocks accidental external Azure Speech/Translator calls by default.

Run against an existing migrated `voicenote_test` database (from `voicenote/backend`):
```powershell
$env:TEST_DATABASE_URL = "postgresql+psycopg://voicenote:<your-db-password>@localhost:5433/voicenote_test"
.\.venv\Scripts\python.exe -m pytest tests/ -v
```

### Frontend Build
From `voicenote/frontend`:
```powershell
npm run build
```

### Verified Test & Build Results
- **Backend pytest (`.\.venv\Scripts\python.exe -m pytest tests/ -q` against `voicenote_test`):**
  - **288 passed, 1 skipped, 0 failed** (`55.21s`, 20 test modules).
  - The single skipped test (`tests/test_transcription_worker.py::test_w22_process_transcription_rejects_symlink_escape`) skips cleanly on Windows without Developer/admin symlink privileges (`WinError 1314`).
- **Frontend production build (`npm run build` in `voicenote/frontend`):**
  - **Passed** (`vite v6.4.6`, `1742 modules transformed`, `✓ built in 4.84s`, exit code `0`).
- **Live integration & verification notes:**
  - All 6 AI Workspace tools + structured `JSONB` saved note rendering/editing/search/favourites/TTS were verified in Chromium against a live FastAPI + PostgreSQL backend prior to adding Action Items.
  - Action Items endpoints (`extract`, `extract/note/{id}`, `save`, `GET`, `PATCH`, `DELETE`) and `ai-workspace/generate` were verified directly via live HTTP calls against FastAPI + `voicenote_test`; interactive Action Items UI browser verification was paused at user takeover and remains partially tested in the live browser.
  - Dedicated frontend unit test runner (`vitest`) is not currently configured in `frontend/package.json`.

---

## 10. Repository Structure

```text
VoiceNote/
└── voicenote/
    ├── .env.example                     # Docker Compose PostgreSQL environment template
    ├── .gitattributes
    ├── .gitignore
    ├── README.md
    ├── docker-compose.yml               # pgvector/pgvector:pg16 container (port 5433:5432, external volume voicenote_pgdata)
    ├── backend/
    │   ├── .env.example                 # Backend secrets & config template
    │   ├── alembic.ini
    │   ├── pytest.ini
    │   ├── requirements.txt
    │   ├── requirements-dev.txt
    │   ├── alembic/
    │   │   ├── env.py
    │   │   └── versions/                # 9 migrations (users/notes -> recordings -> transcriptions -> leases -> recording link -> tags -> structured notes -> knowledge_chunks -> action_items)
    │   ├── app/
    │   │   ├── db.py                    # SQLAlchemy engine & SessionLocal
    │   │   ├── dependencies.py          # OAuth2Bearer & get_current_user
    │   │   ├── main.py                  # FastAPI app, CORS, router registration
    │   │   ├── core/                    # config.py, constants.py, security.py
    │   │   ├── models/                  # user, note, recording, transcription, transcript_segment, tag, knowledge_chunk, action_item
    │   │   ├── routers/                 # auth, notes, tags, recordings, transcriptions, tts, translation, search, ai_workspace, rag, action_items
    │   │   ├── schemas/                 # Pydantic request/response schemas for all routers
    │   │   ├── services/                # audio_processing, storage, azure_speech, azure_tts, azure_translation, azure_openai, ai_errors, ai_notes, ai_summary, ai_rewrite, ai_question, ai_flashcard, ai_workspace, embedding, knowledge, rag, action_item
    │   │   └── worker/
    │   │       └── transcription_worker.py
    │   └── tests/                       # 20 pytest integration & service test files + conftest.py
    └── frontend/
        ├── .env.example                 # VITE_API_BASE_URL template
        ├── index.html
        ├── package.json
        ├── vite.config.js
        └── src/
            ├── App.jsx
            ├── main.jsx
            ├── api/                     # client, auth, notes, tags, recordings, transcriptions, tts, search, aiWorkspace, actionItems
            ├── components/
            │   ├── ai/                  # ActionItemMeta, ExtractedActionItemsList, SavedActionItemsSection, AiWorkspaceResult, AiStructuredNoteView, AiSummaryDisplay, AiQuestionsInteractive, AiFlashcardsInteractive, FormattedAiText
            │   ├── dashboard/           # DashboardHeader, StatsCard, QuickActions, RecentNotes, FavouriteNotes, DashboardEmptyState
            │   ├── layout/              # AppShell, AuthSplitLayout, BrandMark, MobileDrawer, Sidebar, Topbar
            │   ├── notes/               # NoteCard, NoteToolbar, NoteForm, NoteTagsSelector, TagBadgeList, FavouriteButton, ManageTagsModal, DeleteNoteModal
            │   ├── recorder/            # AudioPreviewCard, RecorderControls, SaveRecordingCard, WaveformVisualizer
            │   ├── transcription/       # TranscriptionPanel, TranscriptSegments, TranscriptSearchResults, SaveTranscriptNoteModal, AiNotesModal, AiSummaryModal
            │   └── ui/                  # Badge, Button, EmptyState, Input, Modal, Skeleton, Toast
            ├── context/                 # AuthContext.jsx
            ├── hooks/                   # useAudioRecorder, useDebounce, useTagsCatalog, useTranscription
            ├── lib/                     # aiFormatting.js, audio.js, formatDate.js
            ├── pages/                   # Dashboard, Login, Register, Notes, NoteCreate, NoteDetail, NoteEdit, AudioRecorder, AudioLibrary, RecordingDetail, TextToSpeech, AiWorkspace, Stage2WorkspacePages, NotFound, DesignSystemPreview
            ├── routes/                  # AppRoutes.jsx, ProtectedRoute.jsx, PublicOnlyRoute.jsx
            └── styles/                  # index.css (Studio Paper light & dark tokens)
```

---

## 11. Security and Limitations

### Implemented Security Controls
- **Password & Token Security:** Passwords hashed with Argon2 (`argon2-cffi`); short-lived HS256 JWT tokens (`ACCESS_TOKEN_EXPIRE_MINUTES = 30`) checked on all protected routes.
- **Strict User Isolation:** Every note, tag, recording, transcript, segment, knowledge chunk, semantic search query, RAG query, and action item filters by `user_id == current_user.id` and returns `404` for unauthorized IDs.
- **Upload & Filesystem Containment:** Extension whitelist (`.mp3`, `.wav`, `.m4a`, `.webm`), streaming upload caps, FFprobe duration/stream inspection, UUID filenames, and `.resolve().is_relative_to(...)` path checks in both recording playback and the transcription worker.
- **Prompt Injection & Error Hygiene:** AI prompts delimit untrusted user transcripts/content (`<transcript>`, `<source_material>`, `<source_text>`); Azure provider exceptions map to generic HTTP `502`/`503`/`504` responses without leaking internal keys or raw SDK traces; worker errors are sanitized before DB persistence; recognized transcript plaintext is not logged by `azure_speech_service.py`.

### Current Known Limitations & Remaining Hardening
- **Phase 9 Remaining Frontend UI:** Backend `GET /search/semantic` and `POST /ask` (with timestamped citations) are complete, but dedicated frontend interfaces for Semantic Search and Ask My Recordings chat are still pending.
- **Reproducibility Issue (`pgvector` Missing from `requirements.txt`):** `pgvector` is installed in the existing backend `.venv` and imported by `app/models/knowledge_chunk.py` and Alembic migration `0b2ed959b641`, but is **not listed in `backend/requirements.txt`**. Fresh environments installing solely from `requirements.txt` will fail at import/migration time unless `pgvector` is installed explicitly.
- **Phase 8 Remaining Hardening Work:**
  - **Worker lease heartbeat/recovery improvements:** The worker uses a fixed 900-second stale-job lease without mid-job heartbeat renewal; long-running jobs or rapid worker crash detection would benefit from periodic lease heartbeats.
  - **Automated frontend testing:** `frontend/package.json` runs `vite build`, with no automated Vitest or Playwright test suite committed to the repository.
  - **Configurable production CORS:** `backend/app/main.py` hardcodes `allow_origins=["http://localhost:5173"]` rather than reading allowed origins from environment settings.
  - **Backup automation and restore verification:** Automated scheduled backups (`pg_dump`) and tested restore verification procedures are not yet configured.
- **Notes Search & Pagination Gaps:** `GET /notes/` returns all matching user notes without pagination, and `GET /notes/?q=` does not escape SQL `LIKE` wildcards (`%`, `_`, `\`), unlike `GET /search/segments`.
- **No `LICENSE` File:** No license file is currently present in the repository.

---

## 12. Roadmap

- **Phases 1–7.5 (Core Workspace, Audio, Transcription, Recorder, TTS, Search/Tags, Translation):** **Completed** (Backend + Frontend).
- **Phase 8 (Configuration, Backend Testing & Worker Reliability):** **Partially Completed**
  - *Completed:* Env templates, Docker Compose external volume setup, isolated PostgreSQL `voicenote_test` suite (`288 passed, 1 skipped`), lease-aware recovery, 3-phase short-lived sessions, lease fencing, path containment, and error sanitization.
  - *Remaining:* Worker lease heartbeat/recovery improvements, automated frontend testing, configurable production CORS, and backup automation & restore verification.
- **Phase 9 (AI Knowledge Workspace):** **Partially Completed**
  - *Completed:* AI Workspace (6 tools), Structured `JSONB` Saved Notes, Recording AI Notes & Summary modals, Action Items (extract, save, list, status update, delete across backend & frontend), and backend `pgvector` auto-indexing, `GET /search/semantic`, and `POST /ask` RAG APIs.
  - *Remaining:* Dedicated frontend **Semantic Search UI** and **Ask My Recordings chat UI** (including interactive citation navigation).
- **Phase 10 — Advanced Audio & Multilingual Enhancements:** **Upcoming**
  - Code-mixed speech evaluation.
  - Long audio processing.
  - Segment-aligned translation.
  - SRT/VTT export.
  - Speaker diarization.
- **Phase 11 — Deployment & Operations:** **Upcoming**
  - Production environment hardening, containerization for API/worker/frontend, reverse proxy/HTTPS, pinning `pgvector` in `requirements.txt`, configurable CORS, CI/CD pipelines, monitoring, and backup automation & restore verification.
