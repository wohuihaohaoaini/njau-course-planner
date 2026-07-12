from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="NJAU_", extra="ignore")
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


@lru_cache
def get_settings() -> Settings:
    return Settings()
