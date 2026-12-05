# VoiceNote

**A writing-first speech productivity workspace combining audio recording, Azure AI Speech transcription, and structured note-taking.**

---

## Table of Contents

- [About the Project](#about-the-project)
- [Features](#features)
- [Technology Stack](#technology-stack)
- [System Architecture](#system-architecture)
- [Project Folder Structure](#project-folder-structure)
- [Prerequisites](#prerequisites)
- [Installation and Setup](#installation-and-setup)
- [Environment Variables](#environment-variables)
- [Running the Application](#running-the-application)
- [API Documentation](#api-documentation)
- [Database Design](#database-design)
- [Background Processing](#background-processing)
- [Audio Processing and Speech Recognition](#audio-processing-and-speech-recognition)
- [Screenshots](#screenshots)
- [Testing](#testing)
- [Security Considerations](#security-considerations)
- [Current Development Status](#current-development-status)
- [Future Improvements](#future-improvements)
- [License](#license)

---

## About the Project

VoiceNote brings audio recordings, timestamped speech-to-text transcripts, and personal notes into a single full-stack workspace. Instead of switching between voice recorders, external transcription tools, and separate note apps, users can upload audio, review synchronized transcripts, refine wording inline, and turn full transcripts or key excerpts directly into editable notes.

**Problem it solves:** Spoken thoughts, lectures, and meetings are hard to scan and revise as raw audio files. VoiceNote bridges raw audio and structured writing by indexing speech into clickable, editable timestamped segments tied directly to user notes.

**Primary users and use cases:**
- **Students and researchers** recording or uploading lectures and converting key sections into study notes.
- **Writers and developers** capturing spoken drafts in English, Hindi, or Gujarati and refining them into plain-text notes.
- **Professionals** reviewing meeting audio, jumping straight to specific moments by clicking transcript timestamps, and exporting clean `.txt` transcripts.

---

## Features

### Authentication
- User registration (`POST /auth/register`) with email normalization and duplicate-email detection (`409 Conflict`).
- OAuth2 form-based login (`POST /auth/login`) issuing Bearer JWTs.
- Automatic session validation on startup (`GET /auth/me`), protected routes, public-only auth routes, and automatic logout on `401 Unauthorized`.

### Audio Management
- **Audio Library (`/library`):** Upload `.mp3`, `.wav`, `.m4a`, and `.webm` files (up to 50 MB and 7,200 seconds by default), list recordings, rename titles, and permanently delete recordings and files on disk.
- **Authenticated Audio Playback (`/recordings/:id`):** Fetches audio streams via Bearer-authenticated requests (`GET /recordings/{id}/audio` as a `Blob`) with play, pause, and seek controls.
- **Browser Audio Recorder (`/record`):** In-browser microphone recording (`MediaRecorder` + Web Audio waveform visualization) with pause, resume, stop, playback preview, and local file download.

### Speech-to-Text
- Asynchronous transcription pipeline powered by **Azure AI Speech** and a dedicated Python background worker.
- Automatic open-range language detection (`language: null`) or manual language selection (`en-IN`, `hi-IN`, `gu-IN`).
- Timestamped transcript segments (`start_sec`, `end_sec`, `text`) persisted in PostgreSQL.
- Resilience against worker failures with manual retry (`POST /recordings/{id}/transcription/retry`, up to 3 retries after the initial attempt).
- Frontend polling every 3 seconds when a job is `pending` or `processing`, pausing when the browser tab is hidden and resuming on page refresh.

### Notes Management
- Create, read, update (`PATCH` partial updates), and permanently delete plain-text notes (`/notes`, `/notes/new`, `/notes/:id`, `/notes/:id/edit`).
- Star/unstar favourite notes and filter by **All Notes** or **Favourites**.
- Server-backed case-insensitive search (`q`) across note titles and content.
- Dashboard (`/`) displaying live totals (**Total Notes**, **Favourite Notes**, **Notes Created Today**), quick actions, 5 most recent notes, and a favourites preview.
- Create editable notes directly from a **complete transcript** or **selected transcript segments**, automatically linked to the source recording via `recording_id`.

### Transcript Integration & Theme
- **Click-to-seek:** Clicking any transcript segment seeks the audio player to `start_sec` and starts playback without reloading the audio stream.
- **Active segment highlighting:** Tracks `timeupdate` to highlight the currently playing segment and smoothly scroll it into view when off-screen.
- **Multi-segment selection:** Independent checkboxes to select/deselect segments and save only those highlights as a note.
- **Inline transcript editing:** Edit individual segment text (`PATCH /recordings/{id}/transcription/segments/{segment_id}`), preserving original timestamps while rebuilding `full_text` on the backend.
- **TXT export:** Download the latest transcript as a UTF-8 `.txt` file (`GET /recordings/{id}/transcription/export`).
- **Studio Paper design system:** Light (default) and Dark theme toggle in Settings stored in `localStorage`.

---

## Technology Stack

### Backend

| Technology | Version / Package | Role |
| --- | --- | --- |
| Python | `3.13.5` | Backend & worker runtime |
| FastAPI | `fastapi==0.165.1` | REST API framework |
| PostgreSQL | `postgres:16` | Relational database |
| SQLAlchemy | `SQLAlchemy==2.1.9` | ORM & database session management |
| Alembic | `alembic==1.20.1` | Schema migrations |
| Pydantic | `pydantic==2.14.4`, `pydantic-settings==2.16.4` | Request/response validation & settings |
| PyJWT | `PyJWT==2.15.1` | HS256 JWT creation & verification |
| Argon2 | `argon2-cffi==25.1.0` | Password hashing & verification |
| Azure AI Speech SDK | `azure-cognitiveservices-speech` | Continuous speech recognition & language detection |

### Audio Processing

| Tool | Role |
| --- | --- |
| `ffprobe` | Inspects audio streams, codecs, and durations (with packet-timestamp fallback for WebM) |
| `ffmpeg` | Converts uploaded audio to 16 kHz, mono, 16-bit PCM WAV for Azure Speech |

### Frontend

| Technology | Version / Package | Role |
| --- | --- | --- |
| React | `react@^19.0.0` | UI library |
| Vite | `vite@^6.2.0` (`6.4.6`) | Dev server & production bundler |
| JavaScript | ES Modules | Frontend application language |
| Tailwind CSS | `tailwindcss@^4.0.9`, `@tailwindcss/vite@^4.0.9` | Utility styling & Studio Paper CSS theme tokens |
| React Router | `react-router-dom@^7.1.5` | Client-side routing & protected/public-only guards |
| Axios | `axios@^1.7.9` | HTTP client with Bearer JWT & 401 interceptors |
| Lucide React | `lucide-react@^0.475.0` | Iconography |

### Infrastructure

| Tool | Role |
| --- | --- |
| Docker / Docker Compose | Runs the `postgres:16` database container (`voicenote_db`) |

---

## System Architecture

VoiceNote separates HTTP request handling from long-running FFmpeg conversion and Azure AI Speech calls using a PostgreSQL-backed job queue:

1. **User uploads audio** from the React frontend (`POST /recordings/upload`).
2. **FastAPI validates and stores the audio** on local disk (`storage/audio/<user_id>/`), inspects duration with `ffprobe`, and creates a `Recording` row in PostgreSQL.
3. **User triggers transcription** (`POST /recordings/{id}/transcribe`), inserting a `pending` `Transcription` row in PostgreSQL and returning `202 Accepted` immediately.
4. **The Python background worker** polls PostgreSQL every 3 seconds, atomically claims one pending job using `FOR UPDATE SKIP LOCKED`, and sets `status = "processing"`.
5. **FFmpeg preprocesses the audio** into a temporary 16 kHz mono 16-bit PCM `.wav` file inside `storage/audio/_processing/`.
6. **Azure AI Speech** transcribes the WAV stream (with open-range auto-detect or the requested locale) and returns recognized segments and detected language.
7. **PostgreSQL stores the results** (`full_text`, `language`, `TranscriptSegment` rows, `completed_at`, and `status = "completed"`), and the worker removes the temporary WAV file.
8. **The React frontend** polls `GET /recordings/{id}/transcription` every 3 seconds until completion, then enables segment click-to-seek, inline segment editing, note creation, and TXT export.

```mermaid
flowchart LR
    U["User Browser (React + Vite)"] -->|"JWT Auth, Uploads, Notes, Polling"| API["FastAPI Backend (:8000)"]
    API -->|"Read / Write Records & Jobs"| DB[("PostgreSQL 16 (:5433)")]
    API -->|"Save & Stream Audio"| FS["Local Audio Storage (storage/audio)"]
    W["Transcription Worker (Python)"] -->|"Claim Pending Job (SKIP LOCKED)"| DB
    W -->|"Read Source Audio"| FS
    W -->|"Convert to 16kHz Mono WAV"| FF["FFmpeg / FFprobe"]
    FF -->|"WAV File"| AZ["Azure AI Speech SDK"]
    AZ -->|"Transcript & Segments"| W
    W -->|"Persist Transcript & Status"| DB
```

---

## Project Folder Structure

```text
VoiceNote/
├── .gitignore
├── docker-compose.yml               # PostgreSQL 16 service (host port 5433 -> 5432)
├── README.md
└── voicenote/
    ├── .gitignore
    ├── backend/
    │   ├── .env                     # Local secrets (gitignored, not committed)
    │   ├── alembic.ini
    │   ├── requirements.txt
    │   ├── alembic/
    │   │   ├── env.py
    │   │   └── versions/            # 5 Alembic schema migrations
    │   ├── app/
    │   │   ├── db.py                # SQLAlchemy engine & SessionLocal
    │   │   ├── dependencies.py      # OAuth2 Bearer & get_current_user
    │   │   ├── main.py              # FastAPI app, CORS, router registration
    │   │   ├── core/
    │   │   │   ├── config.py        # Pydantic Settings
    │   │   │   └── security.py      # Argon2 hashing & PyJWT helpers
    │   │   ├── models/              # User, Note, Recording, Transcription, TranscriptSegment
    │   │   ├── routers/             # auth.py, notes.py, recordings.py, transcriptions.py
    │   │   ├── schemas/             # Pydantic request/response schemas
    │   │   ├── services/            # audio_processing.py, azure_speech_service.py, storage_service.py
    │   │   └── worker/
    │   │       └── transcription_worker.py
    │   ├── storage/                 # Local audio storage (gitignored)
    │   └── tests/
    └── frontend/
        ├── .env.example             # VITE_API_BASE_URL template
        ├── index.html               # Fraunces, Inter & JetBrains Mono fonts + theme bootstrap
        ├── package.json
        ├── vite.config.js
        └── src/
            ├── App.jsx
            ├── main.jsx
            ├── api/                 # client.js, auth.js, notes.js, recordings.js, transcriptions.js
            ├── components/
            │   ├── dashboard/       # DashboardHeader, StatsCard, QuickActions, RecentNotes, FavouriteNotes, DashboardEmptyState
            │   ├── layout/          # AppShell, AuthSplitLayout, Sidebar, Topbar, MobileDrawer, BrandMark
            │   ├── notes/           # NoteCard, NoteToolbar, NoteForm, FavouriteButton, DeleteNoteModal
            │   ├── recorder/        # WaveformVisualizer, RecorderControls, AudioPreviewCard
            │   ├── transcription/   # TranscriptionPanel, TranscriptSegments, SaveTranscriptNoteModal
            │   └── ui/              # Button, Input, Modal, Badge, Toast, Skeleton, EmptyState
            ├── context/
            │   └── AuthContext.jsx
            ├── hooks/               # useAudioRecorder.js, useDebounce.js, useTranscription.js
            ├── lib/                 # audio.js, formatDate.js
            ├── pages/               # Login, Register, Dashboard, Notes, NoteCreate, NoteDetail, NoteEdit, AudioRecorder, AudioLibrary, RecordingDetail, Stage2WorkspacePages, NotFound, DesignSystemPreview
            ├── routes/              # AppRoutes.jsx, ProtectedRoute.jsx, PublicOnlyRoute.jsx
            └── styles/
                └── index.css        # Studio Paper light & dark CSS tokens + Tailwind v4
```

---

## Prerequisites

- **Python:** 3.13+ (tested with `3.13.5`)
- **Node.js & npm:** Node.js 24+ (tested with `v24.18.0` and `npm 11.16.0`)
- **Docker Desktop:** With Docker Compose v2 (`docker compose`)
- **FFmpeg & FFprobe:** Installed and available on `PATH` (or configured via `FFMPEG_BINARY` / `FFPROBE_BINARY`)
- **Azure AI Speech resource:** An Azure Speech subscription key and region (`AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION`)

---

## Installation and Setup

> **Note on repository layout:** `docker-compose.yml` sits at the repository root (`VoiceNote/`), while the application source code lives inside `VoiceNote/voicenote/` (`backend/` and `frontend/`).

### 1. Clone the repository

```powershell
git clone https://github.com/hirvak/VoiceNote.git
cd VoiceNote
```

### 2. Start PostgreSQL with Docker Compose

From the repository root (`VoiceNote/`):

```powershell
docker compose up -d
```

This starts the `voicenote_db` (`postgres:16`) container with PostgreSQL listening on host port `5433`.

### 3. Backend setup

```powershell
cd voicenote\backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

Create `voicenote/backend/.env` using the variables listed in [Environment Variables](#environment-variables), then apply Alembic migrations and start FastAPI:

```powershell
alembic upgrade head
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

### 4. Background worker setup

In a new terminal (from `voicenote\backend` with `.venv` activated):

```powershell
.\.venv\Scripts\Activate.ps1
python -m app.worker.transcription_worker
```

### 5. Frontend setup

In a new terminal (from `voicenote\frontend`):

```powershell
cd voicenote\frontend
Copy-Item .env.example .env
npm install
npm run dev
```

---

## Environment Variables

> Never commit real `.env` files or credentials. Both `.gitignore` files exclude `.env` and `.env.*` (while keeping `!.env.example`).

### Backend (`voicenote/backend/.env`)

Defined in `voicenote/backend/app/core/config.py`:

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `DATABASE_URL` | Yes | — | PostgreSQL SQLAlchemy URL (for Docker Compose: `postgresql+psycopg://<user>:<password>@localhost:5433/<db>`) |
| `SECRET_KEY` | Yes | — | Cryptographic secret key used to sign JWT tokens |
| `ALGORITHM` | No | `HS256` | JWT signing algorithm |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | No | `30` | JWT expiration duration in minutes |
| `AUDIO_STORAGE_DIR` | No | `storage/audio` (under `backend/`) | Directory where uploaded user audio and `_processing/` WAVs are stored |
| `MAX_AUDIO_SIZE_MB` | No | `50` | Maximum allowed audio upload size in MB |
| `MAX_AUDIO_DURATION_SECONDS` | No | `7200` | Maximum allowed audio duration in seconds (2 hours) |
| `FFMPEG_BINARY` | No | `ffmpeg` | Path or binary name for FFmpeg |
| `FFPROBE_BINARY` | No | `ffprobe` | Path or binary name for FFprobe |
| `AZURE_SPEECH_KEY` | Yes (for transcription) | `None` | Azure AI Speech subscription key |
| `AZURE_SPEECH_REGION` | Yes (for transcription) | `None` | Azure AI Speech service region (for example, `centralindia` or `eastus`) |

### Frontend (`voicenote/frontend/.env`)

Defined in `voicenote/frontend/.env.example` and `voicenote/frontend/src/api/client.js`:

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `VITE_API_BASE_URL` | No | `http://localhost:8000` | Base URL of the FastAPI backend |

### Docker Compose (`docker-compose.yml`)

The root `docker-compose.yml` configures `POSTGRES_USER`, `POSTGRES_PASSWORD`, and `POSTGRES_DB` on port `5433:5432` with persistent volume `pgdata`. Inspect `docker-compose.yml` before running in shared or production environments and update credentials as needed.

---

## Running the Application

Open four PowerShell terminals:

- **Terminal 1 — Database** (from `VoiceNote/`):
  ```powershell
  docker compose up -d
  ```
- **Terminal 2 — FastAPI Backend** (from `VoiceNote/voicenote/backend`):
  ```powershell
  .\.venv\Scripts\Activate.ps1
  uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
  ```
- **Terminal 3 — Transcription Worker** (from `VoiceNote/voicenote/backend`):
  ```powershell
  .\.venv\Scripts\Activate.ps1
  python -m app.worker.transcription_worker
  ```
- **Terminal 4 — React Frontend** (from `VoiceNote/voicenote/frontend`):
  ```powershell
  npm run dev
  ```

Local URLs:
- **Frontend:** `http://localhost:5173`
- **Backend API:** `http://localhost:8000`
- **Swagger UI:** `http://localhost:8000/docs`
- **Health Check:** `http://localhost:8000/health`

---

## API Documentation

All protected endpoints require an `Authorization: Bearer <access_token>` header.

### Health & Authentication

| Method | Path | Purpose | Auth Required |
| --- | --- | --- | --- |
| `GET` | `/health` | Service health check | No |
| `POST` | `/auth/register` | Register a new user account | No |
| `POST` | `/auth/login` | Authenticate via `OAuth2PasswordRequestForm` and issue JWT | No |
| `GET` | `/auth/me` | Return the authenticated user's profile | Yes |

### Notes

| Method | Path | Purpose | Auth Required |
| --- | --- | --- | --- |
| `POST` | `/notes/` | Create a new plain-text note | Yes |
| `GET` | `/notes/` | List notes (optional query params: `q`, `favourite`) | Yes |
| `GET` | `/notes/{note_id}` | Retrieve a single note owned by the user | Yes |
| `PATCH` | `/notes/{note_id}` | Partially update `title`, `content`, or `is_favourite` | Yes |
| `DELETE` | `/notes/{note_id}` | Permanently delete a note | Yes |

### Recordings

| Method | Path | Purpose | Auth Required |
| --- | --- | --- | --- |
| `POST` | `/recordings/upload` | Upload `.mp3`, `.wav`, `.m4a`, or `.webm` (`multipart/form-data`) | Yes |
| `GET` | `/recordings/` | List recordings belonging to the authenticated user | Yes |
| `GET` | `/recordings/{recording_id}/audio` | Stream/download the raw audio file | Yes |
| `PATCH` | `/recordings/{recording_id}` | Rename a recording's `title` | Yes |
| `DELETE` | `/recordings/{recording_id}` | Delete recording metadata, transcript, and disk file | Yes |

### Transcriptions

| Method | Path | Purpose | Auth Required |
| --- | --- | --- | --- |
| `POST` | `/recordings/{recording_id}/transcribe` | Queue a `pending` transcription job (`202 Accepted`) | Yes |
| `GET` | `/recordings/{recording_id}/transcription` | Fetch transcription status, `full_text`, and `segments` | Yes |
| `POST` | `/recordings/{recording_id}/transcription/retry` | Retry a `failed` transcription job (max 3 retries) | Yes |
| `POST` | `/recordings/{recording_id}/notes` | Create a note from `"full"` transcript or `"selected"` segments | Yes |
| `PATCH` | `/recordings/{recording_id}/transcription/segments/{segment_id}` | Update one segment's text and rebuild `full_text` | Yes |
| `GET` | `/recordings/{recording_id}/transcription/export` | Export completed `full_text` as UTF-8 `.txt` (`PlainTextResponse`) | Yes |

### Request and Response Examples

**Register (`POST /auth/register`)**
```json
// Request
{
  "name": "Alex Morgan",
  "email": "alex@example.com",
  "password": "strongpassword123"
}

// Response (201 Created)
{
  "id": 1,
  "name": "Alex Morgan",
  "email": "alex@example.com",
  "created_at": "2026-12-05T10:00:00Z"
}
```

**Login (`POST /auth/login` — `application/x-www-form-urlencoded`)**
```text
username=alex@example.com&password=strongpassword123
```
```json
// Response (200 OK)
{
  "access_token": "<jwt_token>",
  "token_type": "bearer"
}
```

**Upload Recording (`POST /recordings/upload` — `multipart/form-data` field `file`)**
```json
// Response (201 Created)
{
  "id": 10,
  "title": "meeting_clip",
  "duration": 18.42,
  "source": "uploaded",
  "created_at": "2026-12-05T10:05:00Z"
}
```

**Start Transcription (`POST /recordings/{recording_id}/transcribe`)**
```json
// Request (null enables automatic language detection)
{
  "language": null
}

// Response (202 Accepted)
{
  "id": 7,
  "recording_id": 10,
  "requested_language": null,
  "language": null,
  "status": "pending",
  "error_message": null,
  "retry_count": 0,
  "full_text": null,
  "created_at": "2026-12-05T10:05:12Z",
  "completed_at": null,
  "segments": []
}
```

**Get Transcription (`GET /recordings/{recording_id}/transcription`)**
```json
// Response (200 OK)
{
  "id": 7,
  "recording_id": 10,
  "requested_language": null,
  "language": "en-US",
  "status": "completed",
  "error_message": null,
  "retry_count": 0,
  "full_text": "Hello, welcome to VoiceNote. Today we are discussing architecture.",
  "created_at": "2026-12-05T10:05:12Z",
  "completed_at": "2026-12-05T10:05:24Z",
  "segments": [
    {
      "id": 19,
      "start_sec": 0.2,
      "end_sec": 1.6,
      "text": "Hello, welcome to VoiceNote."
    },
    {
      "id": 20,
      "start_sec": 2.2,
      "end_sec": 5.4,
      "text": "Today we are discussing architecture."
    }
  ]
}
```

**Retry Transcription (`POST /recordings/{recording_id}/transcription/retry`)**
```json
// Response (202 Accepted)
{
  "id": 7,
  "recording_id": 10,
  "requested_language": null,
  "language": null,
  "status": "pending",
  "error_message": null,
  "retry_count": 1,
  "full_text": null,
  "created_at": "2026-12-05T10:05:12Z",
  "completed_at": null,
  "segments": []
}
```

**Create Note from Full Transcript (`POST /recordings/{recording_id}/notes`)**
```json
// Request
{
  "mode": "full",
  "title": "Meeting Notes"
}
```

**Create Note from Selected Segments (`POST /recordings/{recording_id}/notes`)**
```json
// Request
{
  "mode": "selected",
  "title": "Important Discussion",
  "segment_ids": [19, 20]
}

// Response (201 Created)
{
  "id": 42,
  "user_id": 1,
  "recording_id": 10,
  "title": "Important Discussion",
  "content": "Hello, welcome to VoiceNote.\n\nToday we are discussing architecture.",
  "is_favourite": false,
  "created_at": "2026-12-05T10:06:00Z",
  "updated_at": "2026-12-05T10:06:00Z"
}
```

**Edit Transcript Segment (`PATCH /recordings/{recording_id}/transcription/segments/{segment_id}`)**
```json
// Request
{
  "text": "Hello, welcome to VoiceNote Phase 4."
}

// Response (200 OK)
{
  "id": 19,
  "start_sec": 0.2,
  "end_sec": 1.6,
  "text": "Hello, welcome to VoiceNote Phase 4."
}
```

**Export Transcript (`GET /recordings/{recording_id}/transcription/export`)**
- Returns `200 OK` with `Content-Type: text/plain; charset=utf-8` and `Content-Disposition: attachment; filename="<title>_transcript.txt"`.

---

## Database Design

VoiceNote uses five PostgreSQL tables managed via SQLAlchemy and Alembic:

- **`User` (`users`)**: Owns `Note` rows (`cascade="all, delete-orphan"`) and `Recording` rows (`cascade="all, delete-orphan"`).
- **`Recording` (`recordings`)**: Belongs to a `User` (`ON DELETE CASCADE`), enforces `duration >= 0` and `source IN ('uploaded', 'recorded', 'tts')`, has a one-to-one relationship with `Transcription` (`cascade="all, delete-orphan"`), and a one-to-many relationship with `Note`.
- **`Transcription` (`transcriptions`)**: Linked one-to-one to `Recording` via unique `recording_id` (`ON DELETE CASCADE`), tracks `status`, `requested_language`, `language`, `retry_count`, `error_message`, `full_text`, `processing_started_at`, and `completed_at`.
- **`TranscriptSegment` (`transcript_segments`)**: Belongs to a `Transcription` (`ON DELETE CASCADE`), ordered by `start_sec`, enforcing `start_sec >= 0` and `end_sec >= start_sec`.
- **`Note` (`notes`)**: Belongs to a `User` (`ON DELETE CASCADE`) and optionally references a `Recording` (`recording_id`, `ON DELETE SET NULL`) so deleting a recording preserves notes created from its transcript.

```mermaid
erDiagram
    USERS ||--o{ NOTES : "owns"
    USERS ||--o{ RECORDINGS : "owns"
    RECORDINGS ||--o| TRANSCRIPTIONS : "has one"
    RECORDINGS ||--o{ NOTES : "source for (SET NULL)"
    TRANSCRIPTIONS ||--o{ TRANSCRIPT_SEGMENTS : "contains"

    USERS {
        int id PK
        string name
        string email UK
        string password_hash
        datetime created_at
    }

    RECORDINGS {
        int id PK
        int user_id FK
        string title
        string file_path
        float duration
        string source
        datetime created_at
    }

    TRANSCRIPTIONS {
        int id PK
        int recording_id FK
        string requested_language
        string language
        string status
        text error_message
        int retry_count
        text full_text
        datetime created_at
        datetime processing_started_at
        datetime completed_at
    }

    TRANSCRIPT_SEGMENTS {
        int id PK
        int transcription_id FK
        float start_sec
        float end_sec
        text text
    }

    NOTES {
        int id PK
        int user_id FK
        int recording_id FK
        string title
        text content
        bool is_favourite
        datetime created_at
        datetime updated_at
    }
```

---

## Background Processing

Speech recognition and FFmpeg transcoding can take seconds to minutes depending on recording length. Running them in a separate worker process keeps FastAPI endpoints responsive (`POST /recordings/{id}/transcribe` returns `202 Accepted` immediately).

- **Job claiming:** `claim_next_job()` queries the oldest `pending` transcription using `.with_for_update(skip_locked=True)`, transitions `status` to `"processing"`, sets `processing_started_at`, and commits before processing begins.
- **Crash recovery:** On startup, `recover_interrupted_jobs()` resets any jobs left in `"processing"` back to `"pending"` so they are retried automatically.
- **Failure and retry lifecycle:** If FFmpeg or Azure Speech raises an error, the worker rolls back the transaction, sets `status = "failed"`, and stores up to 2,000 characters of `error_message`. Users can retry up to `MAX_RETRIES = 3` times (`POST /recordings/{id}/transcription/retry`), which clears prior segments, increments `retry_count`, resets `status = "pending"`, and clears `error_message`, `full_text`, `completed_at`, and `processing_started_at`.
- **Persistence:** On success, the worker writes `full_text`, `language`, `status = "completed"`, `completed_at`, and all `TranscriptSegment` rows, then deletes the temporary WAV file in `finally`.

---

## Audio Processing and Speech Recognition

- **Accepted upload extensions:** `.mp3`, `.wav`, `.m4a`, and `.webm` (`ALLOWED_EXTENSIONS` in `recordings.py`).
- **Duration & stream inspection (`ffprobe`):** Inspects container and audio-stream duration; for browser-generated WebM files lacking container duration headers, falls back to calculating duration from packet `pts_time` and `duration_time` timestamps. Rejects files with no audio stream, duration `<= 0`, or duration exceeding `MAX_AUDIO_DURATION_SECONDS` (`7200`s).
- **WAV preprocessing (`ffmpeg`):** Converts source audio into temporary 16 kHz, mono (`-ac 1`), 16-bit PCM WAV (`-c:a pcm_s16le`) with video stripped (`-vn`), under a 300-second subprocess timeout.
- **Azure AI Speech (`azure_speech_service.py`):**
  - Uses continuous speech recognition (`start_continuous_recognition_async`) with a 300-second timeout.
  - Supports manual locales (`SUPPORTED_LANGUAGES = ["en-IN", "hi-IN", "gu-IN"]`) or open-range multilingual automatic detection (`AutoDetectSourceLanguageConfig()` with no candidate list restriction when `language=None`), plus `PostRefinement` post-processing.
  - Converts Azure offsets and durations from 100-nanosecond ticks (`TICKS_PER_SECOND = 10_000_000`) into `start_sec` and `end_sec` in seconds (rounded to 3 decimal places).

---

## Screenshots

> Add captured screenshots to a `docs/screenshots/` folder and update the paths below before publishing.

| Screen | Description |
| --- | --- |
| **Login & Registration** | Split-screen Studio Paper authentication view with light/dark theme toggle |
| **Dashboard** | Note statistics, quick actions, recent notes, and favourites preview |
| **Audio Library** | Upload interface and recording cards with rename/delete actions |
| **Recording Detail & Audio Player** | Two-column layout pairing authenticated audio playback with synchronized transcript controls |
| **Transcript Segment Editor** | Inline segment text editing, multi-segment selection, and note export modals |
| **Notes Workspace** | Searchable grid/list notes view, favourites filter, and plain-text editor |

---

## Testing

- **Production build (`npm run build`):** Verified cleanly with Vite (`vite build`), producing the production bundle in `voicenote/frontend/dist/` with zero errors.
- **Backend unit tests (`voicenote/backend/tests/`):** Currently contains no automated `pytest` test files.
- **Live end-to-end & API verification:** Verified via automated headless Playwright runs against the running FastAPI backend, PostgreSQL 16 database, FFmpeg/FFprobe, and `transcription_worker` across all stages:
  - **Authentication (Stage 2):** Registration (`201`, `409` duplicate, `422` validation), form-encoded login (`200`, `401`), `GET /auth/me` startup rehydration, expired/invalid token redirect, protected/public-only route guards, logout, Browser Back protection, light/dark toggle, and `375px` mobile layout.
  - **Dashboard & Notes (Stages 3A–3B):** Zero-notes and populated dashboard metrics, user-specific data isolation across two accounts, create/view/edit/delete notes, partial `PATCH` payloads, title/content search, favourite toggling, loading skeletons, and `500` error + retry recovery.
  - **Browser Audio Recorder (Stage 4A):** `getUserMedia` grant/deny states, `MediaRecorder` start/pause/resume/stop, playback, `.webm` download, `URL.revokeObjectURL` cleanup, `MediaStreamTrack.stop` on unmount, and MIME fallback.
  - **Transcription & Phase 4 Integration:** Audio upload, authenticated `Blob` playback, `pending` → `processing` → `completed` polling (including reload resumption and `failed` + retry), English/Hindi/Gujarati rendering, click-to-seek, active segment highlight, multi-segment selection, saving full and selected transcripts as notes, inline segment editing preserving timestamps, `.txt` export, and `375px` mobile responsiveness.

---

## Security Considerations

- **Password hashing:** Passwords are hashed and verified with Argon2 (`argon2-cffi`).
- **JWT authentication:** Short-lived HS256 bearer tokens (`ACCESS_TOKEN_EXPIRE_MINUTES = 30`) validated via `OAuth2PasswordBearer` and `get_current_user`.
- **Ownership isolation:** Every note, recording, audio stream, transcription, and segment endpoint queries with `user_id == current_user.id` and returns `404` when a resource does not exist or belongs to another user.
- **Authenticated media streaming:** The frontend fetches audio streams and `.txt` exports via Axios with the `Authorization: Bearer` header (`responseType: 'blob'`) rather than placing tokens in URLs.
- **Upload & path safety:** Uploads enforce allowed extensions (`.mp3`, `.wav`, `.m4a`, `.webm`), non-empty streaming size caps (`MAX_AUDIO_SIZE_MB`), `ffprobe` audio-stream and duration validation, UUID filenames, and `.resolve().is_relative_to(storage_root)` path-traversal checks.
- **Secret management:** `.env` files and `backend/storage/` are ignored by `.gitignore`.

---

## Current Development Status

- **Phase 0 & Phase 1 (Auth, Dashboard, Notes CRUD):** Implemented and verified.
- **Phase 2 (Audio Upload, Library, Playback, Rename/Delete, Browser Recorder):** Implemented and verified.
- **Phase 3 (Background Transcription Worker, Azure Speech Integration, Polling UI):** Implemented and verified.
- **Phase 4 (Click-to-Seek, Active Segment Highlight, Selection, Full/Selected Note Creation, Segment Editing, TXT Export):** Implemented and verified.
- **Sidebar Placeholder Tools:** `Text to Speech` and `Speech to Text` entries remain disabled with `Soon` badges until their backend phases are built.

---

## Future Improvements

The following items are planned ideas and are **not yet implemented**:

- **Text-to-Speech (TTS):** Synthesizing written notes into spoken audio (e.g., Piper or Azure TTS).
- **Direct Upload from Browser Recorder:** Uploading recordings captured on `/record` directly into the `/library` backend storage.
- **Automated Backend Test Suite:** Adding `pytest` integration tests inside `voicenote/backend/tests/`.
- **CORS Header Exposure:** Adding `expose_headers=["Content-Disposition"]` to `CORSMiddleware` in `backend/app/main.py` so browsers can read server-generated export filenames directly across origins.
- **Pagination:** Server-side pagination on `GET /notes/` and `GET /recordings/`.

---

## License

No `LICENSE` file is currently included in this repository. All rights remain reserved by the author unless a license is added.
