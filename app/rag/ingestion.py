import logging
from pathlib import Path
from typing import List

from langchain_text_splitters import RecursiveCharacterTextSplitter
from langchain_community.document_loaders import PyPDFLoader, TextLoader
from langchain_core.documents import Document

from app.core.config import get_settings
from app.db.database import get_vectorstore

logger = logging.getLogger(__name__)
settings = get_settings()


SUPPORTED_EXTENSIONS = {".pdf", ".txt", ".md"}


def _load_document(file_path: str) -> List[Document]:
    ext = Path(file_path).suffix.lower()
    if ext == ".pdf":
        loader = PyPDFLoader(file_path)
    elif ext in {".txt", ".md"}:
        loader = TextLoader(file_path, encoding="utf-8")
    else:
        raise ValueError(f"Unsupported file type: {ext}")
    return loader.load()


def _split_documents(docs: List[Document]) -> List[Document]:
    splitter = RecursiveCharacterTextSplitter(
        chunk_size=settings.chunk_size,
        chunk_overlap=settings.chunk_overlap,
        separators=["\n\n", "\n", ". ", " ", ""],
    )
    return splitter.split_documents(docs)


async def ingest_document(file_path: str, filename: str) -> int:
    """Load, chunk, embed and store a document. Returns chunk count."""
    logger.info("Ingesting document: %s", filename)
    raw_docs = _load_document(file_path)

    for doc in raw_docs:
        doc.metadata["source"] = filename

    chunks = _split_documents(raw_docs)
    vectorstore = get_vectorstore()
    vectorstore.add_documents(chunks)

    logger.info("Stored %d chunks for '%s'", len(chunks), filename)
    return len(chunks)
