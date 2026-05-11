import logging
import uuid
from urllib.parse import quote

from fastapi import APIRouter, UploadFile, File, Form, HTTPException
from fastapi.responses import StreamingResponse, Response
from pydantic import BaseModel

from app.rag.retriever import retrieve_context, format_context
from app.services.llm import stream_rag_response
from app.services.stt import transcribe_audio
from app.services.tts import synthesize_speech
from app.services.history import get_history, add_message, clear_history

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/chat", tags=["chat"])


# ── Text chat ──────────────────────────────────────────────────────────────────

class TextChatRequest(BaseModel):
    message: str
    session_id: str = ""


@router.post("/text")
async def text_chat(body: TextChatRequest):
    """Accept text input, return streaming SSE text response."""
    session_id = body.session_id or str(uuid.uuid4())

    docs = retrieve_context(body.message)
    context = format_context(docs)
    history = get_history(session_id)

    full_response: list[str] = []

    async def event_stream():
        async for token in stream_rag_response(body.message, context, history):
            full_response.append(token)
            yield f"data: {token}\n\n"
        # Persist to history after full response collected
        add_message(session_id, "user", body.message)
        add_message(session_id, "assistant", "".join(full_response))
        yield "data: [DONE]\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "X-Session-Id": session_id,
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


# ── Voice chat ─────────────────────────────────────────────────────────────────

@router.post("/voice")
async def voice_chat(
    audio: UploadFile = File(...),
    session_id: str = Form(default=""),
):
    """Accept audio input → STT → RAG → LLM → TTS → return MP3."""
    session_id = session_id or str(uuid.uuid4())

    # 1. Transcribe
    audio_bytes = await audio.read()
    try:
        transcript = await transcribe_audio(audio_bytes, audio.filename or "audio.webm")
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"STT failed: {exc}")

    if not transcript:
        raise HTTPException(status_code=400, detail="Could not transcribe audio.")

    # 2. Retrieve context
    docs = retrieve_context(transcript)
    context = format_context(docs)
    history = get_history(session_id)

    # 3. Collect full LLM response (needed for TTS)
    tokens: list[str] = []
    async for token in stream_rag_response(transcript, context, history):
        tokens.append(token)
    llm_response = "".join(tokens)

    # 4. Persist history
    add_message(session_id, "user", transcript)
    add_message(session_id, "assistant", llm_response)

    # 5. TTS
    try:
        audio_out = await synthesize_speech(llm_response)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"TTS failed: {exc}")

    safe_transcript = quote(transcript[:200])

    return Response(
        content=audio_out,
        media_type="audio/mpeg",
        headers={
            "X-Session-Id": session_id,
            "X-Transcript": safe_transcript,  # percent-encoded for header safety
        },
    )


# ── Session management ─────────────────────────────────────────────────────────

@router.delete("/history/{session_id}")
async def delete_history(session_id: str):
    clear_history(session_id)
    return {"message": "History cleared.", "session_id": session_id}
