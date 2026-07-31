from functools import lru_cache
from pathlib import Path

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


API_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="NJAU_",
        env_file=API_ROOT / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )
    database_url: str = (
        "postgresql+psycopg://planner:planner_local_only@localhost:5432/"
        "njau_course_planner"
    )
    cors_origins: list[str] = Field(
        default_factory=lambda: [
            "http://localhost:3000",
            "http://127.0.0.1:3200",
        ]
    )
    admin_api_key: SecretStr | None = None


@lru_cache
def get_settings() -> Settings:
    return Settings()
