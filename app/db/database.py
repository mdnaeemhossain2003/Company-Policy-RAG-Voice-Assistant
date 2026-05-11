import logging
from langchain_postgres import PGVector
from langchain_openai import OpenAIEmbeddings
from app.core.config import get_settings

logger = logging.getLogger(__name__)

settings = get_settings()

COLLECTION_NAME = "company_policies"

_vectorstore: PGVector | None = None


def get_embeddings() -> OpenAIEmbeddings:
    return OpenAIEmbeddings(
        model="text-embedding-3-small",
        api_key=settings.openai_api_key,
    )


def get_vectorstore() -> PGVector:
    global _vectorstore
    if _vectorstore is None:
        _vectorstore = PGVector(
            embeddings=get_embeddings(),
            collection_name=COLLECTION_NAME,
            connection=settings.database_url,
            use_jsonb=True,
        )
        logger.info("PGVector vectorstore initialized.")
    return _vectorstore


async def init_db() -> None:
    """Create pgvector extension and tables on startup."""
    try:
        import psycopg
        conn_str = settings.database_url.replace(
            "postgresql+psycopg://", "postgresql://"
        )
        async with await psycopg.AsyncConnection.connect(conn_str) as conn:
            await conn.execute("CREATE EXTENSION IF NOT EXISTS vector;")
            await conn.commit()
        logger.info("pgvector extension ensured.")
        # Initialise vectorstore (creates table if not exists)
        get_vectorstore()
    except Exception as exc:
        logger.error("DB init failed: %s", exc)
        raise
