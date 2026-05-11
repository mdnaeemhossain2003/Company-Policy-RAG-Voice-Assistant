# Company Policy RAG Assistant

Voice & text RAG system over company documents — FastAPI + pgvector + OpenAI.

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                      Browser (HTML/CSS/JS)               │
│                                                         │
│  Text mode: textarea → SSE streaming text response      │
│  Voice mode: MediaRecorder → MP3 audio response         │
└───────────────────┬─────────────────────────────────────┘
                    │ HTTP / SSE
┌───────────────────▼─────────────────────────────────────┐
│                   FastAPI Server                         │
│                                                         │
│  POST /api/documents/upload  →  ingest pipeline         │
│  POST /api/chat/text         →  SSE streaming response  │
│  POST /api/chat/voice        →  STT → RAG → LLM → TTS  │
└──────┬──────────────────┬────────────────┬──────────────┘
       │                  │                │
  pgvector           Whisper-1         gpt-4o-mini
  (embeddings)       (STT)            (streaming)
  PostgreSQL                           + TTS-1 (TTS)
```

## Stack

| Layer | Technology |
|-------|-----------|
| Backend | Python 3.12, FastAPI |
| Vector DB | PostgreSQL + pgvector |
| Embeddings | OpenAI text-embedding-3-small |
| STT | OpenAI Whisper-1 |
| LLM | OpenAI gpt-4o-mini (streaming) |
| TTS | OpenAI TTS-1 (nova voice) |
| Frontend | Vanilla HTML/CSS/JS |

## Project Structure

```
rag-voice-system/
├── main.py                    # Entrypoint
├── requirements.txt
├── .env.example
├── Dockerfile
├── docker-compose.yml
├── app/
│   ├── __init__.py            # App factory (lifespan, routes, middleware)
│   ├── core/
│   │   └── config.py          # Pydantic settings
│   ├── db/
│   │   └── database.py        # pgvector init + vectorstore singleton
│   ├── rag/
│   │   ├── ingestion.py       # PDF/TXT load → chunk → embed → store
│   │   └── retriever.py       # Similarity retrieval + context formatting
│   ├── services/
│   │   ├── llm.py             # gpt-4o-mini streaming
│   │   ├── stt.py             # Whisper-1 transcription
│   │   ├── tts.py             # OpenAI TTS-1
│   │   └── history.py         # In-memory chat buffer (last 10 messages)
│   └── api/routes/
│       ├── documents.py       # Upload endpoint
│       └── chat.py            # Text SSE + voice endpoints
├── static/
│   ├── css/style.css
│   └── js/app.js
└── templates/
    └── index.html
```

## Quick Start

### Option A — Docker (recommended)

```bash
cp .env.example .env
# Add your OPENAI_API_KEY to .env

docker compose up --build
```

Open http://localhost:8000

### Option B — Local

**Prerequisites:** Python 3.12+, PostgreSQL 15+ with pgvector extension

```bash
# 1. Install pgvector in Postgres
psql -U postgres -c "CREATE EXTENSION IF NOT EXISTS vector;"

# 2. Create DB
createdb rag_db

# 3. Python env
python -m venv .venv
source .venv/bin/activate       # Windows: .venv\Scripts\activate
pip install -r requirements.txt

# 4. Configure
cp .env.example .env
# Edit .env: set OPENAI_API_KEY and DATABASE_URL

# 5. Run
python main.py
```

Open http://localhost:8000

## Usage

1. **Upload documents** — drag & drop PDF/TXT/MD files into the left sidebar
2. **Text mode** — type a question, get a streaming response in the chat
3. **Voice mode** — tap the mic button, speak your question, hear the answer

## Configuration (`.env`)

| Variable | Default | Description |
|----------|---------|-------------|
| `OPENAI_API_KEY` | — | Required |
| `DATABASE_URL` | — | PostgreSQL connection string |
| `CHUNK_SIZE` | 800 | Characters per document chunk |
| `CHUNK_OVERLAP` | 150 | Overlap between chunks |
| `TOP_K_RESULTS` | 5 | Chunks retrieved per query |
| `MAX_HISTORY_MESSAGES` | 10 | Chat buffer window size |
| `TTS_VOICE` | nova | alloy / echo / fable / onyx / nova / shimmer |
