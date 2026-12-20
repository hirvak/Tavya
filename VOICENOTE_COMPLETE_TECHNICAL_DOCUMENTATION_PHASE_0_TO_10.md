# Tavya (formerly VoiceNote) — Complete Technical Documentation (Phase 0 to Phase 10)

> **Product Identity:** **Tavya** — *Text. Audio. Voice. You. Ask.*
> **Baseline:** Historical Phase 0–10 baseline at `7e42b95` updated through commit `7ca6df1` (`master`), covering the Phase 0–10 architecture, frontend interactivity & Deep Teal Studio UI, Role-Based Access Control (RBAC) & Admin Audit Logs (`a541ad7`), Tavya rebrand & multilingual Continuous LID STT fix (`bc390a6`), and BYOK Azure OpenAI, Background Re-Indexing & AI Provider Access Gating (`7ca6df1`).
> **Scope:** Strictly verified against actual source code, Alembic migrations, configuration templates, test modules, and Git history inside `voicenote/`. All secrets, API keys, passwords, JWT signing keys, and real `.env` values are intentionally omitted. *(Note: Internal repository directories, container/database names `voicenote` / `voicenote_test`, `.env` keys, and browser storage keys remain unchanged for compatibility.)*

---

## Table of Contents

- [1. Project Overview & Verified Technology Stack](#1-project-overview--verified-technology-stack)
- [2. Phase-by-Phase Evolution (Phase 0 to Phase 10)](#2-phase-by-phase-evolution-phase-0-to-phase-10)
  - [Phase History & Git Reconstruction Note](#phase-history--git-reconstruction-note)
  - [Phase 0 — Foundation, Studio Paper Design System & Shell](#phase-0--foundation-studio-paper-design-system--shell)
  - [Phase 1 — Authentication & Core Notes Management](#phase-1--authentication--core-notes-management)
  - [Phase 2 — Audio Upload, FFprobe Validation & Recording Library](#phase-2--audio-upload-ffprobe-validation--recording-library)
  - [Phase 3 — Asynchronous Transcription Pipeline & Worker](#phase-3--asynchronous-transcription-pipeline--worker)
  - [Phase 4 — Timestamped Segments, Editing & Transcript-to-Notes](#phase-4--timestamped-segments-editing--transcript-to-notes)
  - [Phase 5 — In-Browser Audio Recorder](#phase-5--in-browser-audio-recorder)
  - [Phase 6 — Azure Neural Text-to-Speech (TTS)](#phase-6--azure-neural-text-to-speech-tts)
  - [Phase 7 — Transcript Segment Search, User Tags & Favourites](#phase-7--transcript-segment-search-user-tags--favourites)
  - [Phase 7.5 — Multilingual Translation](#phase-75--multilingual-translation)
  - [Phase 8 — Environment Hygiene, Pytest Isolation & Worker Hardening](#phase-8--environment-hygiene-pytest-isolation--worker-hardening)
  - [Phase 9 — AI Knowledge Workspace, Action Items, pgvector & RAG](#phase-9--ai-knowledge-workspace-action-items-pgvector--rag)
  - [Phase 10 — Advanced Audio & Multilingual Workflows](#phase-10--advanced-audio--multilingual-workflows)
- [3. Engineering & Technical Concepts Deep Dive](#3-engineering--technical-concepts-deep-dive)
- [4. Complete System Architecture & Pipelines](#4-complete-system-architecture--pipelines)
- [5. Complete Feature Matrix & API Reference](#5-complete-feature-matrix--api-reference)
- [6. Database Design & Entity-Relationship Architecture](#6-database-design--entity-relationship-architecture)
- [7. Testing, Verification & Current Project Health](#7-testing-verification--current-project-health)
- [8. Phase 11 Preparation — Deployment & RBAC Analysis](#8-phase-11-preparation--deployment--rbac-analysis)
- [9. Assumptions, Unknowns & Documentation Verification Log](#9-assumptions-unknowns--documentation-verification-log)

---

## 1. Project Overview & Verified Technology Stack

**Tavya** (originally developed as **VoiceNote** — *Text. Audio. Voice. You. Ask.*) is a full-stack speech productivity and AI knowledge management application. It combines audio capture/upload, asynchronous chunked speech-to-text with optional speaker diarization and code-mixed recognition, multilingual segment translation, subtitle export, neural text-to-speech, structured AI study/productivity tools, persistent action-item tracking, semantic vector retrieval with citation-grounded RAG Q&A, and an RBAC Admin Console with immutable audit logs.

### Complete Verified Technology Stack

| Layer | Technologies & Pinned Versions | Role in Tavya |
| --- | --- | --- |
| **Frontend Runtime** | React `19.0.0`, React DOM `19.0.0`, Vite `6.2.0` (`6.4.6`), `@vitejs/plugin-react` `4.3.4` | Single-page application, dev server (`localhost:5173`), production bundler |
| **Frontend UI & Styling** | Tailwind CSS `4.0.9` (`@tailwindcss/vite`), Lucide React `0.475.0` | **Deep Teal Studio** (default) & **Paper** dual-palette light/dark UI, custom Tavya SVG mark/splash/favicon, strict `Fraunces` / `Inter` / `JetBrains Mono` type roles (`npm run lint:type`) |
| **Frontend Routing & HTTP** | React Router `7.1.5`, Axios `1.7.9` | Role-aware protected/admin/public-only routes, Bearer JWT attachment, `401` / deactivated-account `403` interceptors, Blob downloads |
| **Backend Framework** | Python `3.13`, FastAPI `0.165.1`, Uvicorn `0.55.0`, `python-multipart` `0.0.34` | REST APIs (13 domain routers + `/health`), dependency injection (`get_current_user`, `require_admin`), file streaming/uploads |
| **ORM, Migrations & Settings** | SQLAlchemy `2.1.9`, Alembic `1.20.1`, Pydantic `2.14.4`, `pydantic-settings` `2.16.4`, `email-validator` `2.4.0`, `python-dotenv` `1.2.4` | Typed ORM models (12 models across 13 tables), 17 PostgreSQL migrations, strict request/response schemas |
| **Database & Vector Extension** | PostgreSQL 16 (`pgvector/pgvector:pg16` Docker image), `psycopg` `3.3.9` / `psycopg-binary` `3.3.9`, `pgvector` Python package *(missing from `requirements.txt`)* | Relational storage, `JSONB` structured AI notes & audit details, `Vector(3072)` cosine similarity, background re-index job queue |
| **AI & LLM / Embeddings** | Azure OpenAI via `openai` SDK `2.54.0` (`gpt-4.1-mini`, `text-embedding-3-large`) | AI Notes, Summaries, Rewriting, Questions, Flashcards, Action Items, RAG Q&A, 3,072-dim Embeddings *(governed per-user by provider selection & verified BYOK)* |
| **Speech Services** | `azure-cognitiveservices-speech` `1.53.1` | Single-locale STT (`en-IN`, `hi-IN`, `gu-IN`), Universal v2 Continuous LID (auto-detect & code-mixed `hi-en`/`gu-en`), `ConversationTranscriber` diarization, Neural MP3 TTS *(server-managed)* |
| **Translation Service** | Azure AI Translator REST API `v3.0` (`urllib.request`) | Single/batched translation (`en`, `hi`, `gu`) + cached segment translation *(server-managed)* |
| **Audio Tooling** | System `ffmpeg` and `ffprobe` binaries | Stream/packet metadata validation, 16 kHz mono 16-bit PCM WAV transcoding, fixed-duration chunk splitting |
| **Authentication & Security** | `PyJWT` `2.15.1` (`HS256`), `argon2-cffi` `25.1.0`, `cryptography` `51.0.1`, FastAPI `OAuth2PasswordBearer` | Argon2 password hashing, HS256 JWTs, `USER`/`ADMIN` RBAC enforcement, AES-256-GCM BYOK encryption, SSRF validation, immutable audit logging |
| **Testing** | `pytest` `9.2.0`, `httpx` `0.29.0`, `watchfiles` `1.3.0`, Node `scripts/lint-type.js` | Isolated `voicenote_test` PostgreSQL integration suite + mocked Azure/FFmpeg unit tests + frontend typography lint |

---

## 2. Phase-by-Phase Evolution (Phase 0 to Phase 10)

### Phase History & Git Reconstruction Note

Git history in `voicenote/` reconstructs Phases 0–10 up to baseline commit `7e42b95` (documented at `b821719`), followed by five major implementation milestones up to `bc390a6`:
- **Phases 0–4** were committed together in the initial baseline commit `afa2ea2` (`feat: complete VoiceNote phases 0-4`). Individual Phase 0, 1, 2, 3, and 4 sub-commits are not separated in Git history, though the Alembic migration sequence (`13d0192e2e1e` -> `473dbcc16c8e` -> `8a1b860429f8` -> `aefe6eefe24b` -> `92dc63b82671`), `Stage2WorkspacePages.jsx`, and `DesignSystemPreview.jsx` clearly document the incremental stages.
- **Phases 5 and 6** were committed across `afa2ea2` (initial recorder hook/UI scaffolding), `d6bcddf` (initial `README.md`), and `5935062` (`Complete multilingual translation and TTS integration`), which bundled the completed Phase 5 upload-from-recorder workflow, Phase 6 Neural TTS, and initial Phase 7.5 standalone translation.
- **Phases 7, 8, 9, and 10** are preserved with dedicated feature, hardening, test, and bug-fix commits (`db78762` through `7e42b95`).
- **Post-Phase-10 Enhancements (`881c43a` -> `bc390a6`):** Interactive frontend Stages 1–6 (`a080181`), Deep Teal Studio / Paper dual-palette UI & strict typography system (`b5be967`), Role-Based Access Control (RBAC), Admin Console & Immutable Audit Logs (`a541ad7`), and the Tavya Rebrand + Multilingual Continuous LID STT Fix (`bc390a6`).

---

### Phase 0 — Foundation, Studio Paper Design System & Shell

1. **Objective:** Establish the full-stack project skeleton, FastAPI application entry point, SQLAlchemy database engine, and a cohesive editorial UI system ("Studio Paper") before implementing feature workflows.
2. **Requirements:** Configure Tailwind CSS v4 tokens (light and dark mode), reusable accessible UI primitives (`Button`, `Input`, `Badge`, `Modal`, `Toast`, `Skeleton`, `EmptyState`), navigation shell (`AppShell`, `Sidebar`, `Topbar`, `MobileDrawer`), and `/health` readiness endpoint.
3. **Features:**
   - Warm editorial light theme (`#FAF7F2` paper, `#FFFFFF` surface, `#C8401F` terracotta accent) and matching dark theme (`#14110E` paper, `#1C1814` surface, `#E8603A` accent) persisted in `localStorage` under `voicenote_theme`.
   - Font stacks: `Fraunces` (headings), `Inter` + Devanagari/Gujarati fallbacks (body), `JetBrains Mono` (timestamps and metadata).
   - Responsive `Sidebar` + `MobileDrawer` + `Topbar` search shell and dev-only `/dev/theme` showcase.
   - FastAPI `GET /health` endpoint and CORS middleware for `http://localhost:5173`.
4. **Technical Implementation:** `voicenote/frontend/index.html` applies `[data-theme="dark"]` synchronously prior to React mount to prevent theme flash. `styles/index.css` declares Tailwind v4 `@theme` CSS custom properties and `prefers-reduced-motion` safeguards.
5. **Backend Implementation:** `backend/app/main.py` (`app`, `CORSMiddleware`, `health_check`), `backend/app/db.py` (`engine`, `SessionLocal`, `Base`, `get_db`), `backend/app/core/config.py` (`Settings`).
6. **Frontend Implementation:** `src/App.jsx`, `src/main.jsx`, `src/styles/index.css`, `src/components/layout/*`, `src/components/ui/*`, `src/pages/DesignSystemPreview.jsx`, `src/pages/Stage2WorkspacePages.jsx` (`SettingsPlaceholder`, plus unused `DashboardPlaceholder` and `NotesPlaceholder`).
7. **Database Changes:** None (SQLAlchemy `DeclarativeBase` configured in `app/db.py`, Alembic initialized in `backend/alembic/`).
8. **External Services & Libraries:** FastAPI, SQLAlchemy, React 19, Vite 6, Tailwind CSS v4, Lucide React, Google Fonts CDN.
9. **API Workflow:** `GET /health` -> `200 OK` returning `{"status": "healthy"}` with no database query or authentication.
10. **Testing:** `backend/tests/test_health.py` (added in Phase 8) verifies `GET /health` returns `200` and `POST /health` returns `405`. Frontend `/dev/theme` exists only under `import.meta.env.DEV`.
11. **Dependencies:** Root foundation for all subsequent phases.
12. **Limitations:** `Stage2WorkspacePages.jsx` still contains legacy unused placeholder components (`DashboardPlaceholder`, `NotesPlaceholder`), and `/settings` mounts `SettingsPlaceholder` (read-only profile/theme/logout only).

---

### Phase 1 — Authentication & Core Notes Management

1. **Objective:** Provide multi-user account registration, stateless JWT authentication, and per-user Note CRUD with Dashboard statistics.
2. **Requirements:** Secure password hashing (Argon2), normalized email uniqueness, OAuth2 password flow login, session hydration on refresh, global `401` handling, and strict user ownership isolation on all notes.
3. **Features:** Register (`/register`), Login (`/login`), current-user hydration (`/auth/me`), Notes list with keyword query (`q`) and `favourite` filter, Note create/view/edit/delete, favourite toggle, and Dashboard counters (`Total Notes`, `Favourite Notes`, `Notes Created Today`).
4. **Technical Implementation:** Passwords are hashed and verified with `argon2.PasswordHasher`. Login signs HS256 JWTs (`{"sub": str(user_id), "exp": ...}`). Protected routes depend on `get_current_user`, which validates the Bearer token and reloads the `User` row. Frontend `AuthContext` validates any stored `voicenote_access_token` via `/auth/me` and clears session state on `401` via Axios response interceptor (`api/client.js`).
5. **Backend Implementation:** `app/core/security.py`, `app/dependencies.py`, `app/models/user.py`, `app/models/note.py`, `app/schemas/user.py`, `app/schemas/auth.py`, `app/schemas/note.py`, `app/routers/auth.py`, `app/routers/notes.py`.
6. **Frontend Implementation:** `src/api/client.js`, `src/api/auth.js`, `src/api/notes.js`, `src/context/AuthContext.jsx`, `src/routes/{AppRoutes,ProtectedRoute,PublicOnlyRoute}.jsx`, `src/pages/{Login,Register,Dashboard,Notes,NoteCreate,NoteDetail,NoteEdit}.jsx`, `src/components/dashboard/*`, `src/components/notes/{NoteCard,NoteToolbar,NoteForm,FavouriteButton,DeleteNoteModal}.jsx`.
7. **Database Changes:** Migration `13d0192e2e1e` created `users` and `notes` (`notes.user_id -> users.id ON DELETE CASCADE`).
8. **External Services & Libraries:** `PyJWT==2.15.1`, `argon2-cffi==25.1.0`, `email-validator==2.4.0`.
9. **API Workflow:** `POST /auth/register` (`201`) -> `POST /auth/login` (`OAuth2PasswordRequestForm`, `200 Token`) -> `GET /auth/me` (`200 UserResponse`) -> `/notes/` CRUD with `Authorization: Bearer <token>`.
10. **Testing:** `tests/test_auth.py` (11 tests covering normalization, `409` duplicate, JWT round-trip/expiry, `401` missing/invalid tokens) and `tests/test_notes_and_tags.py` (notes CRUD & ownership isolation).
11. **Dependencies:** Builds on Phase 0 shell/DB; supplies `User`, `get_current_user`, and `Note` to Phases 2–10.
12. **Limitations:** No refresh tokens, password reset flow, email verification, or pagination on `GET /notes/`; `GET /notes/?q=` uses unescaped SQL `ilike` wildcards.

---

### Phase 2 — Audio Upload, FFprobe Validation & Recording Library

1. **Objective:** Let users upload audio files, validate media integrity and duration safely, store audio outside public paths, and stream/manage recordings privately.
2. **Requirements:** Restrict file extensions (`.mp3`, `.wav`, `.m4a`, `.webm`), enforce maximum upload size (50 MB) and duration (7,200 s), prevent path traversal, clean up disk files on failure or deletion, and authenticate audio playback.
3. **Features:** Drag-and-drop / file-picker upload on `/library`, audio duration & codec extraction via `ffprobe` (including WebM packet-timestamp fallback), user-scoped UUID filenames under `storage/audio/<user_id>/`, authenticated Blob audio playback, rename, and delete.
4. **Technical Implementation:** `storage_service.save_audio_file()` streams uploads in 1 MB chunks, enforcing `max_bytes` before running `ffprobe`. `audio_processing.get_audio_metadata()` checks top-level JSON structure, verifies at least one audio stream, parses container or stream duration, and falls back to `-show_packets` (`pts_time`, `duration_time`) for browser WebM files lacking header duration. Playback verifies `resolved_path.is_relative_to(AUDIO_STORAGE_DIR.resolve())`.
5. **Backend Implementation:** `app/models/recording.py`, `app/schemas/recording.py`, `app/services/storage_service.py`, `app/services/audio_processing.py`, `app/routers/recordings.py`.
6. **Frontend Implementation:** `src/api/recordings.js`, `src/lib/audio.js`, `src/pages/AudioLibrary.jsx`, `src/pages/RecordingDetail.jsx`.
7. **Database Changes:** Migration `473dbcc16c8e` created `recordings` (`duration >= 0`, `source IN ('uploaded', 'recorded', 'tts')`, `user_id -> users.id ON DELETE CASCADE`).
8. **External Services & Libraries:** `ffmpeg` / `ffprobe` subprocesses, `python-multipart`.
9. **API Workflow:** `POST /recordings/upload` (`201 RecordingResponse`) -> `GET /recordings/` (`200`) -> `GET /recordings/{id}/audio` (`FileResponse` blob) -> `PATCH /recordings/{id}` -> `DELETE /recordings/{id}`.
10. **Testing:** `tests/test_recordings.py` (11 tests covering validation, FFprobe malformed/array JSON `400`, timeouts, missing binaries, WAV conversion, playback containment, delete cleanup, cross-user `404`).
11. **Dependencies:** Uses Phase 1 authentication and `users` ownership.
12. **Limitations:** Stored locally on disk (`AUDIO_STORAGE_DIR`); horizontal multi-node API/worker deployment requires shared network storage or object storage migration.

---

### Phase 3 — Asynchronous Transcription Pipeline & Worker

1. **Objective:** Transcribe uploaded/recorded audio asynchronously without blocking HTTP API requests, storing full text and timestamped speech segments.
2. **Requirements:** Queue jobs via `202 Accepted`, claim work safely across worker processes, convert arbitrary audio into Azure-compatible PCM WAV, support manual languages (`en-IN`, `hi-IN`, `gu-IN`) and auto-detection, track failures, and cap manual retries (`MAX_RETRIES = 3`).
3. **Features:** Queue transcription (`POST /recordings/{id}/transcribe`), poll status (`GET /recordings/{id}/transcription`), background Python worker (`python -m app.worker.transcription_worker`), manual retry (`POST /recordings/{id}/transcription/retry`), and live 3-second polling UI paused when the browser tab is hidden.
4. **Technical Implementation:** `Transcription` starts in `pending`. The worker claims the oldest pending row via `FOR UPDATE SKIP LOCKED`, transcodes audio via `convert_to_wav()` (`16 kHz, mono, pcm_s16le`), runs `azure_speech_service.transcribe_audio()` (`SpeechRecognizer` continuous session waiting on `threading.Event`), maps Azure 100-nanosecond ticks (`TICKS_PER_SECOND = 10_000_000`) to seconds, and saves `TranscriptSegment` rows.
5. **Backend Implementation:** `app/models/transcription.py`, `app/models/transcript_segment.py`, `app/schemas/transcription.py`, `app/routers/transcriptions.py`, `app/services/azure_speech_service.py`, `app/worker/transcription_worker.py`.
6. **Frontend Implementation:** `src/api/transcriptions.js`, `src/hooks/useTranscription.js`, `src/components/transcription/TranscriptionPanel.jsx`.
7. **Database Changes:** Migration `8a1b860429f8` created `transcriptions` (unique 1-to-1 `recording_id`) and `transcript_segments` (`start_sec >= 0`, `end_sec >= start_sec`); migration `aefe6eefe24b` added `processing_started_at`.
8. **External Services & Libraries:** Azure AI Speech SDK (`azure-cognitiveservices-speech==1.53.1`), `ffmpeg`.
9. **API Workflow:** `POST /recordings/{id}/transcribe` (`202`) -> frontend polls `GET /recordings/{id}/transcription` every 3s -> worker transitions `pending` -> `processing` -> `completed` (or `failed` -> optional `POST .../retry`).
10. **Testing:** `tests/test_azure_speech_service.py`, `tests/test_transcription_worker.py`, `tests/test_transcriptions_api.py`.
11. **Dependencies:** Requires Phase 2 `recordings` and audio files on disk.
12. **Limitations:** Worker runs as a separate process (`python -m app.worker.transcription_worker`), not inside FastAPI lifespan; if no worker process is running, queued jobs stay `pending` (UI warns after 60s).

---

### Phase 4 — Timestamped Segments, Editing & Transcript-to-Notes

1. **Objective:** Turn passive transcripts into interactive, editable workspace documents tightly linked to audio playback and Notes.
2. **Requirements:** Click-to-seek audio playback per segment, active segment highlighting/auto-scroll during playback, inline segment text editing with `full_text` synchronization, `.txt` export, and converting full or selected segments into Notes.
3. **Features:** Interactive `TranscriptSegments` list with `[MM:SS]` timestamps, audio playback cursor matching, multi-segment checkboxes, `SaveTranscriptNoteModal` (`full` or `selected` mode), inline segment editor (`PATCH .../segments/{id}`), and UTF-8 `.txt` export (`GET .../export`).
4. **Technical Implementation:** `RecordingDetail.jsx` computes `activeSegmentId` from the HTML `<audio>` element's `currentTime`. `PATCH .../segments/{id}` validates trimmed text (1–10,000 chars), updates the segment, and rebuilds `transcription.full_text` sorted by `(start_sec, id)`. Creating a note from a transcript links `notes.recording_id` (`ON DELETE SET NULL`).
5. **Backend Implementation:** `app/routers/transcriptions.py` (`create_note_from_transcript`, `update_transcript_segment`, `export_transcription`), `app/schemas/note.py` (`TranscriptNoteCreate`), `app/models/note.py` (`recording_id`).
6. **Frontend Implementation:** `src/components/transcription/TranscriptSegments.jsx`, `src/components/transcription/SaveTranscriptNoteModal.jsx`, `src/pages/RecordingDetail.jsx`, `src/hooks/useTranscription.js`.
7. **Database Changes:** Migration `92dc63b82671` added nullable `notes.recording_id` (`ON DELETE SET NULL`).
8. **External Services & Libraries:** FastAPI `PlainTextResponse`, browser Blob download APIs.
9. **API Workflow:** `PATCH /recordings/{id}/transcription/segments/{seg_id}` (`200 TranscriptSegmentResponse`); `POST /recordings/{id}/notes` (`201 NoteResponse`); `GET /recordings/{id}/transcription/export` (`200 text/plain`).
10. **Testing:** Verified in `tests/test_transcriptions_api.py` (ownership, chronological `full_text` rebuild, selected-segment ordering, export headers).
11. **Dependencies:** Builds directly on Phase 1 Notes and Phase 3 Transcription segments.
12. **Limitations:** Segment start/end timestamps are read-only in the UI (only segment text is editable).

---

### Phase 5 — In-Browser Audio Recorder

1. **Objective:** Allow users to capture voice memos directly inside the browser without external recording software.
2. **Requirements:** Check browser microphone permissions, visualize live audio waveform levels, support pause/resume/stop, validate browser-produced `MediaRecorder` MIME types against backend upload formats, preview playback locally, and upload/save directly to Audio Library.
3. **Features:** `/record` page (`AudioRecorder.jsx`) with Web Audio API (`AnalyserNode`) live waveform visualizer, pause/resume, local file download, **Save to Library**, and **Save & Transcribe**.
4. **Technical Implementation:** `useAudioRecorder.js` requests `navigator.mediaDevices.getUserMedia({ audio: true })`, selects `audio/webm;codecs=opus`, `audio/webm`, or `audio/mp4` via `MediaRecorder.isTypeSupported`, captures blobs, and uploads via `uploadRecording(..., { source: 'recorded' })`. `SaveRecordingCard.jsx` validates non-empty blobs, `<= 50 MB`, and supported extension mapping before upload.
5. **Backend Implementation:** Reuses `POST /recordings/upload` (`source="recorded"` in `routers/recordings.py`) and `POST /recordings/{id}/transcribe`. FFprobe's `_get_duration_from_packets()` handles browser WebM files lacking container header durations.
6. **Frontend Implementation:** `src/hooks/useAudioRecorder.js`, `src/lib/audio.js`, `src/pages/AudioRecorder.jsx`, `src/components/recorder/{AudioPreviewCard,RecorderControls,SaveRecordingCard,WaveformVisualizer}.jsx`.
7. **Database Changes:** None (`recordings.source` already permits `'recorded'` from Phase 2).
8. **External Services & Libraries:** Browser `MediaRecorder` API, Web Audio API (`AudioContext`, `AnalyserNode`), `Permissions` API.
9. **API Workflow:** Client records blob -> `POST /recordings/upload` (`source="recorded"`, `201`) -> optional `POST /recordings/{id}/transcribe` (`202`).
10. **Testing:** Upload & WebM packet duration fallback tested in `tests/test_recordings.py`; frontend recorder components verified via production build (no automated browser microphone suite).
11. **Dependencies:** Builds on Phase 2 Upload (`POST /recordings/upload`) and Phase 3 Transcription (`startTranscription`).
12. **Limitations:** Requires secure context (`HTTPS` or `localhost`) and a browser supporting `MediaRecorder` with a backend-accepted audio container (`webm` or `mp4`/`m4a`).

---

### Phase 6 — Azure Neural Text-to-Speech (TTS)

1. **Objective:** Convert written text or notes into natural spoken MP3 audio saved natively in the user's Audio Library.
2. **Requirements:** Support Indian English (`en-IN`), Hindi (`hi-IN`), and Gujarati (`gu-IN`) Neural voices, automatically translate input text when the source language differs from the chosen voice language, enforce 5,000-character limits, and integrate a shortcut from Notes.
3. **Features:** `/text-to-speech` page (`TextToSpeech.jsx`) with 6 Azure Neural voices (2 per language), optional source-language translation before synthesis, original/translated text preview, MP3 saved as `Recording(source="tts")`, inline playback, download, and **Convert to Speech** button inside `NoteDetail.jsx`.
4. **Technical Implementation:** `POST /tts/synthesize` validates text (`1–5,000` chars) and voice from `SUPPORTED_VOICES`, calls `translate_text()` if needed, calls `azure_tts_service.synthesize_text()` (`SpeechSynthesizer` with `Audio24Khz96KBitRateMonoMp3` into memory via `audio_config=None`), writes MP3 bytes via `storage_service.save_audio_bytes()`, inspects duration via `ffprobe`, and inserts `Recording(source="tts")`. Frontend `stripMarkdownForSpeech()` cleans structured AI notes before prefilling `/text-to-speech`.
5. **Backend Implementation:** `app/services/azure_tts_service.py`, `app/schemas/tts.py`, `app/routers/tts.py`.
6. **Frontend Implementation:** `src/api/tts.js`, `src/pages/TextToSpeech.jsx`, `src/pages/NoteDetail.jsx` (`stripMarkdownForSpeech` from `src/lib/aiFormatting.js`).
7. **Database Changes:** None (`recordings.source` already permits `'tts'`).
8. **External Services & Libraries:** Azure AI Speech SDK (`SpeechSynthesizer`), Azure AI Translator REST v3.0 (via `translate_text`), `ffprobe`.
9. **API Workflow:** `GET /tts/voices` (`200`) -> `POST /tts/synthesize` (`201 TTSSynthesizeResponse`) -> `GET /recordings/{id}/audio` for playback/download.
10. **Testing:** **Gap:** No `test_tts*.py` unit/API tests exist in `backend/tests/`; TTS UI was manually exercised in prior dev checks documented in `README.md`.
11. **Dependencies:** Builds on Phase 2 Recordings/Storage and Phase 7.5 `azure_translation_service`.
12. **Limitations:** `POST /tts/synthesize` maps all non-`ValueError` exceptions broadly to HTTP `502` (`routers/tts.py:181-188`) rather than distinguishing `503`/`504`. Automated TTS unit/API tests are missing.

---

### Phase 7 — Transcript Segment Search, User Tags & Favourites

1. **Objective:** Make growing collections of notes and transcripts searchable, filterable, and jump-navigable.
2. **Requirements:** Cross-recording keyword search across completed transcript segments with safe SQL wildcard escaping, pagination, and deep-link timestamp playback; per-user normalized tags (`NFC + casefold`) with note assignment and filtering; and Note favourites filtering.
3. **Features:**
   - Transcript search bar in `AudioLibrary.jsx` rendering `TranscriptSearchResults.jsx` (highlighted match, recording badge, timestamp range) linking to `/recordings/:id?t=...&segment=...`.
   - Tag CRUD, `ManageTagsModal.jsx`, `NoteTagsSelector.jsx`, tag pills on notes, and tag/favourite/search filtering on `/notes`.
4. **Technical Implementation:** `GET /search/segments` normalizes query strings with `unicodedata.normalize("NFC")`, escapes `\`, `%`, `_`, joins `TranscriptSegment -> Transcription(status="completed") -> Recording(user_id=...)`, and paginates deterministically. Tags normalize names via `NFC + casefold()` and enforce uniqueness per user via `uq_tag_user_normalized_name`.
5. **Backend Implementation:** `app/models/tag.py` (`Tag`, `note_tags`), `app/schemas/tag.py`, `app/schemas/search.py`, `app/routers/tags.py`, `app/routers/search.py`, `app/routers/notes.py` (`PUT /notes/{id}/tags`).
6. **Frontend Implementation:** `src/api/tags.js`, `src/api/search.js`, `src/hooks/useTagsCatalog.js`, `src/components/notes/{ManageTagsModal,NoteTagsSelector,TagBadgeList,NoteToolbar}.jsx`, `src/components/transcription/TranscriptSearchResults.jsx`, `src/pages/{Notes,NoteDetail,NoteCreate,NoteEdit,AudioLibrary,RecordingDetail}.jsx`.
7. **Database Changes:** Migration `1543cf30e0be` added `tags` and `note_tags`.
8. **External Services & Libraries:** PostgreSQL `ILIKE` with explicit escape clause, Python `unicodedata`.
9. **API Workflow:** `GET /search/segments?q=...&page=1&page_size=20` (`200 TranscriptSearchResponse`); `/tags/` CRUD (`201`/`200`); `PUT /notes/{id}/tags` (`200 NoteResponse`).
10. **Testing:** `tests/test_search.py` (6 tests: English/Hindi/Gujarati NFC, completed-only filtering, pagination, wildcard escaping, isolation) and `tests/test_notes_and_tags.py` (tags CRUD, NFC+casefold duplicates, cross-user checks).
11. **Dependencies:** Connects Notes (Phase 1), Transcriptions/Segments (Phase 3–4), and Recording playback deep-links.
12. **Limitations:** Keyword substring search only (semantic search was added later in Phase 9); `GET /notes/?q=` still does not escape `LIKE` wildcards (`%`, `_`, `\`).

---

### Phase 7.5 — Multilingual Translation

1. **Objective:** Provide standalone and service-level text translation between English (`en`), Hindi (`hi`), and Gujarati (`gu`).
2. **Requirements:** Translate up to 5,000 characters, support optional automatic source-language detection, enforce strict error taxonomy (`422` validation, `502` response, `503` unavailable, `504` timeout), and optimize batch requests without external SDK bloat.
3. **Features:** `POST /translation/translate` API, powering TTS translation (Phase 6), the AI Workspace Translation tool (Phase 9), and batched segment translation (Phase 10).
4. **Technical Implementation:** `azure_translation_service.py` calls Azure AI Translator REST v3.0 (`/translate?api-version=3.0&to=...`) using Python's standard `urllib.request.urlopen` with JSON payload and a 30-second timeout. Same-language requests short-circuit with zero network calls. Later hardened with `iter_translation_batches()` (deduplicating identical strings and packing batches up to 25 items / 5,000 chars).
5. **Backend Implementation:** `app/services/azure_translation_service.py`, `app/schemas/translation.py`, `app/routers/translation.py`, `app/services/ai_errors.py`.
6. **Frontend Implementation:** Integrated into `/ai-workspace` (Translation tool in `AiWorkspace.jsx` via `api/aiWorkspace.js`), `/text-to-speech` (`TextToSpeech.jsx`), and later segment translation (`SegmentTranslationSection.jsx`). No separate `/translate` route exists.
7. **Database Changes:** None in Phase 7.5 (`transcript_segment_translations` was added in Phase 10).
8. **External Services & Libraries:** Azure AI Translator REST API v3.0, Python `urllib.request`, `json`.
9. **API Workflow:** `POST /translation/translate` `{ text, target_language, source_language? }` -> `200 TranslationResponse` `{ original_text, translated_text, source_language, target_language }`.
10. **Testing:** `tests/test_azure_translation_service.py` (20 tests covering batching, deduplication, bounds, timeouts, network/OSError mapping, invalid JSON).
11. **Dependencies:** Consumed by Phase 6 (TTS), Phase 9 (AI Workspace), and Phase 10 (Segment Translation).
12. **Limitations:** Maximum 5,000 characters per standalone request / batch item (`MAX_TRANSLATION_CHARACTERS = 5000`); standalone `/translation/translate` endpoint is exposed via AI Workspace rather than a dedicated navigation item.

---

### Phase 8 — Environment Hygiene, Pytest Isolation & Worker Hardening

1. **Objective:** Harden repository reproducibility, isolate automated backend tests from the development database, and eliminate concurrency/recovery bugs in the background transcription worker.
2. **Requirements:** Externalize config templates without leaking secrets, split runtime vs dev dependencies, protect Docker Postgres volume data, enforce strict `voicenote_test`-only testing with Azure network guards, and harden worker job recovery, DB session lifetime, lease fencing, path containment, and log/error privacy.
3. **Features:**
   - Root `.env.example`, `backend/.env.example`, `.gitattributes` (LF enforcement), external `voicenote_pgdata` Docker volume.
   - `backend/pytest.ini` & `backend/tests/conftest.py` strict safety guards.
   - Worker 3-phase lifecycle: short read session -> lock-free FFmpeg/Azure work -> `SELECT FOR UPDATE` lease-fenced persistence; periodic stale-job recovery (`recover_interrupted_jobs`, default 900s lease, 60s sweep); `MAX_RETRIES = 3` shared constant; audio path containment & symlink-escape checks; sanitized worker error persistence; non-PII diarization/recognition logging.
4. **Technical Implementation:** `conftest.py` validates `TEST_DATABASE_URL` points exclusively to `voicenote_test` before importing `app.*`, verifies `SELECT current_database() == 'voicenote_test'` before truncating tables, and monkeypatches Azure Speech/Translator SDK objects globally. `transcription_worker.py` verifies `processing_started_at == claimed_lease` under row locks before writing results or failures so slow/dead workers cannot overwrite reclaimed jobs.
5. **Backend Implementation:** `docker-compose.yml`, `.env.example`, `backend/.env.example`, `backend/requirements.txt`, `backend/requirements-dev.txt`, `backend/app/core/constants.py`, `backend/app/core/config.py`, `backend/app/services/audio_processing.py` (FFprobe dict validation fix), `backend/app/services/azure_speech_service.py`, `backend/app/worker/transcription_worker.py`, `backend/tests/conftest.py`.
6. **Frontend Implementation:** None (Phase 8 was backend/infra/testing only).
7. **Database Changes:** None (uses existing `processing_started_at` column from Phase 3 as the fencing token; lease heartbeat columns `heartbeat_at` were later added in Phase 10).
8. **External Services & Libraries:** `pytest==9.2.0`, `httpx==0.29.0`, PostgreSQL `FOR UPDATE SKIP LOCKED`, Docker Compose external named volumes.
9. **API Workflow:** No new endpoints; improves reliability of `/recordings/{id}/transcribe`, `/retry`, and FFprobe upload error handling (`400` instead of `500` on non-object FFprobe JSON).
10. **Testing:** Added `tests/test_health.py`, `tests/test_auth.py`, `tests/test_notes_and_tags.py`, `tests/test_search.py`, `tests/test_recordings.py`, `tests/test_transcription_worker.py`, `tests/test_transcriptions_api.py`, `tests/test_azure_speech_service.py`.
11. **Dependencies:** Protects Phases 1–7.5 infrastructure and enables safe test-driven work in Phases 9–10.
12. **Limitations:** Automated frontend tests remain unimplemented; `allow_origins` in `main.py` remains hardcoded to `["http://localhost:5173"]`; scheduled backup/restore automation is not yet configured; `pgvector` Python dependency was omitted from `requirements.txt` in Phase 9.

---

### Phase 9 — AI Knowledge Workspace, Action Items, pgvector & RAG

1. **Objective:** Transform VoiceNote into an AI Knowledge Workspace supporting structured generation tools, preserved formatted note persistence, persistent action items, semantic vector search, and citation-backed Q&A over user knowledge.
2. **Requirements:** Integrate Azure OpenAI (`gpt-4.1-mini` and `text-embedding-3-large`), enforce prompt-injection boundaries around untrusted user content, validate structured JSON outputs with strict Pydantic/JSON Schema, store structured AI notes without losing interactive UI on reload, extract & track persistent action items, and auto-index notes and transcripts into `pgvector`.
3. **Features:**
   - **Part A (AI Workspace & Structured Notes):** `/ai-workspace` with 6 AI generation tools (**AI Notes**, **AI Summary**, **AI Rewrite**, **Translation**, **Question Generator**, **Flashcards**), `AiNotesModal` & `AiSummaryModal` on `/recordings/{id}`, and `JSONB structured_content` + `content_type` persistence so saved quizzes/flashcards/summaries remain interactive inside My Notes.
   - **Part B (Action Items):** Extract tasks (`task`, `assignee`, `deadline`, `priority`, `source_quote`, `start_sec`/`end_sec`) from pasted text, saved Notes, or completed Recordings; save/list/toggle status/delete persistent tasks in PostgreSQL (`action_items`) and `SavedActionItemsSection.jsx`.
   - **Part C (Knowledge Indexing, Semantic Search & RAG):** `knowledge_chunks` table (`Vector(3072)`), auto-indexing on Note create/update and Transcription completion/segment edit, `GET /search/semantic`, and `POST /ask` returning grounded answers with `[Source N]` / `[Source N | MM:SS - MM:SS]` citations.
4. **Technical Implementation:** Structured AI tools (Notes, Summary, Rewrite, Questions, Flashcards) call Azure OpenAI's v1 Responses API (`client.responses.create(..., text={"format": {"type": "json_schema", "strict": True, ...}})`), whereas Action Items and RAG Q&A use `client.chat.completions.create(...)` and embeddings use `client.embeddings.create(...)` (`3072` dimensions). Notes validate `structured_content` shape via `validate_structured_note_payload()` in `schemas/note.py`. Knowledge indexing splits text into `1000`-char overlapping chunks (`150`-char overlap) and runs `cos` similarity via `KnowledgeChunk.embedding.cosine_distance(query_embedding)`.
5. **Backend Implementation:**
   - Models: `note.py` (`content_type`, `structured_content`), `knowledge_chunk.py`, `action_item.py`.
   - Schemas: `ai_notes.py`, `ai_summary.py`, `ai_workspace.py`, `action_items.py`, `knowledge.py`, `rag.py`, `note.py`.
   - Services: `azure_openai_service.py`, `ai_errors.py`, `ai_notes_service.py`, `ai_summary_service.py`, `ai_rewrite_service.py`, `ai_question_service.py`, `ai_flashcard_service.py`, `ai_workspace_service.py`, `action_item_service.py`, `embedding_service.py`, `knowledge_service.py`, `rag_service.py`. *(Empty scaffolding stubs remain in `app/services/ai_tools/`.)*
   - Routers: `ai_workspace.py`, `rag.py`, `action_items.py`, `search.py` (`GET /search/semantic`), `transcriptions.py` (`/ai-notes`, `/summary`), `notes.py`.
6. **Frontend Implementation:**
   - APIs: `src/api/aiWorkspace.js`, `src/api/actionItems.js`, `src/api/transcriptions.js`, `src/api/notes.js`.
   - Pages/Components: `src/pages/AiWorkspace.jsx`, `src/lib/aiFormatting.js`, `src/components/ai/{ActionItemMeta,ExtractedActionItemsList,SavedActionItemsSection,AiWorkspaceResult,AiStructuredNoteView,AiSummaryDisplay,AiQuestionsInteractive,AiFlashcardsInteractive,FormattedAiText}.jsx`, `src/components/transcription/{AiNotesModal,AiSummaryModal}.jsx`, updates to `NoteDetail.jsx`, `NoteEdit.jsx`, `NoteCard.jsx`, `TranscriptionPanel.jsx`, `Sidebar.jsx`.
7. **Database Changes:**
   - `c4e8b7a91d20`: `notes.content_type`, `notes.structured_content` (`JSONB`).
   - `0b2ed959b641`: `knowledge_chunks` (`Vector(3072)`, `ck_knowledge_chunks_single_source`, unique `(note_id, chunk_index)` and `(transcript_segment_id, chunk_index)`).
   - `6e04918be66b`: `action_items` (`priority`, `status`, `ck_action_items_single_source`, timestamps).
8. **External Services & Libraries:** `openai==2.54.0` (Azure OpenAI `gpt-4.1-mini`, `text-embedding-3-large`), `pgvector/pgvector:pg16` PostgreSQL extension.
9. **API Workflow:** `POST /ai-workspace/generate`, `POST /recordings/{id}/transcription/{ai-notes|summary}`, `/action-items/*`, `GET /search/semantic`, `POST /ask`.
10. **Testing:** Extensive unit/API tests in `test_ai_notes_service.py`, `test_ai_summary_service.py`, `test_ai_rewrite_service.py`, `test_ai_question_service.py`, `test_ai_flashcard_service.py`, `test_ai_workspace_service.py`, `test_ai_workspace_api.py`, `test_ai_errors.py`, `test_azure_openai_service.py`, `test_action_item_service.py`, `test_action_items_api.py`, and indexing hook tests in `test_notes_and_tags.py` / `test_transcriptions_api.py` / `test_transcription_worker.py`.
    - **Gap:** No dedicated pytest modules exist specifically testing `semantic_search` / `GET /search/semantic` end-to-end or `POST /ask` (`rag_service.py`).
11. **Dependencies:** Builds on Notes/Recordings/Transcriptions (Phases 1–4) and Translation (Phase 7.5).
12. **Limitations:**
    - **Pending Frontend UI:** Backend `GET /search/semantic` and `POST /ask` (RAG Q&A) are complete, but **no frontend UI or API client exists for Semantic Search or Ask My Recordings** in `voicenote/frontend/`.
    - **Packaging Gap:** `pgvector` is missing from `backend/requirements.txt`.
    - **Empty Directory:** `backend/app/services/ai_tools/` contains 4 empty 0-byte files (`flashcards.py`, `questions.py`, `rewriting.py`, `translation.py`) leftover before services were placed directly under `app/services/`.
    - **Sync Indexing Latency:** `index_note()` and `index_transcript()` run synchronously inside API handlers on note create/update and segment edit (errors are logged and swallowed so primary CRUD commits succeed).

---

### Phase 10 — Advanced Audio & Multilingual Workflows

1. **Objective:** Support long-form audio reliably, subtitle exports (`.srt`/`.vtt`), segment-aligned multilingual translation & translated exports, Indian bilingual code-mixed speech recognition (`hi-en`, `gu-en`), and opt-in speaker diarization across backend and frontend, plus harden AI Meeting Notes reliability.
2. **Requirements:**
   - **Milestone 1 (Subtitles):** Downloadable `.txt`, `.srt`, and `.vtt` exports preserving accurate millisecond timestamps.
   - **Milestone 2 (Long Audio):** Split normalized WAVs into configurable chunks (`TRANSCRIPTION_CHUNK_DURATION_SECONDS = 300`, range `60–600`), checkpoint progress/segments incrementally per chunk, keep leases alive via background heartbeat thread (`<= 30s`), and resume from the last completed chunk on recovery.
   - **Milestone 3 (Segment-Aligned Translation):** Batch & cache segment translations per target language (`en`, `hi`, `gu`), invalidate edited segment translations cleanly, and support translated `.txt`/`.srt`/`.vtt` exports.
   - **Milestone 4 (Code-Mixed Speech):** Recognize `hi-en` (Hindi-English) and `gu-en` (Gujarati-English) using Azure Continuous LID (`wss://{region}.stt.speech.microsoft.com/speech/universal/v2` + `AutoDetectSourceLanguageConfig(languages=...)` without mixing `PostRefinement`).
   - **Milestone 5 (Speaker Diarization):** Opt-in `enable_diarization` (`ConversationTranscriber`), normalized speaker labels (`Guest-1`, etc., or chunk-namespaced `Chunk-1:Guest-1` on multi-chunk jobs with collision-safe SHA-256 truncation to 64 chars).
   - **Phase 10 Frontend + Meeting Notes Hardening (`7e42b95`):** Complete Phase 10 React UI in `RecordingDetail` and `AudioRecorder` + pin Meeting Notes JSON Schema enums and non-invention fallback.
3. **Technical Implementation:**
   - Worker splits WAVs via `split_audio_into_chunks()` (`ffmpeg`), spawns `_Heartbeat` daemon thread checking lease ownership every `min(30, WORKER_STALE_JOB_SECONDS // 3)` seconds, checkpoints each chunk atomically via `_persist_chunk_checkpoint()`, and offsets chunk-relative timestamps by `chunk["start_sec"]`.
   - `recover_interrupted_jobs()` checks `heartbeat_at <= cutoff` (falling back to `processing_started_at` if `heartbeat_at IS NULL`) and preserves completed chunk checkpoints across crash retries; manual API `retry_transcription()` clears segments and resets `completed_chunks = 0`, `total_chunks = 0`, `last_completed_chunk = None`, `heartbeat_at = None`, and `language = None` while retaining `enable_diarization`.
   - Frontend `useSegmentTranslations.js` isolates cached lookups and on-demand translations with `AbortController` + monotonic `requestSeqRef` + `selectedTargetLanguageRef` race protection and segment-scoped `pruneSegmentsFromCacheState()` cache invalidation.
4. **Backend Implementation:**
   - `app/core/transcription_languages.py`, `app/core/config.py`.
   - Models: `transcription.py` (`total_chunks`, `completed_chunks`, `last_completed_chunk`, `heartbeat_at`, `enable_diarization`), `transcript_segment.py` (`speaker_label`), `transcript_segment_translation.py`.
   - Schemas: `transcription.py`, `translation.py`.
   - Services: `subtitle_service.py`, `audio_chunking_service.py`, `segment_translation_service.py`, updates to `azure_speech_service.py`, `azure_translation_service.py`, `ai_notes_service.py`.
   - Worker & Router: `transcription_worker.py`, `routers/transcriptions.py`.
5. **Frontend Implementation:** `src/api/transcriptions.js`, `src/lib/audio.js`, `src/hooks/useTranscription.js`, `src/hooks/useSegmentTranslations.js`, `src/components/transcription/{TranscriptionPanel,TranscriptSegments,SegmentTranslationSection}.jsx`, `src/components/recorder/SaveRecordingCard.jsx`, `src/pages/AudioRecorder.jsx`.
6. **Database Changes:**
   - `e7e32ead7635`: `transcriptions` chunk checkpoint/heartbeat columns (`total_chunks`, `completed_chunks`, `last_completed_chunk`, `heartbeat_at`).
   - `f3a8b91c4d02`: `transcript_segment_translations` table (unique `(segment_id, target_language)`).
   - `a7c9d21f4b18`: `transcriptions.enable_diarization`, `transcript_segments.speaker_label`.
7. **External Services & Libraries:** Azure Speech SDK (`SpeechRecognizer`, `ConversationTranscriber`, Continuous LID v2 WebSocket endpoint), Azure AI Translator REST v3.0, FFmpeg, hashlib (SHA-256).
8. **API Workflow:**
   - `POST /recordings/{id}/transcribe` `{ language, enable_diarization }` (`202`).
   - `GET /recordings/{id}/transcription` (`200` with `enable_diarization`, `segments[].speaker_label`).
   - `GET /recordings/{id}/transcription/export?format={txt|srt|vtt}&target_language={en|hi|gu}`.
   - `POST /recordings/{id}/transcription/translate` and `GET /recordings/{id}/transcription/translations?target_language=...`.
9. **Testing:** `test_subtitle_service.py`, `test_audio_chunking_service.py`, `test_transcription_languages.py`, `test_segment_translation_service.py`, expanded `test_azure_speech_service.py`, `test_azure_translation_service.py`, `test_transcription_worker.py`, `test_transcriptions_api.py`, and `test_ai_notes_service.py` (total backend suite: `376 passed, 1 skipped` on Windows); frontend verified via `npm run build` (`vite build`).
10. **Dependencies:** Extends Phases 3–4 (Transcription/Segments), Phase 7.5 (Translator), and Phase 8 (Worker Lease Reliability).
11. **Limitations:**
    - `TranscriptionResponse` (`schemas/transcription.py`) does **not** expose `total_chunks` or `completed_chunks`, so the frontend cannot show live chunk counts yet (falls back safely to elapsed time).
    - Diarization relies on Azure real-time `ConversationTranscriber`, which struggles to split very short recordings (e.g., 10s sequential turns often group into `Guest-1` during acoustic cold start) and uses session-scoped IDs (`Chunk-N:Guest-M`) rather than cross-chunk speaker clustering.
    - No frontend unit/E2E test runner exists; live end-to-end Phase 10 browser flows with Azure credentials were not executed in automated tests.

---

### Post-Phase-10 Enhancements (`881c43a` through `bc390a6`)

Following Phase 10 (`7e42b95`), four verified engineering milestones completed the frontend workspace, RBAC security layer, brand identity, and multilingual STT reliability:

1. **Frontend Interactivity (`a080181`), Dual-Palette UI & Strict Typography (`881c43a`, `b5be967`):**
   - **Shared Foundations:** `ConfirmDialog`, accessible `Tooltip`, `ToastProvider`, `Skeleton`, `EmptyState`, and `Modal` focus trapping.
   - **Audio Library & Synchronized Player:** Added additive nullable transcription summary fields to `GET /recordings/` (`transcription_status`, `transcription_language`, `enable_diarization`, `transcript_preview`), drag-and-drop `UploadTray`, `RecordingCard`, single-active inline audio scrubbing, conditional 5s status polling, `StickyAudioBar`, `Space`/`J`/`K` shortcuts, speed selector (`1x`–`2x`), Follow-Audio scrolling toggle, and in-transcript search.
   - **AI Workspace Knowledge UI:** Implemented `SemanticSearchPanel.jsx` (`GET /search/semantic`) and `AskRecordingsPanel.jsx` (`POST /ask`) with verified clickable timestamp citations navigating to `/recordings/:id?t=...` or source Notes, plus `CommandPalette` (`Ctrl+K` / `Cmd+K`) and `ShortcutsModal`.
   - **Deep Teal Studio & Paper Theme System:** Introduced **Deep Teal Studio** as the default theme alongside **Paper** (both supporting light and dark modes via `data-palette` + `data-theme` in `index.html` and `useTheme.js`), `useSoundFeedback.js`, and enforced strict `Inter` / `Fraunces` (600) / `JetBrains Mono` (400) roles via `npm run lint:type` (`frontend/scripts/lint-type.js`).

2. **Role-Based Access Control (RBAC), Admin Console & Audit Logs (`a541ad7`):**
   - **Database & Auth Guards:** Added `users.role` (`USER` | `ADMIN`) and `users.is_active` via additive migration `b8f4c12e9a31`, plus `admin_audit_logs` via migration `c9e2a41d7f08`. Public registration always creates `USER` accounts; deactivated users are blocked with HTTP `403 Forbidden` ("Account is deactivated") across login and active Bearer sessions.
   - **Admin APIs & Concurrency Protection (`app/routers/admin.py`):** Implemented `GET /admin/users`, `PATCH /admin/users/{user_id}/role`, `PATCH /admin/users/{user_id}/status`, `GET /admin/stats`, and `GET /admin/audit-logs`. Protected by `require_admin` (`FOR UPDATE` row locking + `populate_existing()`, revalidating actor privileges inside the transaction and guarding against self-demotion/self-deactivation or removing the last active `ADMIN`). Preserved strict `user_id` isolation on all personal workspace routes so Admins cannot browse private user recordings, notes, or transcripts.
   - **Audit Trail (`app/services/audit_service.py`) & Bootstrap CLI (`scripts/create_admin.py`):** Atomically logs `USER_PROMOTED_TO_ADMIN`, `USER_DEMOTED_TO_USER`, `ACCOUNT_DEACTIVATED`, and `ACCOUNT_REACTIVATED` with allowlisted metadata keys (`{"field", "target_email"}`), supporting timezone-aware date bounds and non-finite/nested value rejection.
   - **Admin Frontend Console:** Added `AdminRoute.jsx`, `AdminShell.jsx`, `AdminSidebar.jsx`, `AdminMobileNav.jsx`, `AdminDashboard.jsx`, `AdminUsers.jsx` (`UserManagementTable.jsx`), `AdminAuditLogs.jsx` (`AuditLogTable.jsx`), and `AdminProfile.jsx`, plus deactivated-session `403` handling in `api/client.js` & `AuthContext.jsx`.

3. **Tavya Rebrand & Multilingual Gujarati / Auto-Detect STT Fix (`bc390a6`):**
   - **Tavya Identity (`Text. Audio. Voice. You. Ask.`):** Created standalone `frontend/public/favicon.svg`, `src/lib/brand.js`, and a theme-aware SVG emblem (`BrandMark.jsx`: balanced fluid **T** ribbon + 5-bar waveform, divider, `Tavya` wordmark + sparkle) so the mark reads clearly as **T** across sidebar, auth header, loading screens, and favicons; updated browser title to `Tavya`, download filename prefixes in `AudioRecorder.jsx` to `tavya-<timestamp>`, and user-facing copy across workspace, Admin pages, and documentation.
   - **Opening Splash & Minimal Visualizer:** Added session-scoped Deep Teal `#0E4446` splash screen (`TavyaSplash.jsx`, tracked in `sessionStorage` under `tavya_intro_seen` and bypassed cleanly under `prefers-reduced-motion` / `data-reduced-motion='true'`), and replaced the static waveform card in `AuthSplitLayout.jsx` with a standalone 13-bar animated CSS visualizer while keeping login/register forms static.
   - **Multilingual Gujarati / Auto-Detect STT Fix:** Investigated Gujarati TTS audio (`Recording 231`, `Transcription 89`) producing mixed `['ARABIC', 'DEVANAGARI', 'GUJARATI']` scripts under Auto-detect. Identified the root cause in `backend/app/services/azure_speech_service.py`: `_configure_speech_inputs(..., language=None)` previously called open-range `AutoDetectSourceLanguageConfig()` (intended by Azure SDK only for synthesis/translation, not STT) with `PostRefinement` on the non-v2 endpoint, allowing Azure to match phonetic frames against unrelated global language models (including Arabic). Replaced open-range auto-detect with shared `_build_continuous_lid_speech_inputs(...)` using the Universal v2 endpoint (`/speech/universal/v2`), `LanguageIdMode = "Continuous"`, and candidates constrained strictly to `SUPPORTED_LANGUAGES` (`["en-IN", "hi-IN", "gu-IN"]`). Also wired TTS voice locale forwarding (`suggestedLanguage` via router state from `TextToSpeech.jsx` -> `RecordingDetail.jsx` -> `TranscriptionPanel.jsx`) without modifying the DB schema. Verified cleanly via unit tests (`53 passed`), API/worker integration tests (`73 passed, 1 skipped`), and live Azure TTS-to-STT samples (`gu-IN`, `hi-IN`, `en-IN`, and `gu-en` code-mixed).

---

## 3. Engineering & Technical Concepts Deep Dive

### 3.1 FastAPI Architecture & Request Lifecycle
- **In Simple Language:** FastAPI receives an HTTP request, validates headers/path/body data automatically with Python type hints, runs auth dependencies, executes your business logic, and serializes a guaranteed JSON schema back to the client.
- **Why Tavya Needs It:** Tavya handles mixed workloads—JWT auth, role-gated admin administration, multipart audio uploads, JSON AI payloads, and `PlainTextResponse` subtitle downloads—requiring strict input/output contracts and clean OpenAPI documentation.
- **How Tavya Uses It:** `app/main.py` creates the `FastAPI` app, attaches `CORSMiddleware`, and registers 12 domain routers (`admin`, `auth`, `notes`, `recordings`, `transcriptions`, `tts`, `translation`, `search`, `tags`, `ai_workspace`, `rag`, `action_items`). Request lifecycle: CORS check -> route match -> `Depends(get_db)` opens a scoped SQLAlchemy session -> `Depends(get_current_user)` (and `Depends(require_admin)` on `/admin/*`) validates Bearer JWT + DB account state -> Pydantic parses body/query -> route calls service or DB -> `finally: db.close()` returns the pooled connection.
- **Example:** `POST /recordings/42/transcription/ai-notes` injects `recording_id: int`, `request: AINoteRequest`, `db: Session`, and `current_user: User` before running `generate_ai_notes()`.
- **Source Files:** `backend/app/main.py`, `backend/app/db.py`, `backend/app/dependencies.py`, `backend/app/routers/*.py`.

### 3.2 Authentication, JWT & Password Hashing
- **In Simple Language:** Passwords are scrambled irreversibly with a modern slow hash (`Argon2`), and login issues a tamper-proof signed badge (`JWT`) that proves who you are on later requests without checking a session table.
- **Why Tavya Needs It:** Every note, recording, transcript, and AI chunk is private user data; passwords must remain unreadable even if the database leaks, SPA requests need stateless Bearer auth, and deactivated or non-admin accounts must be blocked cleanly.
- **How Tavya Uses It:** `argon2.PasswordHasher()` hashes passwords during registration (`hash_password`) and verifies them at login (`verify_password`). `create_access_token(user_id)` signs `{"sub": str(user_id), "exp": now + 30m}` using `HS256` and `SECRET_KEY`. Every protected endpoint depends on `get_current_user`, which decodes the token via `PyJWT`, reloads `User` from PostgreSQL (reading authoritative `role` and `is_active`), and raises `403 Forbidden` ("Account is deactivated") if suspended; `/admin/*` endpoints additionally enforce `require_admin`.
- **Example:** Axios interceptor in `frontend/src/api/client.js` reads `voicenote_access_token` from `localStorage`, injects `Authorization: Bearer <token>`, triggers session expiry on `401`, and triggers session termination only on `403` responses whose detail explicitly matches `"Account is deactivated"` (preserving user sessions on normal permission `403`s such as `"Admin privileges required"`).
- **Source Files:** `backend/app/core/security.py`, `backend/app/dependencies.py`, `backend/app/routers/auth.py`, `frontend/src/context/AuthContext.jsx`, `frontend/src/api/client.js`.

### 3.3 PostgreSQL Database Design & SQLAlchemy
- **In Simple Language:** PostgreSQL stores structured tables with strict rules (foreign keys, unique rules, value checks), and SQLAlchemy maps those tables onto typed Python classes so queries stay readable and SQL-injection-safe.
- **Why Tavya Needs It:** Tavya connects users, audio recordings, jobs, segments, translations, tags, structured JSONB notes, action items, audit logs, and 3072-float vectors with strict cascade cleanup and transactional locking (`FOR UPDATE SKIP LOCKED`).
- **How Tavya Uses It:** Uses SQLAlchemy `2.x` `DeclarativeBase` (`Mapped[...]`, `mapped_column(...)`), `JSONB` for structured AI notes and allowlisted audit metadata, `pgvector.sqlalchemy.Vector(3072)` for embeddings, database `CheckConstraint`/`UniqueConstraint` invariants, and `ondelete="CASCADE"` / `"SET NULL"` / `"RESTRICT"` foreign keys.
- **Example:** Deleting a `Recording` (`DELETE /recordings/5`) cascades cleanly to `Transcription`, `TranscriptSegment`, `TranscriptSegmentTranslation`, `KnowledgeChunk` (via segment), and recording-linked `ActionItem`s, while setting `notes.recording_id = NULL` so saved notes survive.
- **Source Files:** `backend/app/db.py`, `backend/app/models/*.py`.

### 3.4 Alembic Migrations
- **In Simple Language:** Alembic is version control for database tables: each migration script records exact `upgrade()` and `downgrade()` DDL steps so databases evolve safely without losing existing data.
- **Why Tavya Needs It:** As Tavya grew across Phases 1–10 and RBAC/Audit Logs (adding tags, structured notes, vectors, action items, chunk checkpoints, translations, diarization, `role`/`is_active`, and `admin_audit_logs`), dev/test/production schemas needed reproducible, non-destructive incremental upgrades.
- **How Tavya Uses It:** `backend/alembic/env.py` pulls `DATABASE_URL` dynamically from Pydantic `settings` and binds `Base.metadata` across all 10 ORM model classes. Fourteen chained revisions migrate cleanly from empty schema to head `c9e2a41d7f08`.
- **Example:** `c4e8b7a91d20` adds `notes.content_type` (`server_default="normal"`) and nullable `notes.structured_content` (`JSONB`) so pre-Phase-9 notes stay intact.
- **Source Files:** `backend/alembic.ini`, `backend/alembic/env.py`, `backend/alembic/versions/*.py`.

### 3.5 Audio Upload & Browser Recording Workflow
- **In Simple Language:** Whether uploading an existing audio file or recording from a microphone in the browser, Tavya checks format, size, and real audio length before saving to private user storage.
- **Why Tavya Needs It:** Untrusted files could be empty, disguised executables, corrupt WebM streams missing duration headers, or path-traversal payloads.
- **How Tavya Uses It:** Frontend `useAudioRecorder` uses `MediaRecorder` + Web Audio `AnalyserNode` (capturing `audio/webm` or `audio/mp4`), validates size (`<= 50 MB`) and MIME, and exports/uploads with the `tavya-<timestamp>` prefix. Backend `POST /recordings/upload` streams bytes into UUID filenames in `storage/audio/<user_id>/`, inspects streams with `ffprobe` (with packet-PTS fallback for WebM), and enforces `0 < duration <= 7200s`.
- **Example:** Recording a memo in `AudioRecorder.jsx` and clicking **Save & Transcribe** uploads `source="recorded"` (`POST /recordings/upload`) and immediately queues `POST /recordings/{id}/transcribe`.
- **Source Files:** `backend/app/routers/recordings.py`, `backend/app/services/storage_service.py`, `backend/app/services/audio_processing.py`, `frontend/src/hooks/useAudioRecorder.js`, `frontend/src/pages/AudioRecorder.jsx`.

### 3.6 Speech-to-Text Processing
- **In Simple Language:** Speech-to-Text (STT) listens to audio waves and turns spoken words into text plus start/end time boundaries.
- **Why Tavya Needs It:** Voice recordings cannot be read, searched, translated, summarized, or cited cleanly until converted into time-indexed text.
- **How Tavya Uses It:** Audio is first normalized via FFmpeg to `16 kHz, mono, 16-bit PCM WAV`, then streamed through Azure AI Speech SDK continuous recognition (`SpeechRecognizer` or `ConversationTranscriber`).
- **Example:** A 45-second `.m4a` recording becomes `chunk_0000.wav`, producing `full_text` plus `TranscriptSegment` rows for each spoken utterance.
- **Source Files:** `backend/app/services/audio_processing.py`, `backend/app/services/azure_speech_service.py`, `backend/app/worker/transcription_worker.py`.

### 3.7 Transcript Segments & Timestamps
- **In Simple Language:** Instead of one giant wall of text, a transcript is broken into small spoken sentences/phrases, each tagged with its exact start and end seconds.
- **Why Tavya Needs It:** Timestamps enable click-to-seek audio playback, active text highlighting while listening, subtitle generation (SRT/VTT), timestamped search results, and RAG/Action-Item source links.
- **How Tavya Uses It:** Azure Speech returns `offset` and `duration` in `100-nanosecond` ticks (`TICKS_PER_SECOND = 10_000_000`). Tavya converts them to seconds (`round(offset / 10_000_000, 3)`), adds `chunk["start_sec"]` for multi-chunk audio, and enforces `start_sec >= 0` and `end_sec >= start_sec` in Postgres.
- **Example:** Clicking `[01:12]` in `TranscriptSegments.jsx` seeks the HTML5 `<audio>` player directly to `72` seconds on `RecordingDetail.jsx`.
- **Source Files:** `backend/app/models/transcript_segment.py`, `backend/app/services/azure_speech_service.py`, `frontend/src/components/transcription/TranscriptSegments.jsx`.

### 3.8 Azure Speech Integration
- **In Simple Language:** Tavya connects to Microsoft's Azure AI Speech service for both understanding spoken audio (STT) and generating human-like voices (TTS).
- **Why Tavya Needs It:** Supports Indian English (`en-IN`), Hindi (`hi-IN`), and Gujarati (`gu-IN`) for both accurate multilingual speech recognition and natural neural voices.
- **How Tavya Uses It:** Uses `azure-cognitiveservices-speech==1.53.1`:
  - **STT:** `SpeechRecognizer` (standard) or `ConversationTranscriber` (diarization), synchronizing asynchronous recognition callbacks (`recognized`/`transcribed`, `canceled`, `session_stopped`) with `threading.Event.wait(timeout=300)`.
  - **TTS:** `SpeechSynthesizer(..., audio_config=None)` synthesizing `Audio24Khz96KBitRateMonoMp3` byte streams in memory.
- **Example:** Selecting `gu-IN-DhwaniNeural` in `/text-to-speech` synthesizes Gujarati MP3 audio via `azure_tts_service.synthesize_text()`.
- **Source Files:** `backend/app/services/azure_speech_service.py`, `backend/app/services/azure_tts_service.py`, `backend/app/core/transcription_languages.py`.

### 3.9 Azure OpenAI Integration
- **In Simple Language:** Tavya sends prompts and source text to Azure-hosted `gpt-4.1-mini` and `text-embedding-3-large` models using the official `openai` Python client pointed at Azure's `/openai/v1/` endpoint.
- **Why Tavya Needs It:** Powers structured note generation, summaries, tone rewriting, quizzes, flashcards, action-item extraction, vector embeddings, and RAG Q&A under enterprise timeout and error controls.
- **How Tavya Uses It:** `get_azure_openai_client()` initializes `OpenAI(api_key=..., base_url=f"{endpoint}/openai/v1/", timeout=60)`. Structured AI tools use `client.responses.create(..., text={"format": {"type": "json_schema", "strict": True}})`; Action Items & RAG use `client.chat.completions.create(...)`; Embeddings use `client.embeddings.create(...)`. Untrusted transcript text is always wrapped inside XML-style delimiters (`<transcript>`, `<source_text>`, `<source_material>`) with anti-injection system prompts, and SDK errors normalize via `ai_errors.raise_ai_provider_error()`.
- **Example:** `generate_ai_notes()` passes a pinned strict JSON schema so the model returns guaranteed valid JSON matching `AINoteResponse`.
- **Source Files:** `backend/app/services/azure_openai_service.py`, `backend/app/services/ai_errors.py`, `backend/app/services/ai_*_service.py`, `backend/app/services/action_item_service.py`, `backend/app/services/rag_service.py`, `backend/app/services/embedding_service.py`.

### 3.10 Embeddings & Their Mathematical Representation
- **In Simple Language:** An embedding turns a paragraph of text into a list of decimal numbers (a vector in geometry) representing its *meaning*, so sentences about the same topic point in nearly the same direction—even when worded differently or written across languages.
- **Why Tavya Needs It:** Keyword `ILIKE` search fails when a user searches `"budget deadline"` while the recording says `"when do we submit the financial plan?"`. Vector embeddings capture semantic similarity across English, Hindi, and Gujarati.
- **How Tavya Uses It:** `embedding_service.generate_embedding(text)` calls `text-embedding-3-large`, producing a 3,072-component vector $\mathbf{v} = (v_1, v_2, \dots, v_{3072}) \in \mathbb{R}^{3072}$. Similarity between query vector $\mathbf{q}$ and chunk vector $\mathbf{c}$ is measured via **cosine similarity** and **cosine distance**:
  $$\text{cosine\_similarity}(\mathbf{q}, \mathbf{c}) = \frac{\mathbf{q} \cdot \mathbf{c}}{\|\mathbf{q}\|\|\mathbf{c}\|}, \qquad \text{cosine\_distance}(\mathbf{q}, \mathbf{c}) = 1 - \text{cosine\_similarity}(\mathbf{q}, \mathbf{c})$$
- **Example:** When `knowledge_service.semantic_search()` retrieves chunks ordered by `cosine_distance.asc()`, it converts PostgreSQL's distance into a clamped `[0.0, 1.0]` similarity score: `round(max(0.0, min(1.0, 1.0 - float(row.distance))), 4)`.
- **Source Files:** `backend/app/services/embedding_service.py`, `backend/app/services/knowledge_service.py`, `backend/app/models/knowledge_chunk.py`.

### 3.11 Why Tavya Uses 3072-Dimensional Embeddings
- **In Simple Language:** More dimensions give the embedding model a richer mathematical coordinate space to preserve fine semantic distinctions across multiple languages and nuanced topics.
- **Why Tavya Needs It:** Tavya indexes mixed English, Hindi, and Gujarati notes and spoken transcripts alongside specific deadlines/topics. Azure OpenAI's **`text-embedding-3-large`** natively outputs **3072-dimensional** vectors (vs. 1536 for `text-embedding-3-small`), maximizing multilingual semantic fidelity without needing dimension reduction.
- **How Tavya Enforces It:** Confirmed in three places:
  1. `config.py`: `AZURE_OPENAI_EMBEDDING_DEPLOYMENT: str = "text-embedding-3-large"`.
  2. `embedding_service.py`: `EMBEDDING_DIMENSIONS = 3072` with an explicit runtime length check (`if len(embedding) != EMBEDDING_DIMENSIONS: raise RuntimeError(...)`).
  3. `knowledge_chunk.py` & migration `0b2ed959b641`: column typed strictly as `Vector(3072)`.
- **Trade-off Confirmed in Code:** Standard pgvector `HNSW` and `IVFFlat` indexes on `vector` type cap at 2,000 dimensions; accordingly, no ANN index was added in `0b2ed959b641`, meaning `semantic_search` performs an exact per-user cosine scan over `KnowledgeChunk` rows.
- **Source Files:** `backend/app/core/config.py`, `backend/app/services/embedding_service.py`, `backend/app/models/knowledge_chunk.py`, `backend/alembic/versions/0b2ed959b641_add_knowledge_chunks_table.py`.

### 3.12 `pgvector` & Vector Similarity Search
- **In Simple Language:** `pgvector` adds a native `vector` column type and distance operators (`<=>` for cosine distance) directly inside PostgreSQL so relational ownership filtering and vector math execute in one ACID query.
- **Why Tavya Needs It:** Instead of operating a separate vector database (like Pinecone or Qdrant) and risking security desync when a note is deleted or owned by another user, `pgvector` enforces `KnowledgeChunk.user_id == user_id` and `ON DELETE CASCADE` in the same SQL query.
- **How Tavya Uses It:** `docker-compose.yml` uses `pgvector/pgvector:pg16`. `knowledge_service.semantic_search()` runs `KnowledgeChunk.embedding.cosine_distance(query_embedding)` in SQL, joins `Note` or `TranscriptSegment -> Transcription -> Recording`, filters by `user_id`, sorts ascending by distance, and limits to `limit` rows.
- **Example:** Deleting a note immediately cascades inside PostgreSQL and deletes its `knowledge_chunks` rows automatically, preventing deleted notes from ever leaking into RAG results.
- **Source Files:** `voicenote/docker-compose.yml`, `backend/app/models/knowledge_chunk.py`, `backend/app/services/knowledge_service.py`.

### 3.13 Semantic Search
- **In Simple Language:** Search by meaning rather than exact spelling.
- **Why Tavya Needs It:** Complements Phase 7's exact keyword search (`GET /search/segments`), helping users find relevant moments across all notes and recordings even if they recall the concept rather than exact words.
- **How Tavya Uses It:** `GET /search/semantic?q=...&limit=10` embeds the user's question via `generate_embedding()`, executes cosine similarity retrieval via `knowledge_service.semantic_search()`, and returns `SemanticSearchResponse` containing chunk text, source metadata (`note_id` or `recording_id` + `recording_title` + `start_sec`/`end_sec`), and `similarity` score. In the frontend, `SemanticSearchPanel.jsx` (`src/api/search.js`) renders client-side source filters and timestamp links jumping into `/recordings/:id?t=...`.
- **Example:** Querying `/search/semantic?q=deployment+timeline` returns both matching notes and recording segment chunks with timestamps.
- **Source Files:** `backend/app/routers/search.py`, `backend/app/schemas/knowledge.py`, `backend/app/services/knowledge_service.py`, `frontend/src/api/search.js`, `frontend/src/components/ai/SemanticSearchPanel.jsx`.

### 3.14 Text Chunking vs. Audio Chunking
- **In Simple Language:** Splitting long inputs into manageable pieces—preserving overlap for text so meanings aren't cut in half, and splitting audio by time so long recordings don't time out speech recognition.
- **Why Tavya Needs It:** Embedding models have token/context ceilings and coarse full-document embeddings dilute localized answers; meanwhile, long audio recordings (up to 2 hours) risk exceeding Azure Speech's 300-second session timeout or losing all progress on crash.
- **How Tavya Uses Both:**
  1. **Text Chunking (`knowledge_service.split_text`):** `CHUNK_SIZE = 1000` characters, `CHUNK_OVERLAP = 150` characters, snapping backward to spaces cleanly (`text.rfind(" ", start, end)`) for notes and per-segment transcript indexing.
  2. **Segment Grouping (`action_item_service.group_transcript_segments`):** Groups ordered `TranscriptSegment`s up to `TRANSCRIPT_GROUP_SIZE = 3000` characters without cutting individual segments, attaching `[first.start_sec, last.end_sec]` to extracted tasks.
  3. **Audio Chunking (`audio_chunking_service.split_audio_into_chunks`):** Uses `ffmpeg` to split normalized WAV into `TRANSCRIPTION_CHUNK_DURATION_SECONDS = 300` (5-minute) WAV chunks (`chunk_0000.wav`, `chunk_0001.wav`, ...) so worker checkpoints persist per chunk.
- **Example:** A 12-minute recording is split into three WAV chunks (`0–300s`, `300–600s`, `600–720s`) and later indexed into `KnowledgeChunk` pieces of `<= 1000` chars.
- **Source Files:** `backend/app/services/knowledge_service.py`, `backend/app/services/action_item_service.py`, `backend/app/services/audio_chunking_service.py`.

### 3.15 Retrieval-Augmented Generation (RAG) & Ask My Recordings Workflow
- **In Simple Language:** Instead of asking an LLM to guess from memory, RAG first searches the user's private database for the most relevant snippets and passes *only those snippets* to the LLM to synthesize a grounded answer.
- **Why Tavya Needs It:** `gpt-4.1-mini` has zero knowledge of a user's private recordings or notes, and ungrounded prompting risks hallucinations.
- **How Tavya Uses It:** `POST /ask` calls `rag_service.generate_rag_answer(db, question, user_id, limit)`:
  1. Calls `semantic_search(...)` (top `limit` chunks, default `5`, max `10`).
  2. If empty, returns `"I could not find relevant information in your notes or recordings."` without invoking the LLM.
  3. Formats each chunk into labeled `Source 1..N` context blocks including `Note ID` or `Recording title + MM:SS - MM:SS`.
  4. Sends `messages` to `gpt-4.1-mini` (`temperature=0.2, max_tokens=800`) instructing strict grounding in the supplied sources and inline citations.
  5. Frontend `AskRecordingsPanel.jsx` parses only citations strictly validated against the backend's returned `sources` array (invalid/out-of-range `[Source N]` tokens remain plain text) and navigates clickable timestamps cleanly into `/recordings/:id?t=...`.
- **Example:** Asking `"What deadline did Sejal mention?"` retrieves the relevant recording segment chunk (`[02:35 - 02:48]`) and generates a grounded answer citing `[Source 1 | 02:35 - 02:48]`.
- **Source Files:** `backend/app/routers/rag.py`, `backend/app/schemas/rag.py`, `backend/app/services/rag_service.py`, `frontend/src/components/ai/AskRecordingsPanel.jsx`.

### 3.16 Timestamp-Based Citations
- **In Simple Language:** Links inside AI answers and action items that point back to the exact second in an audio recording where something was said.
- **Why Tavya Needs It:** Allows users to audit AI claims immediately by jumping straight to the spoken audio evidence instead of blindly trusting generated text.
- **How Tavya Uses It:** Because `KnowledgeChunk` links directly to `transcript_segment_id` (and `ActionItem` stores `recording_id`, `start_sec`, `end_sec`), `semantic_search` joins `TranscriptSegment` to return `start_sec` and `end_sec`. `rag_service.format_timestamp()` formats `[Source N | MM:SS - MM:SS]` (or `HH:MM:SS`). On the frontend, `AskRecordingsPanel.jsx`, `SavedActionItemsSection.jsx`, `SemanticSearchPanel.jsx`, and `TranscriptSearchResults.jsx` navigate to `/recordings/${recording_id}?t=${start_sec}` (and `?segment=...`), where `RecordingDetail.jsx` auto-seeks playback on audio load.
- **Example:** Clicking **Open at 01:15** on an action item opens `/recordings/12?t=75` and starts near `01:15`.
- **Source Files:** `backend/app/services/knowledge_service.py`, `backend/app/services/rag_service.py`, `backend/app/services/action_item_service.py`, `frontend/src/components/ai/SavedActionItemsSection.jsx`, `frontend/src/pages/RecordingDetail.jsx`.

### 3.17 AI-Generated Notes & Action-Item Extraction
- **In Simple Language:** Converting raw text or transcripts into clean structured notes (Detailed, Meeting, Study, Summaries, Quizzes, Flashcards) and trackable task lists (`task`, `assignee`, `deadline`, `priority`).
- **Why Tavya Needs It:** Raw transcripts are messy and passive; users want ready-to-revise study material, meeting recaps, and persistent task boards.
- **How Tavya Uses It:** All 6 workspace tools use `client.responses.create` with strict JSON Schemas and Pydantic/structural validation; saved outputs store `content_type` + `JSONB structured_content` in `notes` so frontend components (`AiStructuredNoteView`, `AiQuestionsInteractive`, `AiFlashcardsInteractive`, `AiSummaryDisplay`) re-render rich interactive views after reloads. Action items extract via `action_item_service.py` and persist independently in `action_items` linked via `note_id` XOR `recording_id`.
- **Example:** In `ai_notes_service.py`, `meeting` notes explicitly include a per-request pinned JSON schema (`enum: ["meeting"]`) and a non-invention fallback so short non-meeting transcripts still produce valid structured notes instead of failing validation.
- **Source Files:** `backend/app/services/ai_*_service.py`, `backend/app/services/action_item_service.py`, `backend/app/schemas/note.py`, `frontend/src/pages/AiWorkspace.jsx`, `frontend/src/components/ai/*`, `frontend/src/components/transcription/{AiNotesModal,AiSummaryModal}.jsx`.

### 3.18 Multilingual Translation
- **In Simple Language:** Converting text or transcript segments across English (`en`), Hindi (`hi`), and Gujarati (`gu`) while optionally auto-detecting the source language.
- **Why Tavya Needs It:** Supports multilingual users translating notes, TTS inputs, and spoken transcripts while keeping audio timestamps aligned 1-to-1 with translated captions.
- **How Tavya Uses It:** `azure_translation_service.py` offers standalone `translate_text()` (`<= 5,000` chars) and batched `iter_translation_batches()` (`<= 25` items and `<= 5,000` chars per HTTP batch, deduplicating identical strings). `segment_translation_service.py` caches `(segment_id, target_language)` rows in `transcript_segment_translations`, commits per batch so partial progress survives outages, and invalidates cached rows automatically on segment edit (`PATCH .../segments/{id}`).
- **Example:** Switching between **English**, **Hindi**, and **Gujarati** in `SegmentTranslationSection.jsx` checks `GET .../translations?target_language=...`, triggers `POST .../translate` only when uncached, and offers **Bilingual**, **Translated only**, or **Original only** segment display.
- **Source Files:** `backend/app/services/azure_translation_service.py`, `backend/app/services/segment_translation_service.py`, `backend/app/models/transcript_segment_translation.py`, `frontend/src/hooks/useSegmentTranslations.js`, `frontend/src/components/transcription/SegmentTranslationSection.jsx`.

### 3.19 Code-Mixed & Constrained Multilingual Speech Recognition
- **In Simple Language:** Recognizing audio where speakers switch naturally between Hindi and English (`hi-en`, Hinglish) or Gujarati and English (`gu-en`, Gujlish), and ensuring automatic detection only considers Tavya's supported Indian/English locales rather than arbitrary global scripts.
- **Why Tavya Needs It:** Single-locale recognition (`hi-IN` or `en-IN` alone) mis-transcribes code-switched speech. Conversely, unconstrained open-range `AutoDetectSourceLanguageConfig()` (with no candidate list + `PostRefinement`) caused Azure Speech to switch across unrelated global language models mid-audio—reproduced on `Recording 231` (`Transcription 89`, Gujarati TTS) producing `['ARABIC', 'DEVANAGARI', 'GUJARATI']` scripts.
- **How Tavya Uses It:**
  - `core/transcription_languages.py` defines `SUPPORTED_LANGUAGES = ["en-IN", "hi-IN", "gu-IN"]`, `hi-en` (alias `en-hi`) -> `["hi-IN", "en-IN"]`, and `gu-en` (alias `en-gu`) -> `["gu-IN", "en-IN"]`.
  - In `azure_speech_service.py` (fixed in commit `bc390a6`), shared helper `_build_continuous_lid_speech_inputs()` configures Azure's Universal v2 WebSocket endpoint (`wss://{region}.stt.speech.microsoft.com/speech/universal/v2`), sets `SpeechServiceConnection_LanguageIdMode = "Continuous"`, and passes `AutoDetectSourceLanguageConfig(languages=...)` for **both** code-mixed modes (`hi-en`/`gu-en`) **and** automatic detection (`language=None`, constrained strictly to `SUPPORTED_LANGUAGES = ["en-IN", "hi-IN", "gu-IN"]`), removing open-range `AutoDetectSourceLanguageConfig()` and `PostRefinement`.
  - Additionally, `TextToSpeech.jsx` passes `suggestedLanguage` (`activeVoice.locale`) via router state when opening a synthesized recording in `RecordingDetail.jsx`, so `TranscriptionPanel.jsx` defaults to the TTS locale (e.g., `gu-IN`) when no explicit global default is set.
- **Verification:** Verified via 53 mocked unit/language tests, 73 API/worker tests (`1` Windows-symlink skip), and live Azure TTS -> FFmpeg WAV -> `transcribe_audio()` checks across Gujarati (auto & explicit), Hindi (auto), English (auto), and alternating Gujarati + English mixed clips (`detected=['en-IN', 'gu-IN']`, zero Arabic or stray Devanagari).
- **Example:** Clicking **Transcribe** from Audio Library (`language: null`) on Gujarati or Gujarati+English speech preserves Gujarati and English segments without introducing Arabic or unrelated scripts.
- **Source Files:** `backend/app/core/transcription_languages.py`, `backend/app/services/azure_speech_service.py`, `frontend/src/lib/audio.js`, `frontend/src/pages/TextToSpeech.jsx`, `frontend/src/pages/RecordingDetail.jsx`, `frontend/src/components/transcription/TranscriptionPanel.jsx`.

### 3.20 Speaker Diarization
- **In Simple Language:** Identifying *"who spoke when"* by tagging each transcript segment with anonymous speaker labels (`Guest-1`, `Guest-2`, etc.).
- **Why Tavya Needs It:** Multi-person meetings and interviews read like one person talking unless turns are attributed to distinct speakers.
- **How Tavya Uses It:** Opt-in via `enable_diarization: bool = False`. When enabled, the worker calls `transcribe_audio_with_diarization()`, which uses `speechsdk.transcription.ConversationTranscriber` (subscribing to `.transcribed`) and normalizes `result.speaker_id` (`"Unknown"`/empty -> `None`). Single-chunk jobs store `Guest-1`; multi-chunk jobs namespace per chunk (`Chunk-1:Guest-1`, collision-hashed with SHA-256 if exceeding 64 chars) because Azure speaker IDs are session-scoped across independent chunks. Frontend `TranscriptSegments.jsx` renders speaker pills visually separate from editable `segment.text`.
- **Limitations Observed:** Real-time `ConversationTranscriber` performs online unsupervised acoustic clustering; on short clips (~10s) or rapid back-to-back turns, Azure often clusters multiple speakers as `Guest-1`.
- **Source Files:** `backend/app/services/azure_speech_service.py`, `backend/app/worker/transcription_worker.py`, `backend/app/models/transcript_segment.py`, `frontend/src/components/transcription/TranscriptSegments.jsx`.

### 3.21 SRT, VTT & TXT Generation
- **In Simple Language:** Exporting transcripts either as plain prose (`.txt`) or as standard timed video/audio caption files (`.srt` SubRip and `.vtt` WebVTT).
- **Why Tavya Needs It:** Users need portable files for documents (`.txt`) and video editors/media players (`.srt` / `.vtt`), both in the original language and translated languages.
- **How Tavya Uses It:** `subtitle_service.py` formats millisecond-rounded timestamps (`HH:MM:SS,mmm` for SRT with 1-based cue numbers; `WEBVTT` header + `HH:MM:SS.mmm` for VTT). `export_transcription` serves original text/segments or delegates to `segment_translation_service.build_translated_export()` when `target_language` is supplied, rejecting incomplete translations with `409`.
- **Example:** Clicking **VTT** under Segment-Aligned Translation downloads `meeting_transcript_hi.vtt` with `Content-Type: text/vtt`.
- **Source Files:** `backend/app/services/subtitle_service.py`, `backend/app/services/segment_translation_service.py`, `backend/app/routers/transcriptions.py`, `frontend/src/api/transcriptions.js`.

### 3.22 Background Processing, Checkpoints & Recovery
- **In Simple Language:** Running slow work in a separate background worker process, saving progress after every chunk, heartbeating to prove the worker is alive, and safely rescuing stuck jobs if a worker crashes.
- **Why Tavya Needs It:** Audio transcoding and Azure recognition can run for minutes; doing it inside HTTP handlers would time out requests, while naive recovery would duplicate work or overwrite newer workers.
- **How Tavya Uses It:**
  1. **Atomic Claiming:** `claim_next_job()` uses `SELECT ... FOR UPDATE SKIP LOCKED` ordered by `(created_at.asc(), id.asc())`.
  2. **Three-Phase Short Sessions:** Never holds a DB transaction open during FFmpeg or Azure calls.
  3. **Heartbeat + Lease Fencing:** A background `_Heartbeat` thread updates `heartbeat_at` every `<= 30s`; every DB write checks `processing_started_at == claimed_lease` under `WITH FOR UPDATE` so a fenced worker never corrupts a reclaimed job.
  4. **Checkpointing & Stale Recovery:** `_persist_chunk_checkpoint()` saves segments and increments `completed_chunks` chunk by chunk. `recover_interrupted_jobs()` sweeps stale jobs (`heartbeat_at <= now - 900s`) every 60s, incrementing `retry_count` (or failing at `MAX_RETRIES = 3`) while preserving completed chunks for resume.
- **Source Files:** `backend/app/worker/transcription_worker.py`, `backend/app/core/constants.py`, `backend/app/core/config.py`.

### 3.23 Frontend / Backend Communication
- **In Simple Language:** Standardized HTTP/JSON and binary Blob transport between React and FastAPI with automatic token injection, timeouts, request cancellation, and resilient polling.
- **Why Tavya Needs It:** Tavya mixes fast CRUD, 120s uploads/TTS requests, 90s LLM calls, 3s polling (5s on Audio Library), role-gated Admin operations, and authenticated audio/subtitle binary blobs (`<audio>` tags cannot attach `Bearer` headers natively).
- **How Tavya Uses It:** `src/api/client.js` attaches `Bearer` tokens, handles global `401` and deactivated-account `403` logouts, and applies `15s` default timeouts (overridden to `90s` for AI/translation and `120s` for uploads/TTS). Audio playback fetches `GET /recordings/{id}/audio` as an Axios `blob` -> `URL.createObjectURL(blob)`. `useTranscription.js` polls every 3s, pauses when `document.hidden`, and stops after 5 consecutive network errors. `useSegmentTranslations.js` cancels superseded requests via `AbortController`.
- **Source Files:** `frontend/src/api/*.js`, `frontend/src/hooks/useTranscription.js`, `frontend/src/hooks/useSegmentTranslations.js`, `frontend/src/pages/RecordingDetail.jsx`.

### 3.24 Error Handling & Validation
- **In Simple Language:** Catching bad input early at boundaries, wrapping third-party provider failures into clean HTTP codes, and never leaking stack traces, secrets, or user content in errors or logs.
- **Why Tavya Needs It:** Protects against invalid uploads, prompt-induced malformed LLM outputs, transient Azure outages, and accidental PII exposure in logs.
- **How Tavya Uses It:**
  - **Input:** Pydantic v2 validators (`Field` bounds, `Literal`, `EmailStr`, `validate_structured_note_payload`, `validate_language`), FFprobe JSON-object verification, and audio path-containment validation (`is_relative_to`).
  - **Upstream AI/Translation Errors:** `ai_errors.raise_ai_provider_error()` maps timeouts -> `504`, rate limits / connection / 5xx -> `503`, malformed responses / client rejections -> `502`.
  - **Blob Error Parsing:** `TranscriptionPanel.jsx` reads error `Blob`s as text (`extractBlobApiError`) so `404`/`409` export errors show readable toast messages.
  - **Logging Hygiene:** Worker errors pass through `_sanitize_worker_error()`; AI Notes and Azure Speech log safe diagnostics (`note_type`, `status_code`, `error_summary`, segment/speaker counts) without logging transcript plaintext or keys.
- **Source Files:** `backend/app/schemas/*.py`, `backend/app/services/ai_errors.py`, `backend/app/worker/transcription_worker.py`, `backend/app/services/azure_speech_service.py`, `backend/app/services/ai_notes_service.py`.

---

## 4. Complete System Architecture & Pipelines

### 4.1 Overall System Architecture

```mermaid
flowchart LR
    U["User Browser (React 19 + Vite)"] -->|"JWT Auth, Notes, Audio, AI, Exports"| API["FastAPI Backend (:8000)"]
    API -->|"SQLAlchemy CRUD + JSONB + Vector(3072)"| DB[("PostgreSQL 16 + pgvector (:5433)")]
    API -->|"Save / Stream Audio"| FS["Local Audio Storage (storage/audio)"]
    API -->|"Responses / Chat / Embeddings"| AOAI["Azure OpenAI (gpt-4.1-mini & text-embedding-3-large)"]
    API -->|"REST v3.0 Translate"| TR["Azure AI Translator"]
    API -->|"Neural Speech MP3"| TTS["Azure AI Speech TTS"]
    W["Background Transcription Worker"] -->|"Claim SKIP LOCKED, Heartbeat, Recovery"| DB
    W -->|"Read Source / Clean Temp WAV & Chunks"| FS
    W -->|"Transcode 16kHz Mono WAV & 300s Chunks"| FF["FFmpeg / FFprobe"]
    FF -->|"WAV Chunks"| STT["Azure AI Speech STT (SpeechRecognizer / ConversationTranscriber)"]
    STT -->|"Segments, Languages, Speaker IDs"| W
    W -->|"Auto-Index Transcript Chunks"| AOAI
```

### 4.2 Frontend Architecture (`voicenote/frontend/`)

- **Entry, Brand & Theme:** `src/main.jsx` -> `src/App.jsx` (`ToastProvider` -> `AuthProvider` -> `AppRoutes`). `index.html` links `/favicon.svg`, sets `<title>Tavya</title>`, and restores `[data-palette]` (`teal` default, or `paper`), `[data-theme="dark"]`, and `[data-reduced-motion]` from `localStorage` (`voicenote_palette`, `voicenote_theme`, `voicenote_reduced_motion`) before first paint.
- **Routing (`src/routes/AppRoutes.jsx`):**
  - `PublicOnlyRoute`: `/login` (with session-scoped `TavyaSplash`), `/register` (with `AuthSplitLayout` and standalone animated audio visualizer).
  - `ProtectedRoute` -> `AppShell` (`Sidebar` + `Topbar` + `MobileDrawer` + `MobileBottomNav` + `CommandPalette` + `ShortcutsModal`): `/` (`Dashboard`), `/notes`, `/notes/new`, `/notes/:id`, `/notes/:id/edit`, `/record` (`AudioRecorder`), `/library` (`AudioLibrary`), `/text-to-speech` (`TextToSpeech`), `/ai-workspace` (`AiWorkspace`), `/recordings/:id` (`RecordingDetail`), `/settings` (`SettingsPlaceholder`).
  - `AdminRoute` -> `AdminShell` (`AdminSidebar` + `AdminMobileNav`): `/admin` (`AdminDashboard`), `/admin/users` (`AdminUsers`), `/admin/audit-logs` (`AdminAuditLogs`), `/admin/profile` (`AdminProfile`).
  - Dev-only `/dev/theme` (`DesignSystemPreview`) and `/dev/typography` (`TypographySpecimen`) under `import.meta.env.DEV`, plus `*` (`NotFound`).
- **State & Networking:**
  - `AuthContext` validates JWT tokens on load (`GET /auth/me`), exposes `role` and `isAdmin`, handles global `401` expiry callbacks and `"Account is deactivated"` `403` logouts from `src/api/client.js`.
  - Domain hooks encapsulate complex async lifecycles: `useAudioRecorder`, `useInlineAudioPlayer`, `useTranscription` (3s visibility-aware polling, 5-failure stop guard), `useSegmentTranslations` (`AbortController`, `requestSeqRef`, per-language errors, segment-level cache pruning), `useTagsCatalog`, `useDebounce`, `useTheme`, `useSoundFeedback`.
  - UI surfaces share Deep Teal Studio / Paper primitives (`Button`, `Card`, `Input`, `Select`, `Textarea`, `Badge`, `ConfirmDialog`, `Modal`, `Skeleton`, `SkeletonCard`, `EmptyState`, `Tabs`, `ToastItem`, `Tooltip`) and SVG charts (`BarChart`, `DonutChart`, `LineChart`, `Sparkline`).

### 4.3 Backend Architecture (`voicenote/backend/`)

- **Layered Separation:**
  1. **Routers (`app/routers/*.py`):** HTTP binding across 12 routers (`admin`, `auth`, `notes`, `recordings`, `transcriptions`, `tts`, `translation`, `search`, `tags`, `ai_workspace`, `rag`, `action_items`), `Depends(get_current_user)` authentication (plus `Depends(require_admin)` on `/admin/*`), `user_id` ownership verification, HTTP status mapping.
  2. **Schemas (`app/schemas/*.py`):** Pydantic v2 boundary contracts, custom validators (`validate_structured_note_payload`, `normalize_transcription_language`, etc.).
  3. **Services (`app/services/*.py`):** Pure domain/integration logic decoupled from HTTP request objects, including `audit_service.py` (allowlist sanitization) and `azure_speech_service.py` (`_build_continuous_lid_speech_inputs`).
  4. **Models (`app/models/*.py`):** SQLAlchemy 2.x ORM definitions (10 model classes covering 11 tables) with DB-level constraints and cascades.
  5. **Worker & CLI (`app/worker/transcription_worker.py`, `scripts/create_admin.py`):** Independent polling daemon (`python -m app.worker.transcription_worker`) sharing `app.core`, `app.db`, `app.models`, and `app.services`, plus secure Admin bootstrap CLI.

### 4.4 Complete Recording Lifecycle (End-to-End Sequence)

```mermaid
sequenceDiagram
    actor User
    participant FE as React Frontend
    participant API as FastAPI API
    participant FS as Local Audio Storage
    participant DB as PostgreSQL + pgvector
    participant W as Worker Process
    participant FF as FFmpeg / FFprobe
    participant STT as Azure Speech
    participant AI as Azure OpenAI / Translator

    User->>FE: Record in /record OR upload in /library
    FE->>API: POST /recordings/upload (multipart + Bearer JWT)
    API->>FS: Stream to storage/audio/{user_id}/{uuid}.ext
    API->>FF: ffprobe metadata & duration check
    API->>DB: INSERT Recording
    API-->>FE: 201 RecordingResponse

    User->>FE: Select language (e.g. hi-en) + enable_diarization + Transcribe
    FE->>API: POST /recordings/{id}/transcribe
    API->>DB: INSERT Transcription (status="pending")
    API-->>FE: 202 Accepted

    loop Every 3s while active
        FE->>API: GET /recordings/{id}/transcription
    end

    W->>DB: SELECT pending FOR UPDATE SKIP LOCKED
    W->>DB: Set status="processing", processing_started_at, heartbeat_at
    W->>FF: Convert to 16kHz mono WAV + split 300s chunks
    loop For each unfinished chunk
        W->>STT: Recognize / ConversationTranscriber
        STT-->>W: Segments + timestamps + speaker_id
        W->>DB: Checkpoint TranscriptSegment rows + completed_chunks
    end
    W->>DB: Mark status="completed"
    W->>AI: text-embedding-3-large per segment chunk (1000/150)
    W->>DB: INSERT KnowledgeChunk Vector(3072)

    FE->>DB: Polling receives completed transcription + speaker labels
    User->>FE: Translate segments / Generate AI Notes / Extract Action Items / Export VTT
    FE->>API: POST translate / ai-notes / action-items / GET export?format=vtt
    API->>AI: Azure Translator v3.0 / gpt-4.1-mini
    API->>DB: Persist translations / notes / action_items
    API-->>FE: Rendered UI or downloadable TXT/SRT/VTT Blob
```

### 4.5 Long-Audio Chunking, Heartbeat & Recovery State Machine

```mermaid
stateDiagram-v2
    [*] --> pending: POST /recordings/{id}/transcribe
    pending --> processing: claim_next_job() FOR UPDATE SKIP LOCKED
    processing --> completed: All chunks checkpointed & lease intact
    processing --> pending: recover_interrupted_jobs() stale heartbeat & retry_count < 3 (keeps completed_chunks)
    processing --> failed: Processing error OR stale recovery with retry_count >= 3
    failed --> pending: POST /retry (retry_count < 3, clears segments & resets chunks to 0)
```

```mermaid
flowchart TD
    A["Load Claimed Job & Lease (processing_started_at)"] --> B{"completed_chunks == 0?"}
    B -- Yes --> C["Clear stale segments, text, language, total_chunks"]
    B -- No --> D["Keep already checkpointed segments & full_text"]
    C --> E["Start _Heartbeat daemon thread (<= 30s interval)"]
    D --> E
    E --> F["Validate source path inside AUDIO_STORAGE_DIR"]
    F --> G["convert_to_wav() -> 16kHz mono PCM WAV"]
    G --> H["split_audio_into_chunks() -> chunk_0000..N.wav (300s each)"]
    H --> I{"Next chunk_index < completed_chunks?"}
    I -- Yes --> J["Skip already checkpointed chunk"]
    I -- No --> K{"heartbeat.is_lease_lost()?"}
    K -- Yes --> L["Abort cleanly without writing"]
    K -- No --> M["Run Azure STT or ConversationTranscriber"]
    M --> N["Offset timestamps + namespace speaker_label"]
    N --> O["_persist_chunk_checkpoint() under row lock & lease match"]
    O --> P{"More chunks?"}
    P -- Yes --> I
    P -- No --> Q["_persist_chunked_completion() -> completed"]
    Q --> R["_index_completed_transcript() -> pgvector embeddings"]
    J --> P
```

### 4.6 Embedding & RAG Pipeline

```mermaid
flowchart LR
    N["Note Create / Update"] -->|"index_note()"| S1["split_text(Title + Content, 1000, 150)"]
    T["Transcript Completed / Segment Edit"] -->|"index_transcript()"| S2["split_text(Segment.text, 1000, 150)"]
    S1 --> E["text-embedding-3-large (3072-dim)"]
    S2 --> E
    E --> KC[("knowledge_chunks Vector(3072)")]
    Q["User Question (POST /ask or GET /search/semantic)"] --> QE["Embed Query (3072-dim)"]
    QE -->|"cosine_distance ASC filtered by user_id"| KC
    KC --> CTX["Top-K Chunks + Note/Recording/Timestamp Metadata"]
    CTX -->|"No sources"| EMPTY["Return fallback no-sources answer"]
    CTX -->|"Sources found"| LLM["gpt-4.1-mini Chat Completions"]
    LLM --> ANS["Grounded Answer with [Source N | MM:SS - MM:SS] Citations"]
```

### 4.7 Translation & Subtitle Export Pipeline

```mermaid
flowchart LR
    U["Client Requests Translate / Export"] --> CHK{"Target = en | hi | gu"}
    CHK -->|"GET /translations"| DB1["Fetch existing TranscriptSegmentTranslation rows"]
    DB1 -->|"None stored"| E404["404 TranslationsNotFoundError"]
    DB1 -->|"Found"| RES["Return TranscriptionTranslationResponse"]
    CHK -->|"POST /translate"| DIFF["Identify missing/empty segments (or all if force_refresh)"]
    DIFF --> BATCH["iter_translation_batches (dedup strings, <=25 items, <=5000 chars)"]
    BATCH --> AZ["Azure Translator v3.0 (/translate?api-version=3.0)"]
    AZ --> SAVE["Upsert & commit per batch (partial progress preserved)"]
    SAVE --> RES
    CHK -->|"GET /export?format=srt|vtt&target_language=..."| VAL{"All non-empty segments translated?"}
    VAL -- No --> E409["409 IncompleteTranslationsError"]
    VAL -- Yes --> SUB["generate_srt() / generate_vtt() / space-joined txt"]
```

---

## 5. Complete Feature Matrix & API Reference

### 5.1 Feature Implementation Matrix

| Capability | Backend Status | Frontend Status | Notes |
| --- | --- | --- | --- |
| User Registration, JWT Login & `/auth/me` | Implemented | Implemented | Argon2 + HS256 JWT (30 min expiry) |
| Notes CRUD, Favourites & Recording Link | Implemented | Implemented | `GET /notes/` has no pagination & unescaped `LIKE` |
| User Tags (Normalized `NFC + casefold`) & Assignment | Implemented | Implemented | Full CRUD + `PUT /notes/{id}/tags` |
| Audio Upload, FFprobe Metadata, Stream & Delete | Implemented | Implemented | `.mp3`, `.wav`, `.m4a`, `.webm` (`<= 50 MB`, `<= 7200 s`); drag-and-drop tray + inline playback |
| Browser Audio Recorder (`MediaRecorder` + Waveform) | Reuses upload | Implemented | Live Web Audio visualizer + `tavya-<timestamp>` local download |
| Async Transcription & Worker (`SKIP LOCKED` + Leases) | Implemented | Implemented | `GET /recordings/` exposes additive status/language/preview fields |
| Long-Audio Chunking (300s) & Checkpointing | Implemented | Fallback status UI | UI supports chunk fields if exposed later |
| Constrained Multilingual Auto-Detect & Code-Mixed Speech (`hi-en`, `gu-en`) | Implemented | Implemented | Universal v2 Continuous LID constrained to `en-IN`/`hi-IN`/`gu-IN`; TTS forwards locale |
| Speaker Diarization (`ConversationTranscriber`) | Implemented | Implemented | Opt-in; Azure short-clip cold start limitation applies |
| Segment Timestamp Playback, Sync & Inline Editing | Implemented | Implemented | `Space`/`J`/`K` shortcuts, speed toggle, `StickyAudioBar`, follow-audio scroll, translation invalidation |
| Subtitle Export (`TXT`, `SRT`, `VTT`) | Implemented | Implemented | Works on original and completed translations |
| Segment-Aligned Translation (`en`, `hi`, `gu`) | Implemented | Implemented | Bilingual / Translated / Original toggle + race guards |
| Azure Neural Text-to-Speech (6 Indian Voices) | Implemented | Implemented | Saves MP3 (`source="tts"`) and forwards `suggestedLanguage` to `/recordings/:id` |
| Cross-Recording Keyword Segment Search | Implemented | Implemented | Paginated, NFC, wildcard-escaped, timestamp deep-links |
| AI Workspace (6 Tools + Structured `JSONB` Notes) | Implemented | Implemented | Notes, Summary, Rewrite, Translation, Questions, Flashcards |
| Persistent Action Items (Extract, Save, Track, Delete) | Implemented | Implemented | Linked to Note or Recording timestamps |
| Auto-Indexing (`pgvector` `Vector(3072)`) | Implemented | N/A (background/sync) | Runs on Note create/update & Transcript completion/edit |
| **Semantic Search (`GET /search/semantic`)** | **Implemented** | **Implemented** | `SemanticSearchPanel.jsx` in AI Workspace with client-side filters & timestamp deep-links |
| **Ask My Recordings / RAG Q&A (`POST /ask`)** | **Implemented** | **Implemented** | `AskRecordingsPanel.jsx` with strict citation parsing & clickable timestamp links |
| **Role-Based Access Control (RBAC) & Admin Console** | **Implemented** | **Implemented** | `USER`/`ADMIN`, `is_active`, lock-safe `/admin/*` APIs, `create_admin.py`, Admin UI (`/admin`, `/admin/users`, `/admin/profile`) |
| **Immutable Admin Audit Logs (`admin_audit_logs`)** | **Implemented** | **Implemented** | Atomic audit writes, allowlist metadata sanitization, timezone-aware date/action/user filtering (`/admin/audit-logs`) |
| **BYOK Azure OpenAI Configuration & Connection Testing** | **Implemented** | **Implemented** | Per-user AES-256-GCM encrypted credentials (`user_ai_configs`), SSRF endpoint allowlist, live Responses API + 3,072-dim embedding test |
| **AI Provider Selection & Access Gating (`403`)** | **Implemented** | **Implemented** | `unset` / `default` / `custom` states enforced on backend AI routes & workers; `AiLockedState` UI preserving non-AI routes |
| **Background Knowledge Re-Indexing (`knowledge_reindex_jobs`)** | **Implemented** | **Implemented** | Batched embeddings (`16` / `24k` chars), `Retry-After` backoff, lease heartbeat, transcription priority yield & Settings progress polling |
| Automated Backend Test Suite (`pytest`) | Implemented | N/A | 30 modules (`457 passed, 1 skipped` against `voicenote_test`) |
| Frontend Verification (`lint:type` + Build) | N/A | Implemented | `npm run lint:type` (`0` violations) + `vite build` (`1777` modules); no Vitest/Playwright runner committed |

---

### 5.2 Complete API Endpoint Reference

> All endpoints except `GET /health`, `POST /auth/register`, and `POST /auth/login` require `Authorization: Bearer <token>` via `get_current_user` (returning `401 Unauthorized` when missing/invalid/expired).

#### Health & Authentication (`app/main.py`, `app/routers/auth.py`)
| Method & Path | Auth | Request Input | Response (`Status`) | Router / Service & DB Operations | Error Cases |
| --- | --- | --- | --- | --- | --- |
| `GET /health` | No | None | `{"status": "healthy"}` (`200`) | `main.health_check`; no DB | `405` on wrong method |
| `POST /auth/register` | No | JSON `UserRegister` (`name` 2–100, `email`, `password` 8–128) | `UserResponse` (`201`) | `auth.register_user`; checks email uniqueness, hashes with Argon2, inserts `User` | `409` duplicate email, `422` validation |
| `POST /auth/login` | No | Form `OAuth2PasswordRequestForm` (`username`, `password`) | `Token` (`access_token`, `token_type="bearer"`) (`200`) | `auth.login_user`; verifies Argon2 hash, mints HS256 JWT | `401` invalid credentials |
| `GET /auth/me` | Yes | Bearer header | `UserResponse` (`200`) | `auth.get_me`; returns `current_user` | `401` invalid/expired token |

#### Notes & Tags (`app/routers/notes.py`, `app/routers/tags.py`)
| Method & Path | Auth | Request Input | Response (`Status`) | Router / Service & DB Operations | Error Cases |
| --- | --- | --- | --- | --- | --- |
| `POST /notes/` | Yes | JSON `NoteCreate` (`title`, `content`, `recording_id?`, `content_type="normal"`, `structured_content?`) | `NoteResponse` (`201`) | `notes.create_note`; validates recording ownership if set, inserts `Note`, calls `index_note()` | `404` recording not found, `422` invalid structured payload |
| `GET /notes/` | Yes | Query `q?`, `favourite?` | `list[NoteResponse]` (`200`) | `notes.get_notes`; filters by `user_id`, optional `ilike`/`is_favourite`, newest first | `401` |
| `GET /notes/{note_id}` | Yes | Path `note_id` | `NoteResponse` (`200`) | `notes.get_note`; filters by `id` & `user_id` | `404` note not found |
| `PATCH /notes/{note_id}` | Yes | Path `note_id`; JSON `NoteUpdate` | `NoteResponse` (`200`) | `notes.update_note`; partial update, resets `structured_content` when `"normal"`, calls `index_note()` | `404` not found, `422` validation |
| `DELETE /notes/{note_id}` | Yes | Path `note_id` | `{"message": "Note deleted successfully"}` (`200`) | `notes.delete_note`; deletes `Note` (cascades `knowledge_chunks`, `action_items`, `note_tags`) | `404` not found |
| `PUT /notes/{note_id}/tags` | Yes | Path `note_id`; JSON `NoteTagsUpdate` (`tag_ids: list[int]`) | `NoteResponse` (`200`) | `notes.update_note_tags`; verifies `Note` & all `Tag` ownership, replaces `note.tags` | `404` note or tag not found, `422` duplicate `tag_ids` |
| `POST /tags/` | Yes | JSON `TagCreate` (`name` 1–100) | `TagResponse` (`201`) | `tags.create_tag`; normalizes `NFC + casefold`, inserts `Tag` | `409` duplicate tag name, `422` empty |
| `GET /tags/` | Yes | None | `list[TagResponse]` (`200`) | `tags.get_tags`; user tags ordered by `(normalized_name, id)` | `401` |
| `PATCH /tags/{tag_id}` | Yes | Path `tag_id`; JSON `TagUpdate` (`name`) | `TagResponse` (`200`) | `tags.update_tag`; checks conflict, updates `name` & `normalized_name` | `404` not found, `409` duplicate name |
| `DELETE /tags/{tag_id}` | Yes | Path `tag_id` | `{"message": "Tag deleted successfully."}` (`200`) | `tags.delete_tag`; deletes `Tag` (cascades `note_tags`) | `404` not found |

#### Recordings (`app/routers/recordings.py`)
| Method & Path | Auth | Request Input | Response (`Status`) | Router / Service & DB Operations | Error Cases |
| --- | --- | --- | --- | --- | --- |
| `POST /recordings/upload` | Yes | Multipart `file`, Form `title?`, Form `source="uploaded"\|"recorded"` | `RecordingResponse` (`201`) | `recordings.upload_recording`; `save_audio_file()`, `get_audio_metadata()`, inserts `Recording` | `400` bad extension/title/duration/FFprobe error, `500` unexpected save error |
| `GET /recordings/` | Yes | None | `list[RecordingListItemResponse]` (`200`) | `recordings.get_recordings`; eager-loads user recordings newest first with nullable `transcription_status`, `transcription_language`, `enable_diarization`, `transcript_preview` | `401`, `403` if deactivated |
| `GET /recordings/{recording_id}/audio` | Yes | Path `recording_id` | Binary `FileResponse` (`200`) | `recordings.get_recording_audio`; checks ownership + `is_relative_to(AUDIO_STORAGE_DIR)` | `404` recording/file missing, `400` path containment failure |
| `PATCH /recordings/{recording_id}` | Yes | Path `recording_id`; JSON `RecordingUpdate` (`title`) | `RecordingResponse` (`200`) | `recordings.rename_recording`; strips & updates `title` | `404` not found, `400` blank title |
| `DELETE /recordings/{recording_id}` | Yes | Path `recording_id` | `{"message": "Recording deleted successfully."}` (`200`) | `recordings.delete_recording`; deletes DB row (cascades transcription/segments/action_items; `notes.recording_id -> NULL`) & disk file | `404` not found |

#### Admin RBAC & Audit Logs (`app/routers/admin.py`, `require_admin`)
| Method & Path | Auth | Request Input | Response (`Status`) | Router / Service & DB Operations | Error Cases |
| --- | --- | --- | --- | --- | --- |
| `GET /admin/users` | Admin | Query `q?`, `role?`, `is_active?`, `limit`, `offset` | `AdminUserListResponse` (`200`) | `admin.list_users`; escaped search, filter, paginated user directory (`User` fields only, no private content) | `401`, `403` non-admin or deactivated |
| `PATCH /admin/users/{user_id}/role` | Admin | Path `user_id`; JSON `{ role: "USER" \| "ADMIN" }` | `AdminUserResponse` (`200`) | `admin.update_user_role`; locks actor + target `FOR UPDATE`, prevents self-demotion & last-active-admin removal, writes `admin_audit_logs` atomically | `400`/`409` invalid/last-admin/self, `403`, `404` |
| `PATCH /admin/users/{user_id}/status` | Admin | Path `user_id`; JSON `{ is_active: bool }` | `AdminUserResponse` (`200`) | `admin.update_user_status`; locks actor + target `FOR UPDATE`, blocks self/last-active-admin deactivation, writes `admin_audit_logs` atomically | `400`/`409` invalid/last-admin/self, `403`, `404` |
| `GET /admin/stats` | Admin | None | `AdminStatsResponse` (`200`) | `admin.get_application_stats`; returns aggregate platform counts (`total_users`, `active_users`, `inactive_users`, `admin_users`, `total_recordings`, `total_recording_duration`, `total_notes`, `total_transcriptions`, `transcriptions_by_status`, `total_action_items`, `total_tags`) | `401`, `403` |
| `GET /admin/audit-logs` | Admin | Query `action?`, `actor_q?`, `target_q?`, `date_from?`, `date_to?`, `limit`, `offset` | `AdminAuditLogListResponse` (`200`) | `admin.list_audit_logs`; newest-first paginated query across `admin_audit_logs` with timezone-aware ISO or date bounds | `400`/`422` invalid date range, `403` |

#### Transcriptions, Segments, Subtitles & Transcript AI (`app/routers/transcriptions.py`)
| Method & Path | Auth | Request Input | Response (`Status`) | Router / Service & DB Operations | Error Cases |
| --- | --- | --- | --- | --- | --- |
| `POST /recordings/{recording_id}/transcribe` | Yes | Path `recording_id`; JSON `TranscriptionCreate` (`language?`, `enable_diarization=false`) | `TranscriptionResponse` (`202`) | `transcriptions.create_transcription`; validates recording, file, uniqueness, inserts `Transcription(status="pending")` | `404` recording/file missing, `409` already exists, `422` invalid language |
| `GET /recordings/{recording_id}/transcription` | Yes | Path `recording_id` | `TranscriptionResponse` (`200`) | `transcriptions.get_transcription`; loads `Transcription` + ordered `segments` (with `speaker_label`) | `404` recording or transcription missing |
| `POST /recordings/{recording_id}/transcription/retry` | Yes | Path `recording_id` | `TranscriptionResponse` (`202`) | `transcriptions.retry_transcription`; locks row (`FOR UPDATE`), clears segments, increments `retry_count`, resets status/chunks/timestamps/language | `404` missing recording/transcription/audio, `409` not failed or `retry_count >= 3` |
| `POST /recordings/{recording_id}/notes` | Yes | Path `recording_id`; JSON `TranscriptNoteCreate` (`mode`, `title?`, `segment_ids?`) | `NoteResponse` (`201`) | `transcriptions.create_note_from_transcript`; creates recording-linked `Note`, calls `index_note()` | `404` missing, `409` incomplete/empty, `400` invalid `segment_ids` |
| `PATCH /recordings/{recording_id}/transcription/segments/{segment_id}` | Yes | Path `recording_id`, `segment_id`; JSON `TranscriptSegmentUpdate` (`text`) | `TranscriptSegmentResponse` (`200`) | `transcriptions.update_transcript_segment`; updates `text`, deletes `TranscriptSegmentTranslation` for `segment_id`, rebuilds `full_text`, calls `index_transcript()` | `404` missing, `409` not completed, `422` blank text |
| `GET /recordings/{recording_id}/transcription/export` | Yes | Path `recording_id`; Query `format="txt"\|"srt"\|"vtt"`, `target_language?` (`en`\|`hi`\|`gu`) | `PlainTextResponse` attachment (`200`) | `transcriptions.export_transcription`; `build_translated_export()` or `generate_srt()`/`generate_vtt()`/`full_text` | `422` invalid params, `404` missing/no translations, `409` incomplete/empty/partial translation |
| `POST /recordings/{recording_id}/transcription/translate` | Yes | Path `recording_id`; JSON `SegmentTranslationRequest` (`target_language`, `source_language?`, `force_refresh=false`) | `TranscriptionTranslationResponse` (`200`) | `transcriptions.translate_recording_segments`; calls `translate_transcription_segments()` (caches per batch) | `404` missing, `409` incomplete/no segments, `422`, `502`/`503`/`504` |
| `GET /recordings/{recording_id}/transcription/translations` | Yes | Path `recording_id`; Query `target_language` (`en`\|`hi`\|`gu`) | `TranscriptionTranslationResponse` (`200`) | `transcriptions.get_recording_segment_translations`; calls `get_transcription_translations()` | `404` missing or no stored translations, `409` incomplete/empty |
| `POST /recordings/{recording_id}/transcription/summary` | Yes | Path `recording_id`; JSON `AISummaryRequest` (`language`) | `AISummaryResponse` (`200`) | `transcriptions.create_ai_summary`; verifies owner (`404`), resolves provider, calls `generate_summary()` | `403` AI locked, `404`, `409` incomplete/empty, `422`, `502`/`503`/`504` |
| `POST /recordings/{recording_id}/transcription/ai-notes` | Yes | Path `recording_id`; JSON `AINoteRequest` (`note_type`, `language`, `title?`) | `AINoteResponse` (`200`) | `transcriptions.create_ai_notes`; verifies owner (`404`), resolves provider, calls `generate_ai_notes()` | `403` AI locked, `404`, `409` incomplete/empty, `422`, `502`/`503`/`504` |
| `POST /recordings/{recording_id}/transcription/reindex` | Yes | Path `recording_id` | `TranscriptionResponse` (`200`) | `transcriptions.reindex_recording_transcript`; verifies owner (`404`), calls `index_transcript()`, updates `indexing_status`/`indexed_at` | `403` AI locked, `404`, `409` incomplete, `422`, `502`/`503`/`504` |

#### AI Provider & BYOK Settings (`app/routers/ai_config.py`)
| Method & Path | Auth | Request Input | Response (`Status`) | Router / Service & DB Operations | Error Cases |
| --- | --- | --- | --- | --- | --- |
| `GET /settings/ai` | Yes | None | `UserAIConfigResponse` (`200`) | `ai_config.get_ai_settings`; returns `mode` (`unset`/`default`/`custom`), `ai_access_unlocked`, `ai_lock_reason`, masked key, & `embedding_status` | `401` |
| `PUT /settings/ai` | Yes | JSON `UserAIConfigUpdateRequest` (`extra="forbid"`) | `UserAIConfigResponse` (`200`) | `ai_config.upsert_ai_settings`; SSRF check + AES-256-GCM encrypt (`user_id` AAD), resets `last_test_status = None` on credential/deployment change | `422` validation, `503` missing `AI_CREDENTIALS_ENCRYPTION_KEY` |
| `PATCH /settings/ai/mode` | Yes | JSON `UserAIConfigModeRequest` (`mode` and/or `use_custom_openai`) | `UserAIConfigResponse` (`200`) | `ai_config.switch_ai_mode`; persists `selected_provider` (`default`/`custom`) while keeping saved BYOK creds & chunks | `422` incomplete BYOK / invalid body |
| `POST /settings/ai/test` | Yes | JSON `UserAIConfigTestRequest` (`extra="forbid"`) | `UserAIConfigTestResponse` (`200`) | `ai_config.test_ai_settings_connection`; tests Responses API strict JSON + `3,072`-dim embedding; updates `last_test_status` only on exact saved match (`tested_source == "saved"`) | `422` validation/decrypt, `503` missing encryption key |
| `DELETE /settings/ai` | Yes | None | `UserAIConfigResponse` (`200`) | `ai_config.remove_ai_settings`; deletes `user_ai_configs` row (`mode = "unset"`); preserves notes & `knowledge_chunks` | `401` |
| `POST /settings/ai/reindex` | Yes | Optional JSON `{ force?: bool }` | `KnowledgeReindexJobResponse` (`202`) | `ai_config.reindex_my_knowledge`; enforces unlocked provider, guards one active job per user, queues background re-index job | `403` AI locked, `422`, `503` |
| `GET /settings/ai/reindex/status` | Yes | None | `KnowledgeReindexJobResponse \| null` (`200`) | `ai_config.get_my_reindex_status`; returns latest `KnowledgeReindexJob` for `current_user.id` | `401` |

#### Text-to-Speech, Translation, Search, AI Workspace, RAG & Action Items
| Method & Path | Auth | Request Input | Response (`Status`) | Router / Service & DB Operations | Error Cases |
| --- | --- | --- | --- | --- | --- |
| `GET /tts/voices` | Yes | None | `list[TTSVoiceResponse]` (`200`) | `tts.list_tts_voices`; returns 6 configured Neural voices | `401` |
| `POST /tts/synthesize` | Yes | JSON `TTSSynthesizeRequest` (`text` <= 5000, `voice_name`, `title?`, `source_language?`) | `TTSSynthesizeResponse` (`201`) | `tts.synthesize_speech`; translates if needed, synthesizes MP3, saves disk + `Recording(source="tts")` | `400` empty text/title, `422` bad voice/duration, `502` upstream synthesis failure |
| `POST /translation/translate` | Yes | JSON `TranslationRequest` (`text` <= 5000, `source_language?`, `target_language`) | `TranslationResponse` (`200`) | `translation.translate`; calls `translate_text()` | `422`, `502`, `503`, `504` |
| `GET /search/segments` | Yes | Query `q` (1–200), `page` (>= 1), `page_size` (1–100) | `TranscriptSearchResponse` (`200`) | `search.search_transcript_segments`; NFC + escaped `ilike` on completed user recordings | `422` empty query |
| `GET /search/semantic` | Yes | Query `q` (1–500), `limit` (1–50) | `SemanticSearchResponse` (`200`) | `search.search_semantic`; resolves unlocked provider (`403` if locked), runs `semantic_search()` cosine query & computes `outdated_chunks_count` | `403` AI locked, `422` empty/config, `502`/`503`/`504` |
| `POST /ai-workspace/generate` | Yes | JSON `AIWorkspaceRequest` (`tool`, `text` <= 20000, tool options) | `AIWorkspaceResponse` (`200`) | `ai_workspace.generate_workspace_content`; resolves provider (`403` if locked), scopes `use_openai_config()`, calls `run_ai_workspace()` | `403` AI locked, `422`, `502`/`503`/`504` |
| `POST /ask` | Yes | JSON `RAGRequest` (`question` 1–2000, `limit` 1–10) | `RAGResponse` (`200`) | `rag.ask_my_recordings`; resolves provider inside `generate_rag_answer()` (`semantic_search` + LLM citations) | `403` AI locked, `422`, `502`/`503`/`504` |
| `POST /action-items/extract` | Yes | JSON `ActionItemRequest` (`text` 1–15000) | `ActionItemResponse` (`200`) | `action_items.extract_action_items_endpoint`; resolves provider (`403` if locked), calls `extract_action_items()` | `403` AI locked, `422`, `502`/`503`/`504` |
| `POST /action-items/extract/note/{note_id}` | Yes | Path `note_id` | `SavedContentActionItemResponse` (`200`) | `action_items.extract_from_note`; verifies owned note (`404`), resolves provider, calls `extract_action_items_from_note()` | `403` AI locked, `404` note missing, `422` empty note, `502`/`503`/`504` |
| `POST /action-items/extract/recording/{recording_id}` | Yes | Path `recording_id` | `SavedContentActionItemResponse` (`200`) | `action_items.extract_from_recording`; verifies owned recording (`404`), requires completed transcript + segments, resolves provider, extracts with `start_sec`/`end_sec` | `403` AI locked, `404` recording missing, `422` incomplete/empty, `502`/`503`/`504` |
| `POST /action-items/save` | Yes | JSON `ActionItemCreate` (`note_id` XOR `recording_id`) | `ActionItemRead` (`201`) | `action_items.save_action_item`; validates XOR source & ownership, inserts `ActionItem` | `422` source/timestamp error, `404` target missing, `500` DB error |
| `GET /action-items` | Yes | None | `list[ActionItemRead]` (`200`) | `action_items.get_action_items`; user items newest first | `401` |
| `PATCH /action-items/{action_item_id}` | Yes | Path `action_item_id`; JSON `ActionItemStatusUpdate` (`"pending"\|"completed"`) | `ActionItemRead` (`200`) | `action_items.update_action_item_status`; updates status | `404` missing, `500` DB error |
| `DELETE /action-items/{action_item_id}` | Yes | Path `action_item_id` | Empty (`204 No Content`) | `action_items.delete_action_item`; deletes `ActionItem` | `404` missing, `500` DB error |

---

## 6. Database Design & Entity-Relationship Architecture

Tavya stores all relational, structured (`JSONB`), and vector (`Vector(3072)`) data in a single PostgreSQL 16 database (`pgvector/pgvector:pg16`, exposed locally on host port `5433` backed by external Docker volume `voicenote_pgdata`).

### 6.1 Entity-Relationship Diagram

```mermaid
erDiagram
    USERS ||--o{ NOTES : "owns (CASCADE)"
    USERS ||--o{ RECORDINGS : "owns (CASCADE)"
    USERS ||--o{ TAGS : "owns (CASCADE)"
    USERS ||--o{ ACTION_ITEMS : "owns (CASCADE)"
    USERS ||--o{ ADMIN_AUDIT_LOGS : "actor (RESTRICT)"
    USERS ||--o{ ADMIN_AUDIT_LOGS : "target (SET NULL)"
    USERS ||--o| USER_AI_CONFIGS : "configures BYOK / provider (CASCADE)"
    USERS ||--o{ KNOWLEDGE_REINDEX_JOBS : "queues re-index (CASCADE)"
    RECORDINGS ||--o| TRANSCRIPTIONS : "has one (CASCADE)"
    RECORDINGS ||--o{ NOTES : "optional source (SET NULL)"
    RECORDINGS ||--o{ ACTION_ITEMS : "optional source (CASCADE)"
    NOTES ||--o{ ACTION_ITEMS : "optional source (CASCADE)"
    NOTES }o--o{ TAGS : "note_tags (CASCADE)"
    NOTES ||--o{ KNOWLEDGE_CHUNKS : "optional source (CASCADE)"
    TRANSCRIPTIONS ||--o{ TRANSCRIPT_SEGMENTS : "contains (CASCADE)"
    TRANSCRIPT_SEGMENTS ||--o{ TRANSCRIPT_SEGMENT_TRANSLATIONS : "cached translations (CASCADE)"
    TRANSCRIPT_SEGMENTS ||--o{ KNOWLEDGE_CHUNKS : "optional source (CASCADE)"
```

### 6.2 Complete Table & Column Inventory (13 Tables)

#### 1. `users` (`backend/app/models/user.py`)
| Column | Type | Constraints & Indexes | Purpose |
| --- | --- | --- | --- |
| `id` | `Integer` | PK, `index=True` | Account identifier (`sub` in JWT) |
| `name` | `String(100)` | `NOT NULL` | Display name |
| `email` | `String(255)` | `UNIQUE`, `index=True`, `NOT NULL` | Normalized lowercase login identifier |
| `password_hash` | `String(255)` | `NOT NULL` | Argon2 password digest |
| `role` | `String(20)` | Check `role IN ('USER', 'ADMIN')`, `server_default='USER'`, `index=True`, `NOT NULL` | Role-based access control role |
| `is_active` | `Boolean` | `server_default=true()`, `index=True`, `NOT NULL` | Account activation state |
| `created_at` | `DateTime(timezone=True)` | `server_default=now()`, `NOT NULL` | Registration timestamp |

#### 2. `recordings` (`backend/app/models/recording.py`)
| Column | Type | Constraints & Indexes | Purpose |
| --- | --- | --- | --- |
| `id` | `Integer` | PK, `index=True` | Recording identifier |
| `user_id` | `Integer` | FK `users.id ON DELETE CASCADE`, `index=True`, `NOT NULL` | Owner |
| `title` | `String(255)` | `NOT NULL` | Display title |
| `file_path` | `String(1024)` | `NOT NULL` | Server filesystem path under `AUDIO_STORAGE_DIR` |
| `duration` | `Float` | `CheckConstraint("duration >= 0")`, `NOT NULL` | Duration in seconds (validated via `ffprobe`) |
| `source` | `String(20)` | `CheckConstraint("source IN ('uploaded', 'recorded', 'tts')")`, default `"uploaded"` | Provenance of audio file |
| `created_at` | `DateTime(timezone=True)` | `server_default=now()`, `NOT NULL` | Upload/capture/synthesis timestamp |

#### 3. `transcriptions` (`backend/app/models/transcription.py`)
| Column | Type | Constraints & Indexes | Purpose |
| --- | --- | --- | --- |
| `id` | `Integer` | PK, `index=True` | Job identifier |
| `recording_id` | `Integer` | FK `recordings.id ON DELETE CASCADE`, `UNIQUE`, `index=True`, `NOT NULL` | Enforces 1-to-1 transcription per recording |
| `requested_language` | `String(10)` | `NULL` allowed | Requested locale (`en-IN`, `hi-IN`, `gu-IN`, `hi-en`, `gu-en`) or `NULL` |
| `enable_diarization` | `Boolean` | `server_default=false`, `NOT NULL` | Opt-in `ConversationTranscriber` flag |
| `language` | `String(10)` | `NULL` allowed | Resolved/detected spoken language |
| `status` | `String(20)` | Check `('pending', 'processing', 'completed', 'failed')`, default `"pending"` | Job lifecycle state |
| `error_message` | `Text` | `NULL` allowed | Sanitized worker failure message |
| `retry_count` | `Integer` | Check `retry_count >= 0`, default `0`, `NOT NULL` | Recovery + manual retry counter |
| `total_chunks` | `Integer` | `server_default="0"`, `NOT NULL` | Total 300s chunks produced by worker *(not in API schema)* |
| `completed_chunks` | `Integer` | `server_default="0"`, `NOT NULL` | Checkpointed chunks persisted *(not in API schema)* |
| `last_completed_chunk` | `Integer` | `NULL` allowed | Zero-based index of last persisted chunk |
| `heartbeat_at` | `DateTime(timezone=True)` | `NULL` allowed | Lease liveness timestamp updated by `_Heartbeat` |
| `full_text` | `Text` | `NULL` allowed | Aggregated transcript text |
| `created_at` | `DateTime(timezone=True)` | `server_default=now()`, `NOT NULL` | Queue timestamp |
| `processing_started_at` | `DateTime(timezone=True)` | `NULL` allowed | Claimed lease timestamp / fencing token |
| `completed_at` | `DateTime(timezone=True)` | `NULL` allowed | Completion timestamp |
| `indexing_status` | `String(20)` | `NULL` allowed, `index=True` | Knowledge indexing outcome (`completed` / `failed` / `NULL`) |
| `indexing_error` | `String(500)` | `NULL` allowed | Secret-free sanitized indexing failure message |
| `indexing_attempts` | `Integer` | `server_default="0"`, `NOT NULL` | Auto/retry/manual indexing attempts counter |
| `indexed_at` | `DateTime(timezone=True)` | `NULL` allowed | Last successful knowledge-indexing timestamp |

#### 4. `transcript_segments` (`backend/app/models/transcript_segment.py`)
| Column | Type | Constraints & Indexes | Purpose |
| --- | --- | --- | --- |
| `id` | `Integer` | PK, `index=True` | Segment identifier |
| `transcription_id` | `Integer` | FK `transcriptions.id ON DELETE CASCADE`, `index=True`, `NOT NULL` | Parent transcription |
| `start_sec` | `Float` | `CheckConstraint("start_sec >= 0")`, `NOT NULL` | Start offset in seconds |
| `end_sec` | `Float` | `CheckConstraint("end_sec >= start_sec")`, `NOT NULL` | End offset in seconds |
| `text` | `Text` | `NOT NULL` | Segment transcript text |
| `speaker_label` | `String(64)` | `NULL` allowed | Diarized speaker label (`Guest-1`, `Chunk-1:Guest-1`, etc.) |

#### 5. `transcript_segment_translations` (`backend/app/models/transcript_segment_translation.py`)
| Column | Type | Constraints & Indexes | Purpose |
| --- | --- | --- | --- |
| `id` | `Integer` | PK, `index=True` | Translation row ID |
| `segment_id` | `Integer` | FK `transcript_segments.id ON DELETE CASCADE`, `index=True`, `NOT NULL` | Source transcript segment |
| `target_language` | `String(10)` | Check `target_language IN ('en', 'hi', 'gu')`, `index=True`, `NOT NULL` | Target language |
| `source_language` | `String(10)` | `NULL` allowed | Azure-detected or explicit source language |
| `translated_text` | `Text` | `NOT NULL` | Translated segment text |
| `created_at` / `updated_at` | `DateTime(timezone=True)` | `server_default=now()`, `NOT NULL` | Audit timestamps (`updated_at` has `onupdate=func.now()`) |
| *Unique Constraint* | `uq_segment_translation_segment_target_lang` | `UNIQUE(segment_id, target_language)` | Prevents duplicate cache entries per segment + language |

#### 6. `notes` (`backend/app/models/note.py`)
| Column | Type | Constraints & Indexes | Purpose |
| --- | --- | --- | --- |
| `id` | `Integer` | PK, `index=True` | Note identifier |
| `user_id` | `Integer` | FK `users.id ON DELETE CASCADE`, `index=True`, `NOT NULL` | Owner |
| `recording_id` | `Integer` | FK `recordings.id ON DELETE SET NULL`, `index=True`, `NULL` allowed | Optional link back to source recording |
| `title` | `String(255)` | `NOT NULL` | Note title |
| `content` | `Text` | `NOT NULL`, default `""` | Plain/Markdown fallback note body |
| `content_type` | `String(32)` | `server_default="normal"`, `NOT NULL` | `"normal"` or `"ai_notes"`, `"ai_summary"`, `"ai_rewrite"`, `"ai_translation"`, `"ai_questions"`, `"ai_flashcards"` |
| `structured_content` | `JSONB` | `NULL` allowed | Structured AI payload enabling interactive My Notes rendering |
| `is_favourite` | `Boolean` | default `False`, `NOT NULL` | Favourite marker |
| `created_at` / `updated_at` | `DateTime(timezone=True)` | `server_default=now()`, `onupdate=now()` | Timestamps |

#### 7. `tags` & 8. `note_tags` (`backend/app/models/tag.py`)
- **`tags`:** `id` (PK), `user_id` (FK `users.id ON DELETE CASCADE`, `index=True`), `name` (`String(100)`), `normalized_name` (`String(100)`), `created_at`, plus `UniqueConstraint("user_id", "normalized_name", name="uq_tag_user_normalized_name")`.
- **`note_tags`:** Composite PK (`note_id` FK `notes.id ON DELETE CASCADE`, `tag_id` FK `tags.id ON DELETE CASCADE`).

#### 9. `action_items` (`backend/app/models/action_item.py`)
| Column | Type | Constraints & Indexes | Purpose |
| --- | --- | --- | --- |
| `id` | `Integer` | PK, `index=True` | Action item identifier |
| `user_id` | `Integer` | FK `users.id ON DELETE CASCADE`, `index=True`, `NOT NULL` | Owner |
| `task` | `Text` | `NOT NULL` | Task description |
| `assignee` | `String(255)` | `NULL` allowed | Extracted owner name |
| `deadline` | `String(100)` | `NULL` allowed | Extracted deadline string |
| `priority` | `String(10)` | Check `('high', 'medium', 'low')`, `server_default="medium"` | Task priority |
| `status` | `String(20)` | Check `('pending', 'completed')`, `server_default="pending"` | Task completion state |
| `source_quote` | `Text` | `NULL` allowed | Supporting quote from transcript/note |
| `note_id` / `recording_id` | `Integer` | FKs `ON DELETE CASCADE`, indexed; Check `ck_action_items_single_source` (XOR non-null) | Provenance (either Note or Recording) |
| `start_sec` / `end_sec` | `Float` | `NULL` allowed | Recording timestamp citation bounds |
| `created_at` | `DateTime(timezone=True)` | `server_default=now()`, `NOT NULL` | Creation timestamp |

#### 10. `knowledge_chunks` (`backend/app/models/knowledge_chunk.py`)
| Column | Type | Constraints & Indexes | Purpose |
| --- | --- | --- | --- |
| `id` | `Integer` | PK, `index=True` | Chunk identifier |
| `user_id` | `Integer` | FK `users.id ON DELETE CASCADE`, `index=True`, `NOT NULL` | Owner (tenant filter for vector search) |
| `note_id` | `Integer` | FK `notes.id ON DELETE CASCADE`, `index=True`, `NULL` allowed | Source note (if note chunk) |
| `transcript_segment_id` | `Integer` | FK `transcript_segments.id ON DELETE CASCADE`, `index=True`, `NULL` allowed | Source segment (if recording chunk) |
| `chunk_index` | `Integer` | `NOT NULL` | Zero-based chunk position within note/segment |
| `content` | `Text` | `NOT NULL` | Indexed text chunk (`<= 1000` chars) |
| `embedding` | `Vector(3072)` | `pgvector.sqlalchemy.Vector(3072)`, `NOT NULL` | `text-embedding-3-large` embedding vector |
| `embedding_provider` | `String(16)` | `server_default="default"`, `index=True`, `NOT NULL` | Embedding provider (`"default"` or `"custom"`) |
| `embedding_model` | `String(128)` | `NULL` allowed | Embedding deployment/model name used |
| `embedding_profile_hash` | `String(64)` | `index=True`, `NULL` allowed | Deterministic `SHA-256` of `source\|endpoint\|deployment` |
| `created_at` | `DateTime(timezone=True)` | `server_default=now()`, `NOT NULL` | Indexing timestamp |
| *Constraints* | XOR + Unique | `ck_knowledge_chunks_single_source`, `uq_knowledge_chunks_note_index`, `uq_knowledge_chunks_segment_index` | Exactly one source & deterministic chunk slot |

#### 11. `admin_audit_logs` (`backend/app/models/admin_audit_log.py`)
| Column | Type | Constraints & Indexes | Purpose |
| --- | --- | --- | --- |
| `id` | `Integer` | PK, `index=True` | Immutable audit log identifier |
| `actor_user_id` | `Integer` | FK `users.id ON DELETE RESTRICT`, `index=True`, `NOT NULL` | Admin performing the action |
| `action` | `String(64)` | `index=True`, `NOT NULL` | Action constant (`USER_PROMOTED_TO_ADMIN`, `USER_DEMOTED_TO_USER`, `ACCOUNT_DEACTIVATED`, `ACCOUNT_REACTIVATED`) |
| `target_user_id` | `Integer` | FK `users.id ON DELETE SET NULL`, `index=True`, `NULL` allowed | Affected user account |
| `previous_value` | `String(64)` | `NULL` allowed | Previous role or activation status |
| `new_value` | `String(64)` | `NULL` allowed | New role or activation status |
| `details` | `JSONB` | `NULL` allowed | Allowlisted metadata (`field`, `target_email`) sanitized by `audit_service.py` |
| `created_at` | `DateTime(timezone=True)` | `server_default=now()`, `index=True`, `NOT NULL` | Event timestamp (`ix_admin_audit_logs_created_id_desc`) |

#### 12. `user_ai_configs` (`backend/app/models/user_ai_config.py`)
| Column | Type | Constraints & Indexes | Purpose |
| --- | --- | --- | --- |
| `id` | `Integer` | PK, `index=True` | Config identifier |
| `user_id` | `Integer` | FK `users.id ON DELETE CASCADE`, `UNIQUE`, `index=True`, `NOT NULL` | Owning user |
| `selected_provider` | `String(16)` | Check `selected_provider IS NULL OR selected_provider IN ('default', 'custom')` | Explicit provider selection (`NULL` = unset/locked) |
| `use_custom_openai` | `Boolean` | `server_default=false()`, `NOT NULL` | Legacy/compatibility flag mirroring `selected_provider == 'custom'` |
| `azure_openai_endpoint` | `String(500)` | `NULL` allowed | Normalized SSRF-validated HTTPS Azure OpenAI base URL |
| `encrypted_api_key` | `Text` | `NULL` allowed | AES-256-GCM ciphertext token (`v1:<base64(nonce+ct)>`) bound to `user_id` |
| `api_key_last4` | `String(8)` | `NULL` allowed | Last 4 characters used for masked display |
| `chat_deployment` | `String(128)` | `NULL` allowed | Custom chat deployment name |
| `embedding_deployment` | `String(128)` | `NULL` allowed | Custom embedding deployment name |
| `last_tested_at` | `DateTime(timezone=True)` | `NULL` allowed | Last saved-credential verification timestamp |
| `last_test_status` | `String(32)` | `NULL` allowed | Verification state (`"valid"`, `"invalid"`, or `NULL`) |
| `created_at` / `updated_at` | `DateTime(timezone=True)` | `server_default=now()`, `onupdate=now()` | Audit timestamps |

#### 13. `knowledge_reindex_jobs` (`backend/app/models/knowledge_reindex_job.py`)
| Column | Type | Constraints & Indexes | Purpose |
| --- | --- | --- | --- |
| `id` | `Integer` | PK, `index=True` | Re-index job identifier |
| `user_id` | `Integer` | FK `users.id ON DELETE CASCADE`, `index=True`, `NOT NULL` | Owning user (unique active partial index `ix_knowledge_reindex_jobs_one_active_per_user`) |
| `status` | `String(20)` | Check `status IN ('pending', 'processing', 'completed', 'failed')`, `server_default='pending'`, `index=True` | Job lifecycle state |
| `force` | `Boolean` | `server_default=false()`, `NOT NULL` | Whether all items or only outdated/failed items are queued |
| `target_provider` / `target_model` / `target_profile_hash` | `String(16/128/64)` | `NOT NULL` | Embedding profile snapshot enforced across all items in the job |
| `total_items` / `processed_items` / `succeeded_items` / `failed_items` | `Integer` | `server_default="0"`, `NOT NULL` | Item-level progress counters |
| `total_chunks` / `processed_chunks` | `Integer` | `server_default="0"`, `NOT NULL` | Chunk-level progress counters |
| `error_message` / `retry_count` | `String(500)` / `Integer` | `NULL` / `server_default="0"` | Sanitized error detail and recovery retry count |
| `processing_started_at` / `heartbeat_at` / `created_at` / `completed_at` | `DateTime(timezone=True)` | `created_at server_default=now()` | Worker lease fencing, heartbeat, and completion timestamps |

### 6.3 Alembic Migration Chain (17 Revisions)

1. `13d0192e2e1e` — Create `users` and `notes`
2. `473dbcc16c8e` — Create `recordings`
3. `8a1b860429f8` — Create `transcriptions` and `transcript_segments`
4. `aefe6eefe24b` — Add `transcriptions.processing_started_at`
5. `92dc63b82671` — Add `notes.recording_id` (`ON DELETE SET NULL`)
6. `1543cf30e0be` — Create `tags` and `note_tags`
7. `c4e8b7a91d20` — Add `notes.content_type` and `notes.structured_content` (`JSONB`)
8. `0b2ed959b641` — Create `knowledge_chunks` (`Vector(3072)`)
9. `6e04918be66b` — Create `action_items`
10. `e7e32ead7635` — Add `total_chunks`, `completed_chunks`, `last_completed_chunk`, `heartbeat_at` to `transcriptions`
11. `f3a8b91c4d02` — Create `transcript_segment_translations`
12. `a7c9d21f4b18` — Add `transcriptions.enable_diarization` and `transcript_segments.speaker_label`
13. `b8f4c12e9a31` — Add `users.role`, `users.is_active`, and `ck_users_role`
14. `c9e2a41d7f08` — Create `admin_audit_logs` table and indexes
15. `d4f1a8c2b903` — Create `user_ai_configs` and add embedding/indexing tracking columns to `knowledge_chunks` and `transcriptions`
16. `e5a7c91f3b24` — Create `knowledge_reindex_jobs` table with one-active-job-per-user partial unique index
17. `f6b8d30a1c42` (**head**) — Add `user_ai_configs.selected_provider` (`ck_user_ai_configs_selected_provider`) and backfill existing rows

**Schema / Migration Audit Findings:**
- `backend/alembic/env.py` imports all 12 ORM model classes (`User`, `Note`, `Recording`, `Tag`, `Transcription`, `TranscriptSegment`, `TranscriptSegmentTranslation`, `KnowledgeChunk`, `KnowledgeReindexJob`, `ActionItem`, `AdminAuditLog`, `UserAIConfig`) across all 13 database tables.
- Migration `0b2ed959b641` does not run `op.execute("CREATE EXTENSION IF NOT EXISTS vector")`, assuming the `vector` extension is pre-created in Postgres.
- `pgvector` Python package is omitted from `backend/requirements.txt`.
- Because `Vector(3072)` exceeds pgvector's 2,000-dimension limit for `vector` HNSW/IVFFlat indexes (without `halfvec` casting), `knowledge_chunks.embedding` uses an exact sequential scan scoped per `user_id` rather than an ANN index.

---

## 7. Testing, Verification & Current Project Health

### 7.1 Automated Backend Test Suite (`pytest`)
- **Strict Isolation (`backend/tests/conftest.py`):** Requires `TEST_DATABASE_URL` pointing strictly to `voicenote_test` (exits `returncode=2` if missing or targeting `voicenote`), sets test env vars before importing `app.*`, verifies `current_database() == 'voicenote_test'` before truncating tables, clears Azure credentials, redirects `AUDIO_STORAGE_DIR` to `tmp_path`, and autouse-blocks real Azure Speech & Translator SDK/HTTP calls.
- **Suite Inventory (30 modules including RBAC, Audit Logs, Speech STT, BYOK, Re-Indexing & Access Gating):**
  - Core, Auth & RBAC: `test_health.py`, `test_auth.py`, `test_admin_api.py`, `test_admin_audit_logs.py`
  - Notes, Tags & Keyword Search: `test_notes_and_tags.py`, `test_search.py`
  - Audio & Subtitles: `test_recordings.py`, `test_audio_chunking_service.py`, `test_subtitle_service.py`
  - Speech, Languages, Worker & Transcriptions API: `test_transcription_languages.py`, `test_azure_speech_service.py`, `test_transcription_worker.py`, `test_transcriptions_api.py`
  - Translation: `test_azure_translation_service.py`, `test_segment_translation_service.py`
  - AI Services, Workspace & Action Items: `test_ai_errors.py`, `test_azure_openai_service.py`, `test_ai_notes_service.py`, `test_ai_summary_service.py`, `test_ai_rewrite_service.py`, `test_ai_question_service.py`, `test_ai_flashcard_service.py`, `test_ai_workspace_service.py`, `test_ai_workspace_api.py`, `test_action_item_service.py`, `test_action_items_api.py`
  - BYOK, Re-Indexing & Access Gating: `test_user_ai_config.py`, `test_byok_integration.py`, `test_reindex_jobs.py`, `test_ai_access_gating.py`
- **Latest Verified Result (at commit `7ca6df1`):** **457 passed, 1 skipped** in `125.17s` against `voicenote_test` (the single skipped test is `test_w22_process_transcription_rejects_symlink_escape`, skipped cleanly on Windows when symlink creation lacks OS privilege `WinError 1314`).
- *(Earlier milestones: `400 passed, 1 skipped` across 26 modules at `bc390a6`, and `376 passed, 1 skipped` across 24 modules at `7e42b95`.)*

### 7.2 Frontend Verification Status
- **Typography Lint (`npm run lint:type`):** **Passed** with `0` typography rule violations (`scripts/lint-type.js`).
- **Production Build:** `npm run build` (`vite build` in `voicenote/frontend`) **passed** (`1777 modules transformed`, `5.77s`).
- **Missing Automation:** `frontend/package.json` includes `dev`, `build`, `preview`, and `lint:type`—no automated unit (`vitest`) or E2E (`playwright`) test runner is committed.

### 7.3 Automated vs. Manual vs. Unverified Coverage

| Area | Automated Backend Tests | Live / Manual Browser Checks | Unverified / Untested Gaps |
| --- | --- | --- | --- |
| Auth, Notes, Tags, Favourites, Search | Covered (`test_auth`, `test_notes_and_tags`, `test_search`) | End-to-end CRUD & Favourites verified live against `:8000` + `:5173` | `GET /notes/` wildcard escaping & pagination gaps |
| Recordings, Recorder, Upload & Subtitles | Covered (`test_recordings`, `test_transcription_worker`, `test_subtitle_service`, `test_transcriptions_api`) | Live record, playback, `tavya-*.webm` download, upload & delete verified | Multi-chunk long-audio live Azure E2E; symlink test on Windows |
| Multilingual Auto-Detect, Gujarati TTS & Code-Mixed Speech | Mocked SDK + Continuous LID unit/API checks (`test_azure_speech_service`, `test_transcription_languages`) | Live TTS (`gu-IN` -> RecordingDetail language pre-select) + live Azure TTS/STT samples (`gu-IN`, `hi-IN`, `en-IN`, `gu-en`) verified | Real-world noisy multi-speaker meetings with rapid overlapping turns |
| Diarization & Segment Translation | Covered with mocked Azure SDK (`400 passed`) | Historical live test noted `Guest-1` clustering on short 10s clips | Long multi-speaker live evaluation |
| AI Workspace, Semantic Search & Ask My Recordings | Mocked OpenAI unit/API tests + indexing hook tests | Live browser verification of Semantic Search & Ask My Recordings (`bc390a6`) | Dedicated unit/integration tests directly for `rag_service.py` & `GET /search/semantic` cosine ordering |
| Action Items | Covered (`test_action_item_service`, `test_action_items_api`) | Dashboard/AI extraction live HTTP verified | Full interactive Action Items edge-case QA |
| **RBAC, Admin Console & Audit Logs** | Covered (`test_admin_api`, `test_admin_audit_logs`, cross-user isolation, `FOR UPDATE` guards) | Live Admin Dashboard, User Management mutations, Audit Log filters/pagination, and Admin Profile verified | Rate limiting & server-side JWT `token_version` revocation |
| **BYOK, Re-Indexing & Access Gating** | Covered (`test_user_ai_config`, `test_byok_integration`, `test_reindex_jobs`, `test_ai_access_gating`) | Settings BYOK UI & real Azure Test Connection verified | Dedicated frontend unit/E2E assertions for `AiLockedState` |
| **Text-to-Speech (`routers/tts.py`)** | **Zero dedicated pytest modules** | Verified live via Gujarati TTS (`source="tts"`) & playback | Dedicated mocked `tts.py` unit + API integration tests |

### 7.4 Known Security, Error-Handling & Operational Risks
1. **`pgvector` missing from `backend/requirements.txt`:** Fresh installs from `requirements.txt` fail on `KnowledgeChunk` import / Alembic migration `0b2ed959b641`.
2. **Hardcoded CORS in `app/main.py`:** `allow_origins=["http://localhost:5173"]` blocks deployed domains unless made configurable via `Settings`.
3. **Unescaped `LIKE` & unpaginated `GET /notes/`:** Unlike `GET /search/segments`, `GET /notes/?q=` does not escape `%`/`_`/`\` or paginate results.
4. **Broad `502` error catching in `POST /tts/synthesize`:** `routers/tts.py` catches generic `Exception` instead of distinguishing timeouts/unavailable states or cleaning partial translation issues carefully.
5. **No rate limiting:** Registration, login, upload, TTS, and expensive Azure OpenAI/Translator endpoints have no throttling/quota checks.
6. **Sample audio / dump files in workspace:** Non-code artifacts (`voicenote/voicenote_backup.dump`, sample `.wav`/`.m4a` files in `voicenote/backend/`) exist in the local workspace and are gitignored by `*.dump`/`*.wav`/`*.m4a`.
7. **Best-effort sync indexing during single-item CRUD:** Full-library re-indexing now runs asynchronously via PostgreSQL `knowledge_reindex_jobs` (`reindex_worker.py` + `embedding_service.py` batching), while single-note create/update and transcript segment edit still attempt best-effort indexing inline (caught & rolled back on failure/lock so edits succeed).

---

## 8. Phase 11 Preparation — Deployment & RBAC Analysis

*(RBAC and Admin Audit Logs from this analysis were implemented in commit `a541ad7`, followed by BYOK, background re-indexing, and AI access gating in `7ca6df1`; production Azure cloud deployment remains a future task.)*

### 8.1 Post-Phase-10 Implementation — BYOK, Background Re-Indexing & AI Access Gating (`7ca6df1`)
- **Provider Selection & Gating:** `user_ai_configs.selected_provider` (`'default'` | `'custom'` | `NULL`) enforces explicit provider opt-in before unlocking OpenAI endpoints or background embedding workers (`403 Forbidden` via `AIWorkspaceLockedError`, without signing users out). Non-OpenAI routes (auth, notes/tags, audio upload/stream/playback, transcription CRUD/export/translation, `/search/segments`, Neural TTS, saved action items) stay unlocked.
- **Encrypted BYOK & SSRF Safeguards:** Saved API keys use AES-256-GCM bound to `user_id` (`AI_CREDENTIALS_ENCRYPTION_KEY`) and fail closed if unconfigured. User endpoints are restricted to HTTPS Azure OpenAI / Cognitive Services suffixes with private/loopback DNS blocking and redirects disabled. Connection tests verify both v1 Responses JSON schema output and 3,072-dim embeddings; credential edits clear verification (`last_test_status = None`), runtime `401`/`403`/`404` failures invalidate BYOK (`last_test_status = 'invalid'`) across routes and workers without fallback to Default AI, while transient timeouts/`429`/`5xx` leave BYOK valid.
- **Asynchronous Batched Re-Indexing:** `knowledge_reindex_jobs` queues per-user re-indexing via `POST /settings/ai/reindex` (`202 Accepted`), processed inside `transcription_worker.run_worker()` via `reindex_worker.py` using bounded batches (`16` items / `24,000` chars), `Retry-After` backoff, 3,072-dim checks, lease heartbeats, mid-job config-change detection, and automatic yielding when pending transcriptions arrive.

### 8.2 Production Deployment Considerations
- **Dependency & Migration Hygiene:** Add `pgvector` to `backend/requirements.txt`, add `op.execute("CREATE EXTENSION IF NOT EXISTS vector")` (safe preflight), keep all ORM models registered in `backend/alembic/env.py` (which now imports `ActionItem` and `AdminAuditLog` alongside the earlier models), and run `alembic upgrade head` in a release hook before starting API/worker containers.
- **Containerization & Process Topology:** Run separate containers/services behind a reverse proxy (HTTPS termination, e.g., Nginx/Caddy/Azure Container Apps):
  1. `frontend` static bundle served by CDN/Nginx (`dist/` built with production `VITE_API_BASE_URL`).
  2. `api` (`uvicorn`/`gunicorn` workers, configurable `CORS_ORIGINS` env setting).
  3. `worker` (`python -m app.worker.transcription_worker`) supervised with automatic restart on crash.
  4. `db` (`pgvector/pgvector:pg16` with managed volume snapshots & tested restore drills).
- **Audio Storage Scaling:** Local `AUDIO_STORAGE_DIR` works for single-host Docker mounts; scaling API and worker across separate nodes requires shared network storage (NFS/Azure Files) or migrating `storage_service.py` to Azure Blob Storage with signed SAS or backend streaming.
- **Observability & Background Indexing:** Consider moving `index_note` / `index_transcript` out of synchronous request threads into a lightweight job queue or FastAPI `BackgroundTasks` (with retry tracking), and add structured JSON logs + metrics for worker leases, queue depth, and Azure latency.

### 8.3 Role-Based Access Control (RBAC) Analysis & Implementation Summary

#### Implemented Authentication & Authorization (`a541ad7`)
- **Authentication:** Stateless HS256 Bearer JWTs (`sub=user_id`, `exp=now + 30m`) backed by Argon2 password hashes in `users`.
- **Authorization & Roles (`USER` / `ADMIN`):** Migration `b8f4c12e9a31` added `users.role` (`USER` default, `ck_users_role`) and `users.is_active` (`true` default), plus `admin_audit_logs` in `c9e2a41d7f08`. Public `/auth/register` always creates `USER` accounts; `get_current_user` reads `role` and `is_active` fresh from PostgreSQL and rejects deactivated accounts with `403 Forbidden`; `/admin/*` endpoints require `require_admin` with `FOR UPDATE` row locking and last-active-admin protection, bootstrapped via `scripts/create_admin.py`.
- **Ownership guarantee preserved:** Even `ADMIN` users cannot inspect another user's private notes, tags, recordings, transcriptions, segments, translations, knowledge chunks, semantic search results, RAG answers, or action items through workspace routes (`user_id == current_user.id` still enforces `404` isolation).

> **Historical Pre-Implementation Analysis Note:** The design subsections below (`Is an Admin Role Needed?`, `Recommended Role Permissions Matrix`, `Endpoints Requiring Authorization Enhancements`, and `Database Changes Required for RBAC`) reflect the pre-Phase-11 architectural proposal drafted before commit `a541ad7` (which originally proposed lowercase `"user"`/`"admin"` values, `String(32)`, and a generic `require_roles` helper). They are preserved for historical context alongside the actual implemented design above (`USER`/`ADMIN` uppercase roles, `String(20)`, `require_admin`, `b8f4c12e9a31`, and `c9e2a41d7f08`).

#### Is an Admin Role Needed? What Roles Make Sense? *(Historical Pre-Implementation Proposal)*
- **For a strictly personal workspace:** Only a single standard user role (`"user"`) is strictly required—owner-only filtering already isolates users securely.
- **When scaling to managed production or shared/team deployments:** Adding RBAC prevents all users from needing host/DB shell access for operations and enables safe content governance. A clean 2-to-3 role hierarchy works best:
  - **`user` (default):** Full CRUD/AI/transcription access strictly on owned records (`user_id == current_user.id`), bounded by configurable quotas.
  - **`support` / `moderator` (optional):** Read-only operational diagnostics (job health, metadata without transcript plaintext unless authorized) or disabling abusive accounts.
  - **`admin`:** System-wide user management (activate/deactivate users, change roles, inspect aggregate system/worker health, optional compliance/abuse deletion).

#### Recommended Role Permissions Matrix
| Capability | `user` (Owner) | `admin` |
| --- | --- | --- |
| Auth (`/auth/register`, `/auth/login`, `/auth/me`) | Self only (`register` assigns `user` only, never `admin`) | Self + admin user management (`/admin/users`) |
| Own Notes, Tags, Recordings, AI Workspace, RAG, Action Items | Full access (`user_id == current_user.id`) | Own resources + explicit `/admin/*` moderation/support endpoints (avoid silent bypass on personal routes) |
| Other Users' Private Audio / Transcripts / Notes | Denied (`404`) | Denied on regular routes unless explicitly audited/granted via dedicated `/admin/...` route |
| Worker / System Monitoring / Stuck Job Inspection | Denied (`403`) | Allowed (`GET /admin/transcriptions/stats`, force-fail/requeue controls) |

#### Endpoints Requiring Authorization Enhancements
- **Keep existing owner checks (`user_id == current_user.id`)** on all existing routes: `/notes/*`, `/tags/*`, `/recordings/*`, `/tts/*`, `/translation/*`, `/search/*`, `/ai-workspace/*`, `/ask`, `/action-items/*`.
- **Add new dependency guards in `app/dependencies.py`:**
  - Require `user.is_active` inside `get_current_user` (so suspended accounts cannot continue using existing 30-minute JWTs).
  - Add `require_roles(*allowed_roles)` (`Depends(require_roles("admin"))` returning `403 Forbidden`) for any new `/admin/*` endpoints.
- **Never trust client-supplied role fields during registration:** `UserRegister` must remain role-free; admin bootstrapping must happen via CLI/seed/existing admin only.

#### Database Changes Required for RBAC
1. Add to `users`:
   - `role: String(32), nullable=False, server_default="user"` + `CheckConstraint("role IN ('user', 'admin')")`
   - `is_active: Boolean, nullable=False, server_default=true()`
   - Optional `token_version: Integer` (allows immediate JWT revocation on password change or role downgrade).
2. Create an additive Alembic migration after `a7c9d21f4b18`.
3. Optionally include `role` in `UserResponse` (for UI visibility) and keep `get_current_user` reading `user.role` and `user.is_active` directly from PostgreSQL (authoritative per-request check rather than stale JWT claims).

#### Security Risks to Address Before Deployment
- **CORS Lockdown:** Move `allow_origins` out of `main.py` into `Settings`.
- **Rate Limiting & Quota Guards:** Protect `/auth/login`, `/auth/register`, `/recordings/upload`, `/ai-workspace/generate`, `/tts/synthesize`, and `/recordings/{id}/transcription/*` against brute force and Azure bill exhaustion.
- **Refresh Tokens / Logout Revocation:** Stateless 30-minute JWTs remain valid until expiry even after user logout (`localStorage.removeItem`) unless server-side revocation (`token_version` / blocklist) is added.
- **SQL Wildcard Escaping on Notes Search:** Apply the same backslash-escaping helper used in `routers/search.py` to `GET /notes/?q=`.
- **Strict Non-Admin Default & Audit Logging:** Record audit events whenever privileged/admin actions mutate user state or inspect system jobs.

---

## 9. Assumptions, Unknowns & Documentation Verification Log

### Assumptions & Unknowns
1. **Git Phase Grouping (Phases 0–4 and 5–6):** Commits prior to Phase 7 were squashed into `afa2ea2` (`feat: complete VoiceNote phases 0-4`), `d6bcddf`, and `5935062`, so exact per-phase commit hashes inside Phases 0–4 and Phase 5–6 cannot be separated from Git history alone; phase boundaries were reconstructed from the ordered Alembic revisions (`13d0192e2e1e` -> `a7c9d21f4b18`), `Stage2WorkspacePages.jsx`, and `README.md`.
2. **Live Azure Runtime Behavior:** Automated tests mock Azure Speech, Azure Translator, and Azure OpenAI SDK calls; live multi-speaker separation on longer recordings, live code-mixed (`hi-en`/`gu-en`) transcription, and live Recording 228 Meeting Notes output with real Azure services remain externally verified only when manually triggered against live Azure credentials.
3. **Deleted Early Scripts:** `backend/test_azure_speech.py` appeared in initial commit `afa2ea2` and is no longer present at HEAD (`7e42b95`).

### Verification Performed Before Updating This Document
- **File Paths Verified:** Every backend model, schema, router, core utility, worker, migration, service, CLI script, test module, config template, and frontend page/component/hook/API path cited in this document was directly verified in `c:/Users/hirva/Documents/Hirva_Project/VoiceNote/voicenote/`.
- **API & Schema Parity:** All REST endpoints (55 router endpoints across 13 routers + `/health`), HTTP methods, request schemas, response models, error status codes, and constraints were matched directly against `backend/app/routers/*.py` and `backend/app/schemas/*.py`.
- **Database Parity:** All 13 database tables (`12` ORM model classes + `note_tags`), column definitions, constraints, and all 17 Alembic migrations (`13d0192e2e1e` through `f6b8d30a1c42`) were verified directly against `backend/app/models/*.py` and `backend/alembic/versions/*.py`.
- **Test Parity (`7ca6df1`):** Verified directly against `voicenote_test` (`457 passed, 1 skipped` in `125.17s`), `npm run lint:type` (`0` violations), and `npm run build` (`1777 modules transformed`, `5.77s`).
- **Secrets Hygiene:** Real `.env` and `.env.test` contents were never opened or reproduced; only variable names and placeholder conventions from `.env.example` and `config.py` are documented.
