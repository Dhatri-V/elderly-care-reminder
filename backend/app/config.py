from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=Path(__file__).resolve().parents[1] / ".env",
        env_ignore_empty=True,
        extra="ignore",
    )

    # For MySQL: mysql+pymysql://user:password@host:3306/dbname
    database_url: str = "sqlite:///./elderly_care.db"
    jwt_secret_key: str = "dev-only-secret-change-me-in-production"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60 * 24

    telegram_bot_token: str = ""  # alerts are skipped when empty
    missed_after_minutes: int = 30
    run_scheduler: bool = True

    # Tried in order. All free: Gemini's free tier, then a free OpenRouter model.
    # Models whose key is not set are skipped.
    llm_models: str = (
        "gemini/gemini-flash-latest,"  # always Google's current Flash model
        "gemini/gemini-flash-lite-latest,"
        "openrouter/nvidia/nemotron-3.5-lightning:free"
    )
    ai_timeout_seconds: float = 60
    gemini_api_key: str = ""
    groq_api_key: str = ""
    openrouter_api_key: str = ""
    chroma_dir: str = "chroma_data"


settings = Settings()
