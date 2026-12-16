from contextlib import asynccontextmanager
from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi import FastAPI

from app.config import settings
from app.routers import ai, appointments, auth, doses, elders, medicines, screen
from app.scheduler import start_scheduler


def upgrade_database() -> None:
    """Bring the configured database to the current Alembic revision."""
    backend_dir = Path(__file__).resolve().parents[1]
    alembic_config = Config(str(backend_dir / "alembic.ini"))
    alembic_config.set_main_option("script_location", str(backend_dir / "migrations"))
    alembic_config.set_main_option("sqlalchemy.url", settings.database_url)
    command.upgrade(alembic_config, "head")


@asynccontextmanager
async def lifespan(app: FastAPI):
    upgrade_database()
    scheduler = start_scheduler() if settings.run_scheduler else None
    yield
    if scheduler:
        scheduler.shutdown()


app = FastAPI(title="Elderly Care & Medicine Reminder", lifespan=lifespan)
app.include_router(auth.router)
app.include_router(elders.router)
app.include_router(medicines.router)
app.include_router(doses.router)
app.include_router(appointments.router)
app.include_router(screen.router)
app.include_router(ai.router)
