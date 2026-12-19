from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text

from app.auth import router as auth_router
from app.board import router as board_router
from app.chat import router as chat_router
from app.db import SessionLocal, engine, ensure_database
from app.models import Base
from app.seed import seed

STATIC_DIR = Path(__file__).resolve().parent.parent / "static"


@asynccontextmanager
async def lifespan(app: FastAPI):
    ensure_database()
    Base.metadata.create_all(engine)
    with engine.begin() as conn:
        conn.execute(
            text("ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS operations JSON")
        )
        conn.execute(
            text(
                "ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS status VARCHAR(20)"
            )
        )
    with SessionLocal() as db:
        seed(db)
    yield


app = FastAPI(lifespan=lifespan)
app.include_router(auth_router)
app.include_router(board_router)
app.include_router(chat_router)


@app.get("/api/health")
def health():
    return {"status": "ok"}


app.mount(
    "/", StaticFiles(directory=STATIC_DIR, html=True, check_dir=False), name="static"
)
