import logging
from typing import AsyncIterator, List, Dict

from openai import AsyncOpenAI

from app.core.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()

_client: AsyncOpenAI | None = None


def get_openai_client() -> AsyncOpenAI:
    global _client
    if _client is None:
        _client = AsyncOpenAI(api_key=settings.openai_api_key)
    return _client


SYSTEM_PROMPT = """You are a helpful company policy assistant. 
Answer questions strictly based on the provided document context.
If the answer is not in the context, say so clearly and do not fabricate information.
Be concise, professional, and cite the source when relevant."""


async def stream_rag_response(
    query: str,
    context: str,
    history: List[Dict[str, str]],
) -> AsyncIterator[str]:
    """Stream an LLM response using RAG context and chat history."""
    client = get_openai_client()

    messages = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {
            "role": "system",
            "content": f"Relevant company policy context:\n\n{context}",
        },
        *history,
        {"role": "user", "content": query},
    ]

    stream = await client.chat.completions.create(
        model="gpt-4o-mini",
        messages=messages,
        stream=True,
        temperature=0.3,
        max_tokens=1024,
    )

    async for chunk in stream:
        delta = chunk.choices[0].delta.content
        if delta:
            yield delta
