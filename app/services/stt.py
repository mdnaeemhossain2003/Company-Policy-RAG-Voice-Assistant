import logging
from openai import AsyncOpenAI
from app.core.config import get_settings
from app.services.llm import get_openai_client

logger = logging.getLogger(__name__)
settings = get_settings()


async def transcribe_audio(audio_bytes: bytes, filename: str = "audio.webm") -> str:
    """Transcribe audio bytes using OpenAI Whisper-1."""
    client: AsyncOpenAI = get_openai_client()

    # Wrap bytes in a file-like tuple for the API
    response = await client.audio.transcriptions.create(
        model="whisper-1",
        file=(filename, audio_bytes, "audio/webm"),
        response_format="text",
    )
    transcript = response.strip() if isinstance(response, str) else response
    logger.info("Transcription complete: %s chars", len(str(transcript)))
    return str(transcript)
