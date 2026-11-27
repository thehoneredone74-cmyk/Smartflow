import json
from functools import lru_cache
from typing import Annotated

from pydantic import field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "SmartFlow"
    env: str = "development"
    secret_key: str = "dev-only-insecure-secret-change-me"
    database_url: str = "sqlite+aiosqlite:///./smartflow.db"
    access_token_minutes: int = 30
    refresh_token_days: int = 7
    cookie_secure: bool = False
    allowed_origins: Annotated[list[str], NoDecode] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]
    frontend_dist: str = "../frontend/dist"
    auto_create_tables: bool = True
    seed_demo: bool = False

    @field_validator("database_url", mode="before")
    @classmethod
    def normalize_postgres_scheme(cls, value):
        # Managed hosts (Render, Neon, Heroku) hand out postgres:// URLs; the installed driver is psycopg.
        if isinstance(value, str):
            for prefix in ("postgres://", "postgresql://"):
                if value.startswith(prefix):
                    return "postgresql+psycopg://" + value[len(prefix):]
        return value

    @field_validator("allowed_origins", mode="before")
    @classmethod
    def split_origins(cls, value):
        if isinstance(value, str):
            text = value.strip()
            if text.startswith("["):
                return json.loads(text)
            return [origin.strip() for origin in text.split(",") if origin.strip()]
        return value

    @property
    def is_production(self) -> bool:
        return self.env.lower() == "production"

    @property
    def database_is_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite")


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    if settings.is_production and settings.secret_key.startswith("dev-only"):
        raise RuntimeError("SECRET_KEY must be set to a strong random value in production")
    if settings.is_production:
        if "cookie_secure" not in settings.model_fields_set:
            settings.cookie_secure = True
        settings.auto_create_tables = False
    return settings


settings = get_settings()
