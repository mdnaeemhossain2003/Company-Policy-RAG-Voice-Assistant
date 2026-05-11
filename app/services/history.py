from collections import defaultdict, deque
from typing import List, Dict
from app.core.config import get_settings

settings = get_settings()

# session_id -> deque of {"role": str, "content": str}
_history: Dict[str, deque] = defaultdict(
    lambda: deque(maxlen=settings.max_history_messages)
)


def get_history(session_id: str) -> List[Dict[str, str]]:
    return list(_history[session_id])


def add_message(session_id: str, role: str, content: str) -> None:
    _history[session_id].append({"role": role, "content": content})


def clear_history(session_id: str) -> None:
    _history[session_id].clear()
