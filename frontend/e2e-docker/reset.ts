import { request, type APIRequestContext } from "@playwright/test";
import { E2E_APP_PORT } from "./stack";

const baseURL = `http://127.0.0.1:${E2E_APP_PORT}`;

const DEFAULT_BOARD: Array<[string, Array<[string, string]>]> = [
  [
    "Backlog",
    [
      ["Competitor research", "Compare pricing and features across our top three competitors."],
      ["Blog post ideas", "Outline a series of articles for launch week."],
      ["Referral program", "Explore incentives for early adopters to invite friends."],
    ],
  ],
  [
    "To Do",
    [
      ["Landing page copy", "Write the headline, key benefits, and call to action."],
      ["Welcome email", "Draft a personal welcome for new signups."],
    ],
  ],
  [
    "In Progress",
    [
      ["Homepage design", "Refine the hero section and finalize the mobile layout."],
      ["Product demo", "Record a short walkthrough of the main features."],
      ["Analytics setup", "Track signups and first visits to the dashboard."],
    ],
  ],
  [
    "In Review",
    [
      ["Brand guidelines", "Check the updated color palette and typography."],
      ["Social media assets", "Review the launch graphics for LinkedIn and Instagram."],
    ],
  ],
  [
    "Done",
    [
      ["Project kickoff", "Align the team on milestones and launch goals."],
      ["User personas", "Define our core audience using customer interviews."],
    ],
  ],
];

export async function resetBoard(): Promise<void> {
  const api: APIRequestContext = await request.newContext({ baseURL });
  try {
    const login = await api.post("/api/auth/login", {
      data: { username: "user", password: "password" },
    });
    if (!login.ok()) throw new Error(`login failed: ${login.status()}`);
    const res = await api.get("/api/board");
    if (!res.ok()) throw new Error(`board failed: ${res.status()}`);
    const { columns } = (await res.json()) as {
      columns: Array<{
        id: number;
        name: string;
        cards: Array<{ id: number; title: string; details: string }>;
      }>;
    };
    for (const card of columns.flatMap((column) => column.cards)) {
      const del = await api.delete(`/api/cards/${card.id}`);
      if (!del.ok()) throw new Error(`delete card failed: ${del.status()}`);
    }
    for (const [index, column] of columns.entries()) {
      const [name, cards] = DEFAULT_BOARD[index];
      const rename = await api.patch(`/api/columns/${column.id}`, { data: { name } });
      if (!rename.ok()) throw new Error(`rename column failed: ${rename.status()}`);
      for (const [title, details] of cards) {
        const add = await api.post(`/api/columns/${column.id}/cards`, {
          data: { title, details },
        });
        if (!add.ok()) throw new Error(`add card failed: ${add.status()}`);
      }
    }
  } finally {
    await api.dispose();
  }
}
