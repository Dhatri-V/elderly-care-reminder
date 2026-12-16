from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.db import Base, engine
from app.routers import ai, appointments, auth, doses, elders, medicines, screen
from app.scheduler import start_scheduler

Base.metadata.create_all(bind=engine)  # no migrations yet


@asynccontextmanager
async def lifespan(app: FastAPI):
    scheduler = start_scheduler() if settings.run_scheduler else None
    yield
    if scheduler:
        scheduler.shutdown()


app = FastAPI(title="Elderly Care & Medicine Reminder", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)
app.include_router(auth.router)
app.include_router(elders.router)
app.include_router(medicines.router)
app.include_router(doses.router)
app.include_router(appointments.router)
app.include_router(screen.router)
app.include_router(ai.router)
