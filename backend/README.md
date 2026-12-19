# Backend

FastAPI backend for the Project Management MVP. It provides authentication, board and card operations, AI chat proposals, and serves the exported Next.js frontend in the Docker image.

## Stack

- Python 3.13 (Docker image), FastAPI, Uvicorn
- SQLAlchemy 2 with `psycopg`
- PostgreSQL 18
- `uv` for dependency management
- OpenRouter for AI completions

## Requirements

- `uv`
- PostgreSQL available through `DATABASE_URL`
- `OPENROUTER_API_KEY` for chat requests

## Setup

```bash
cd backend
uv sync
export DATABASE_URL=postgresql+psycopg://pm:pm@localhost:5432/pm
export OPENROUTER_API_KEY=your-openrouter-api-key
uv run uvicorn app.main:app --reload --port 8000
```

On startup the service creates the database when missing, creates tables, and seeds the `user` account with the default board.

## Configuration

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `OPENROUTER_API_KEY` | Yes for chat | OpenRouter API key |
| `SESSION_SECRET` | No | Session cookie signing secret; defaults to a development value |

## API

All routes are prefixed with `/api`.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/health` | Health check |
| `POST` | `/auth/login` | Sign in with `user` / `password` and set the session cookie |
| `POST` | `/auth/logout` | Clear the session cookie |
| `GET` | `/auth/me` | Return the signed-in user |
| `GET` | `/board` | Read the signed-in user's board |
| `PATCH` | `/columns/{column_id}` | Rename a column |
| `POST` | `/columns/{column_id}/cards` | Add a card to a column |
| `PATCH` | `/cards/{card_id}` | Edit a card |
| `DELETE` | `/cards/{card_id}` | Delete a card |
| `POST` | `/cards/{card_id}/move` | Move a card to a column and optional position |
| `GET` | `/chat` | Read chat history |
| `POST` | `/chat` | Send a message and receive an AI proposal |
| `POST` | `/chat/proposals/{message_id}/apply` | Apply a pending proposal |
| `POST` | `/chat/proposals/{message_id}/reject` | Reject a pending proposal |

In the Docker image, the static frontend export is mounted at `/`.

## Tests

Tests use a separate PostgreSQL database (`pm_test`) on `localhost:5432`:

```bash
docker compose up -d db
cd backend
uv run pytest
uvx ruff check .
uvx pyright
```

## Layout

- `app/main.py`: application setup, startup lifecycle, static files
- `app/auth.py`: cookie authentication routes
- `app/board.py`: board and card routes
- `app/chat.py`: AI chat routes and proposal handling
- `app/ai.py`: OpenRouter client
- `app/models.py`: SQLAlchemy models
- `app/db.py`: database engine, sessions, database creation
- `app/seed.py`: default user and board data
- `tests/`: pytest suite
