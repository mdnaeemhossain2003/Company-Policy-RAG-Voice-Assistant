import logging
from openai import AsyncOpenAI
from app.core.config import get_settings
from app.services.llm import get_openai_client

logger = logging.getLogger(__name__)
settings = get_settings()


async def synthesize_speech(text: str) -> bytes:
    """Convert text to speech using OpenAI TTS. Returns MP3 bytes."""
    client: AsyncOpenAI = get_openai_client()

    response = await client.audio.speech.create(
        model="tts-1",
        voice=settings.tts_voice,
        input=text,
        response_format="mp3",
    )
    audio_bytes = response.content
    logger.info("TTS synthesized %d bytes.", len(audio_bytes))
    return audio_bytes
