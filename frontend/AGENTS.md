# Frontend

Next.js 16 App Router (React 19, Tailwind 4, TypeScript). The board and chat are backed by the FastAPI backend.

## Layout
- `app/page.tsx`: main Kanban board client component. Uses `@dnd-kit/react` drag-and-drop, lucide-react icons, `CardDialog`, and `ChatSidebar`.
- `app/board.ts`: data types (`Card`, `Column`) and board API client.
- `app/chat.tsx`: AI chat sidebar (`ChatSidebar`), chat API client and operation descriptions.
- `app/card-dialog.tsx`: native `<dialog>` for adding and delete-confirm flows.
- `app/globals.css`: theme and styles (color scheme: yellow `#ecad0a`, blue `#209dd7`, purple `#753991`, navy `#032147`, gray `#888888`).
- `app/layout.tsx`: root layout, DM Sans font, metadata.
- `app/*.test.ts(x)`: Vitest + Testing Library unit tests. `app/test-api.ts` is the in-memory fetch mock.
- `e2e/*.spec.ts`: Playwright end-to-end tests against a mocked API (`e2e/mock-api.ts`); dev server on port 3100.
- `e2e-docker/*.spec.ts`: Playwright end-to-end tests against the real Docker stack (FastAPI + PostgreSQL); stack runs on port 8090 and is managed by `playwright.docker.config.ts`.
- `public/`: svg assets. `next.config.ts`: turbopack Tailwind loader, cacheComponents, partialPrefetching.

## Commands (Node 24)
- `npm ci`
- `npm run dev` (port 3000; scripts/dev.sh serves it through FastAPI on 8000)
- `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`
- `npx playwright install chromium` once, then `npm run test:e2e` (mocked) or `npm run test:e2e:docker` (real Docker stack)

## Notes
- Board and chat state live in the backend database; reload persists both.
- jsdom lacks native dialog methods; unit tests stub `showModal`/`close`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
