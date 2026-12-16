from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_JWT_SECRET_KEY = "dev-only-secret-change-me-in-production"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_ignore_empty=True)  # blank = default

    # For MySQL: mysql+pymysql://user:password@host:3306/dbname
    database_url: str = "sqlite:///./elderly_care.db"
    env: str = "development"
    jwt_secret_key: str = DEFAULT_JWT_SECRET_KEY
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60 * 24
    allowed_origins: str = "http://localhost:5173"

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
    openrouter_api_key: str = ""
    chroma_dir: str = "chroma_data"

    @model_validator(mode="after")
    def require_secure_production_secret(self):
        if self.env.lower() == "production" and (
            self.jwt_secret_key == DEFAULT_JWT_SECRET_KEY or len(self.jwt_secret_key) < 32
        ):
            raise ValueError(
                "JWT_SECRET_KEY must be non-default and at least 32 characters when ENV=production"
            )
        return self

    @property
    def cors_origins(self) -> list[str]:
        return [origin.strip() for origin in self.allowed_origins.split(",") if origin.strip()]


settings = Settings()
