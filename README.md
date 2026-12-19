# Project Management MVP

A local project management web app with a five-column Kanban board and an AI assistant sidebar. The Next.js frontend is served by a FastAPI backend and persisted in PostgreSQL, with the full stack packaged in Docker.

## Features

- Sign in with the seeded `user` / `password` account
- Rename fixed board columns
- Create, edit, delete, reorder, and move cards with drag and drop
- Move cards with the keyboard or on touch devices
- Chat with an AI assistant that proposes board changes for explicit confirmation
- Persist board state and chat history per user in PostgreSQL

## Stack

- Frontend: Next.js 16 static export, React 19, Tailwind CSS 4, TypeScript
- Backend: Python, FastAPI, SQLAlchemy, `uv`
- Database: PostgreSQL 18
- AI: OpenRouter (`google/gemma-4-26b-a4b-it:free`)
- Packaging: Docker Compose

## Repository Layout

- `frontend/`: Next.js UI, unit tests, and Playwright e2e tests
- `backend/`: FastAPI API, database models, and pytest suite
- `scripts/`: Linux and Windows start/stop scripts for Docker Compose
- `docs/`: plan, database documentation, and schema
- `Dockerfile` and `docker-compose.yml`: full-stack container setup

## Quick Start

Prerequisites: Docker and Docker Compose.

Create a `.env` file in the project root:

```dotenv
OPENROUTER_API_KEY=your-openrouter-api-key
```

Start the stack:

```bash
./scripts/start.sh
```

On Windows:

```bat
scripts\start.bat
```

Open [http://localhost:8000](http://localhost:8000) and sign in with `user` / `password`.

Stop the stack:

```bash
./scripts/stop.sh
```

On Windows:

```bat
scripts\stop.bat
```

The database is stored in the `db-data` Docker volume and survives restarts. Stop scripts do not remove the volume.

## Configuration

| Variable | Required | Description |
| --- | --- | --- |
| `OPENROUTER_API_KEY` | Yes | API key used by the AI chat backend |
| `SESSION_SECRET` | No | Signing secret for session cookies; defaults to a development value |
| `DATABASE_URL` | Docker | Set by `docker-compose.yml` to the Compose PostgreSQL service |

## Development

Backend:

```bash
cd backend
uv sync
uv run uvicorn app.main:app --reload --port 8000
```

Frontend:

```bash
cd frontend
npm ci
npm run dev
```

Use the Docker stack for the complete application at `http://localhost:8000`. See `backend/README.md` and `frontend/README.md` for service-specific instructions.

## Tests

Backend tests require PostgreSQL available on `localhost:5432`:

```bash
cd backend
uv run pytest
uvx ruff check .
uvx pyright
```

Frontend checks and tests:

```bash
cd frontend
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
npm run test:e2e:docker
```

`npm run test:e2e:docker` builds the Docker stack, runs the Playwright suite in `frontend/e2e-docker/` against the real FastAPI and PostgreSQL services, and removes the stack afterward.

## Documentation

- `docs/PLAN.md`: implementation plan and current status
- `docs/DATABASE.md`: database design decisions
- `docs/schema.json`: machine-readable schema
