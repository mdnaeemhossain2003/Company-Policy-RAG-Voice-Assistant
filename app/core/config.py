from pydantic_settings import BaseSettings
from functools import lru_cache


class Settings(BaseSettings):
    openai_api_key: str
    database_url: str

    chunk_size: int = 800
    chunk_overlap: int = 150
    top_k_results: int = 5
    max_history_messages: int = 10

    tts_voice: str = "nova"

    class Config:
        env_file = ".env"
        extra = "ignore"


@lru_cache()
def get_settings() -> Settings:
    return Settings()
