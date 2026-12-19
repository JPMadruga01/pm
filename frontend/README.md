# Frontend

Next.js 16 frontend for the Project Management MVP. It provides the login screen, Kanban board, card dialog, and AI assistant sidebar.

## Stack

- Next.js 16 App Router with static export
- React 19
- TypeScript
- Tailwind CSS 4
- `@dnd-kit/react` for drag and drop
- Vitest and Testing Library for unit tests
- Playwright for end-to-end tests

## Requirements

- Node.js 24

## Setup

```bash
cd frontend
npm ci
npm run dev
```

The development server runs on `http://localhost:3000`. The UI calls `/api` on the same origin; use the root Docker stack at `http://localhost:8000` for the complete application.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Build the static export to `out/` |
| `npm run start` | Start the production server |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Run TypeScript checking |
| `npm test` | Run Vitest unit tests |
| `npm run test:e2e` | Run Playwright tests against the mocked API |
| `npm run test:e2e:docker` | Build and run Playwright tests against the Docker stack |

## Tests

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

`npm run test:e2e` starts a Next development server on port `3100` and uses the in-memory API mock in `e2e/mock-api.ts`. `npm run test:e2e:docker` builds and starts the Docker Compose stack on port `8090`, runs the tests in `e2e-docker/` against FastAPI and PostgreSQL, and tears the stack down afterward.

## Layout

- `app/page.tsx`: main board and drag-and-drop logic
- `app/board.ts`: board API client and types
- `app/card-dialog.tsx`: add, edit, and delete card dialog
- `app/chat.tsx`: AI assistant sidebar
- `app/login.tsx`: sign-in screen
- `app/api.ts`: authentication API client
- `app/globals.css`: theme and layout styles
- `app/*.test.tsx`: Vitest tests
- `e2e/`: Playwright tests
- `public/`: static SVG assets
