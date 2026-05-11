import logging
from typing import List

from langchain_core.documents import Document

from app.core.config import get_settings
from app.db.database import get_vectorstore

logger = logging.getLogger(__name__)
settings = get_settings()


def retrieve_context(query: str) -> List[Document]:
    """Retrieve the top-k most relevant chunks for a query."""
    vectorstore = get_vectorstore()
    retriever = vectorstore.as_retriever(
        search_type="similarity",
        search_kwargs={"k": settings.top_k_results},
    )
    docs = retriever.invoke(query)
    logger.debug("Retrieved %d chunks for query.", len(docs))
    return docs


def format_context(docs: List[Document]) -> str:
    parts = []
    for i, doc in enumerate(docs, 1):
        source = doc.metadata.get("source", "unknown")
        parts.append(f"[{i}] (Source: {source})\n{doc.page_content}")
    return "\n\n---\n\n".join(parts)
