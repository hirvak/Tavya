
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.routers import (
    admin,
    ai_config,
    auth,
    notes,
    recordings,
    transcriptions,
    tts,
    translation,
    search,
    tags,
    ai_workspace,
    rag,
    action_items,
)


app = FastAPI(
    title="VoiceNote API",
    description="Speech-to-text, text-to-speech and note-taking application.",
    version="1.0.0",
)


app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)


app.include_router(admin.router)
app.include_router(ai_config.router)
app.include_router(auth.router)
app.include_router(notes.router)
app.include_router(recordings.router)
app.include_router(transcriptions.router)
app.include_router(tts.router)
app.include_router(translation.router)
app.include_router(search.router)
app.include_router(tags.router)
app.include_router(ai_workspace.router)
app.include_router(rag.router)
app.include_router(action_items.router)
@app.get("/health")
def health_check():
    return {"status": "healthy"}
