# Database

PostgreSQL 18 via SQLAlchemy 2.0 (sync engine, `psycopg`). Connection string from `DATABASE_URL` (`docker-compose.yml` points at the `db` service).

Machine-readable schema: `schema.json`.

## Tables

- `users`: `id`, `username` (unique), `created_at`.
- `boards`: `id`, `user_id` (FK users, unique, cascade), `created_at`. One board per user.
- `columns`: `id`, `board_id` (FK boards, cascade), `name`, `position`. Unique `(board_id, position)`.
- `cards`: `id`, `column_id` (FK columns, cascade), `title`, `details`, `position`, `created_at`, `updated_at`. Unique `(column_id, position)`.
- `chat_messages`: `id`, `user_id` (FK users, cascade), `role` (`user`|`assistant`), `content`, `operations` (nullable JSON proposal), `status` (`pending`|`applied`|`rejected`, nullable), `created_at`. Index on `(user_id, created_at)`.

## Decisions

- ID strategy: auto-increment integers for simplicity; API exposes them as integers.
- Ordering: `position` is 0-based and contiguous within a column. Every move/delete renumbers the source and target columns in one transaction to avoid gaps and duplicates.
- Fixed columns: created during seeding; API supports rename only (no create/delete columns).
- Auth: sign-in remains hardcoded `user`/`password` for the MVP; the database still stores `users` so multiple users and per-user boards are possible. `users` has no password column yet.
- Seeding: on startup, if DB is empty, insert user `user`, a board, the 5 columns, and the 12 cards currently in `frontend/app/board.ts`.
- Startup: create database if missing (connect to `postgres` and run `CREATE DATABASE` if needed), then `create_all()` and idempotent `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` for the Part 9 chat columns; no migration tool for the MVP.
