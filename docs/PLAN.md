# High level steps for project

Última atualização: 2026-12-18 (Partes 1-10 concluídas).

Decisions confirmed by the user:
- Backend: Python FastAPI, `uv`, served on port 8000. Serves the static Next.js build at `/`.
- Frontend: Next.js static export (`output: "export"`) built to `frontend/out`.
- Database: PostgreSQL in Docker Compose next to the app (`app` + `db` services). Backend creates the database if it does not exist. SQLAlchemy (no Alembic), simple schema creation at startup.
- Auth: `user` / `password` seed user, session via backend HttpOnly cookie.
- AI: OpenRouter, model `google/gemma-4-26b-a4b-it:free`, structured outputs. AI can create/edit/move/delete cards, but every board change must be confirmed by the user before applying. Chat history persisted in the DB per user.
- Scripts: `scripts/start.sh` + `scripts/stop.sh` (Linux) and `scripts/start.bat` + `scripts/stop.bat` (Windows), starting/stopping the full Docker environment.
- Tests: unit tests both sides plus Playwright e2e against the full Docker stack.

## Part 1: Plan

- [x] Enrich this document with detailed substeps, tests and success criteria for Parts 2-10.
- [x] Create `frontend/AGENTS.md` describing existing frontend code, commands and conventions.
- [x] Stop and get explicit user approval before Part 2.

Tests: none (documentation only).
Success criteria: `docs/PLAN.md` covers every part with checklist, tests, criteria; `frontend/AGENTS.md` accurately describes the current app; user approves the plan.

## Part 2: Scaffolding

- [x] Create `Dockerfile` (multi-stage: Node 24 builds frontend, Python + `uv` runs backend) and `docker-compose.yml` with `app` and `db` (postgres, healthcheck, volume, env from `.env`).
- [x] Scaffold `backend/` with `pyproject.toml` (`uv`), FastAPI app, `/api/health` endpoint, static file mount placeholder.
- [x] Add example static HTML page served by the app to confirm hello world plus an API call from the page.
- [x] Write `scripts/start.sh`, `scripts/stop.sh`, `scripts/start.bat`, `scripts/stop.bat` to build/up and down the full environment.
- [x] Write `backend/AGENTS.md` and `scripts/AGENTS.md` describing layout and commands.
- [x] Add backend test setup (`pytest`, `httpx` TestClient) and a health endpoint test.

Tests: `pytest` health test; manual run of start script, open page, see API response.
Success criteria: start script brings up stack, `http://localhost:8000` serves hello page that calls `/api/health` successfully; stop script shuts it down cleanly.

## Part 3: Add in Frontend

- [x] Configure Next.js `output: "export"`, remove non-static features, build to `frontend/out`.
- [x] Update Docker build to compile frontend and have FastAPI serve `out/` at `/` with SPA-safe fallback.
- [x] Keep existing Vitest and Playwright tests green.

Tests: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`; e2e Kanban board flows against Docker stack.
Success criteria: Kanban demo board displays at `http://localhost:8000/` served by FastAPI; all frontend tests pass.

## Part 4: Fake user sign in

- [x] Backend: `POST /api/auth/login` (`user`/`password`), `POST /api/auth/logout`, `GET /api/auth/me`, HttpOnly session cookie, session storage in DB or signed cookie (decide: DB session table for simplicity with Postgres).
- [x] Frontend: login screen on unauthenticated `/`, logout button, gate board on auth state.
- [x] Tests: backend auth endpoints (success, failure, logout); frontend unit tests for login/logout flow; e2e login required, login works, logout works.

Tests: pytest auth tests; Vitest; Playwright e2e.
Success criteria: visiting `/` without session shows login; `user`/`password` shows board; logout returns to login; invalid credentials rejected.

## Part 5: Database modeling

- [x] Propose schema (users, boards/columns, cards, chat messages) as JSON in `docs/`.
- [x] Document database approach in `docs/DATABASE.md` (tables, relations, constraints, ordering, seeding).
- [x] Stop and get user sign-off before Part 6.

Tests: none (design). Validate JSON example is parseable.
Success criteria: schema covers multiple users, one board per user, renameable fixed columns, ordered cards, chat history; user signs off.

## Part 6: Backend

- [x] SQLAlchemy models per approved schema; create DB if missing and create tables at startup; seed `user` with default board (the existing 12-card board).
- [x] API routes to read and modify the signed-in user's board: get board, rename column, add/edit/delete card, move card (ordered).
- [x] Tests: thorough unit/integration tests with a test database covering auth isolation, CRUD, validation errors, ordering.

Tests: `pytest` suite with isolated test DB.
Success criteria: all board operations work via API, persisted in Postgres, isolated per user, all tests pass.

## Part 7: Frontend + Backend

- [x] Replace in-memory reducer persistence with API calls; load board on auth, optimistic or refetch updates for rename/add/edit/move/delete.
- [x] Add card edit support in UI if missing (plan current dialog only adds/deletes) to match requirements.
- [x] Tests: unit tests with mocked API; Playwright e2e verifying persistence across reload and full CRUD/move flows.

Tests: `npm test`, `pytest`, Playwright e2e against Docker stack.
Success criteria: board persists across reloads and matches backend state for all operations; all tests pass.

## Part 8: AI connectivity

- [x] Backend OpenRouter client using `OPENROUTER_API_KEY` from `.env`, model `google/gemma-4-26b-a4b-it:free`.
- [x] Endpoint or script test sending simple "2+2" prompt.
- [x] Tests: mocked client unit tests plus a live connectivity test (or manual check) of "2+2".
- [x] Live OpenRouter check confirmed on 2026-12-18 (`uv run python -m app.ai "2+2"` returned `2 + 2 = 4`). The free model intermittently returns upstream HTTP 429; tests stay mocked.

Tests: pytest with mocked HTTP; manual/live check returns correct answer.
Success criteria: backend successfully calls OpenRouter and receives expected response.

## Part 9: AI chat backend

- [x] Request schema: `POST /api/chat` takes `message`; backend loads board JSON and history server-side and asks OpenRouter for JSON with `response` and optional operations. `move_card` accepts explicit `position`.
- [x] Persist chat messages per user in DB; `GET /api/chat` returns history. Assistant proposals store operations JSON and status (`pending`/`applied`/`rejected`).
- [x] Do not auto-apply AI changes; `POST /api/chat/proposals/{id}/apply` validates all operations in one transaction and returns the updated board; `POST /api/chat/proposals/{id}/reject` marks rejected; non-pending returns 409.
- [x] Tests: mocked AI structured outputs, validation of proposed updates (including delete and move positions), history persistence, apply/reject endpoints, stale/conflict/invalid AI errors.

Tests: thorough pytest suite with mocked OpenRouter.
Success criteria: AI responses always include user-facing reply and optional validated board update; history persisted; changes only applied after explicit confirmation.

## Part 10: AI chat sidebar UI

- [x] Sidebar chat widget (`app/chat.tsx`) matching the color scheme, with loading/thinking state, message history, input (Enter sends, Shift+Enter newline), and close/reopen.
- [x] AI-proposed board changes are described in plain language with Apply changes / Reject controls; apply calls the backend, refreshes the board automatically and marks the proposal applied; reject leaves the board untouched.
- [x] Tests: Vitest component tests (`app/chat.test.tsx`); Playwright e2e (`e2e/chat.spec.ts`) with mocked AI API covering chat, confirmation, board refresh, reject path and history persistence after reload.

Tests: `npm test`, `pytest`, Playwright e2e against Docker stack.
Success criteria: full AI chat works in sidebar, user can confirm/reject updates, board refreshes after confirmation, history reloads after refresh; all tests pass.
