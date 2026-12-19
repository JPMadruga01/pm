import type { Page } from "@playwright/test";

type Card = { id: number; title: string; details: string };
type Column = { id: number; name: string; cards: Card[] };

const col = (id: number, name: string, titles: string[]): Column => ({
  id,
  name,
  cards: titles.map((title, i) => ({ id: id * 100 + i, title, details: `${title} details` })),
});

type ChatOperation =
  | { op: "rename_column"; column_id: number; name: string }
  | { op: "add_card"; column_id: number; title: string; details?: string }
  | { op: "edit_card"; card_id: number; title?: string; details?: string }
  | { op: "delete_card"; card_id: number }
  | { op: "move_card"; card_id: number; column_id: number; position: number };

type ChatMessage = {
  id: number;
  role: "user" | "assistant";
  content: string;
  operations: ChatOperation[] | null;
  status: "pending" | "applied" | "rejected" | null;
  created_at: string;
};

type ChatReply = { response: string; operations?: ChatOperation[] };

export async function mockBoard(
  page: Page,
  isSignedIn: () => boolean = () => true,
  chatReplies: ChatReply[] = [],
) {
  const columns: Column[] = [
    col(1, "Backlog", ["Competitor research", "Blog post ideas", "Referral program"]),
    col(2, "To Do", ["Landing page copy", "Welcome email"]),
    col(3, "In Progress", ["Homepage design", "Product demo", "Analytics setup"]),
    col(4, "In Review", ["Brand guidelines", "Social media assets"]),
    col(5, "Done", ["Project kickoff", "User personas"]),
  ];
  let nextId = 1000;
  let nextMessageId = 1;
  let replyIndex = 0;
  const messages: ChatMessage[] = [];
  const findCard = (id: number) => {
    for (const column of columns) {
      const card = column.cards.find((c) => c.id === id);
      if (card) return { column, card };
    }
    return null;
  };
  const applyOperations = (operations: ChatOperation[]) => {
    for (const operation of operations) {
      if (operation.op === "rename_column") {
        const target = columns.find((c) => c.id === operation.column_id);
        if (target) target.name = operation.name;
      } else if (operation.op === "add_card") {
        const target = columns.find((c) => c.id === operation.column_id);
        if (target)
          target.cards.push({
            id: nextId++,
            title: operation.title,
            details: operation.details ?? "",
          });
      } else if (operation.op === "edit_card") {
        const found = findCard(operation.card_id);
        if (found) {
          if (operation.title) found.card.title = operation.title;
          if (operation.details !== undefined) found.card.details = operation.details;
        }
      } else if (operation.op === "delete_card") {
        const found = findCard(operation.card_id);
        if (found) found.column.cards = found.column.cards.filter((c) => c !== found.card);
      } else if (operation.op === "move_card") {
        const found = findCard(operation.card_id);
        const target = columns.find((c) => c.id === operation.column_id);
        if (found && target) {
          found.column.cards = found.column.cards.filter((c) => c !== found.card);
          target.cards.splice(operation.position, 0, found.card);
        }
      }
    }
  };

  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url()).pathname;
    const method = request.method();
    const body = request.postDataJSON() ?? {};
    const json = (data: unknown, status = 200) => route.fulfill({ json: data, status });
    if (url === "/api/chat" && method === "GET") {
      return isSignedIn() ? json(messages) : route.fulfill({ status: 401, body: "" });
    }
    if (url === "/api/chat" && method === "POST") {
      if (!isSignedIn()) return route.fulfill({ status: 401, body: "" });
      const reply = chatReplies[replyIndex] ?? {
        response: "I made no changes.",
        operations: [],
      };
      replyIndex++;
      const operations = reply.operations?.length ? reply.operations : null;
      const now = new Date().toISOString();
      const userMessage: ChatMessage = {
        id: nextMessageId++,
        role: "user",
        content: String(body.message ?? "").trim(),
        operations: null,
        status: null,
        created_at: now,
      };
      const assistantMessage: ChatMessage = {
        id: nextMessageId++,
        role: "assistant",
        content: reply.response,
        operations,
        status: operations ? "pending" : null,
        created_at: now,
      };
      messages.push(userMessage, assistantMessage);
      return json(assistantMessage, 201);
    }
    let m = url.match(/^\/api\/chat\/proposals\/(\d+)\/(apply|reject)$/);
    if (m && method === "POST") {
      if (!isSignedIn()) return route.fulfill({ status: 401, body: "" });
      const message = messages.find((item) => item.id === Number(m![1]));
      if (!message || !message.operations || message.status !== "pending") {
        return json({ detail: "Proposal is not pending" }, 409);
      }
      if (m[2] === "apply") {
        applyOperations(message.operations);
        message.status = "applied";
        return json({ columns });
      }
      message.status = "rejected";
      return json(message);
    }
    m = url.match(/^\/api\/columns\/(\d+)$/);
    if (m && method === "PATCH") {
      const target = columns.find((c) => c.id === Number(m![1]))!;
      target.name = String(body.name).trim();
      return json(target);
    }
    m = url.match(/^\/api\/columns\/(\d+)\/cards$/);
    if (m && method === "POST") {
      const target = columns.find((c) => c.id === Number(m![1]))!;
      const card = {
        id: nextId++,
        title: String(body.title).trim(),
        details: String(body.details ?? "").trim(),
      };
      target.cards.push(card);
      return json(card, 201);
    }
    m = url.match(/^\/api\/cards\/(\d+)$/);
    if (m) {
      const found = findCard(Number(m[1]))!;
      if (method === "PATCH") {
        found.card.title = String(body.title).trim();
        found.card.details = String(body.details ?? "").trim();
        return json(found.card);
      }
      if (method === "DELETE") {
        found.column.cards = found.column.cards.filter((c) => c !== found.card);
        return route.fulfill({ status: 204 });
      }
    }
    m = url.match(/^\/api\/cards\/(\d+)\/move$/);
    if (m && method === "POST") {
      const found = findCard(Number(m[1]))!;
      const target = columns.find((c) => c.id === Number(body.column_id))!;
      const position = body.position == null ? target.cards.length : body.position;
      if (position > target.cards.length) return json({ detail: "Position out of range" }, 422);
      found.column.cards = found.column.cards.filter((c) => c !== found.card);
      target.cards.splice(position, 0, found.card);
      return json(found.card);
    }
    if (url === "/api/auth/me") {
      return isSignedIn() ? json({ username: "user" }) : route.fulfill({ status: 401, body: "" });
    }
    if (url === "/api/board") {
      return isSignedIn() ? json({ columns }) : route.fulfill({ status: 401, body: "" });
    }
    return json({ detail: "Not found" }, 404);
  });
}
