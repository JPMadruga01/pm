# Backend

FastAPI app managed with `uv` (Python >= 3.12), PostgreSQL + SQLAlchemy 2.

## Layout
- `app/main.py`: app setup, lifespan (ensure DB, create tables, seed), API routes under `/api`, static at `/`.
- `app/auth.py`: signed-cookie login (`user`/`password`), logout, me.
- `app/db.py`: engine/session, `ensure_database`, `get_db`.
- `app/models.py`: SQLAlchemy models (`users`, `boards`, `columns`, `cards`, `chat_messages`).
- `app/seed.py`: default board and user seeding.
- `app/board.py`: board API (`/api/board`, columns, cards, move).
- `app/chat.py`: AI chat API (`/api/chat`, history, apply/reject proposal).
- `app/ai.py`: OpenRouter client.
- `tests/`: pytest with a real Postgres test DB (`pm_test` on localhost:5432).

## Commands
- `uv sync`
- `docker compose up -d db` (tests need Postgres on localhost:5432)
- `uv run pytest`
- `uvx ruff check .` / `uvx pyright`
- `uv run uvicorn app.main:app --reload --port 8000` (run from `backend/`)
