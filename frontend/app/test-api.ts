import type { Card, Column } from "./board";
import type { ChatMessage, ChatOperation } from "./chat";

export function makeBoard(): Column[] {
  const col = (id: number, name: string, titles: string[]): Column => ({
    id,
    name,
    cards: titles.map((title, i) => ({ id: id * 100 + i, title, details: `${title} details` })),
  });
  return [
    col(1, "Backlog", ["Competitor research", "Blog post ideas", "Referral program"]),
    col(2, "To Do", ["Landing page copy", "Welcome email"]),
    col(3, "In Progress", ["Homepage design", "Product demo", "Analytics setup"]),
    col(4, "In Review", ["Brand guidelines", "Social media assets"]),
    col(5, "Done", ["Project kickoff", "User personas"]),
  ];
}

export function mockApi(
  initial: Column[] = makeBoard(),
  user: string | null = "user",
  chatReplies: Array<{ response: string; operations?: ChatOperation[] }> = [],
) {
  const columns = structuredClone(initial);
  let nextId = 1000;
  const messages: ChatMessage[] = [];
  let nextMessageId = 1;
  let replyIndex = 0;
  const applyOperations = (operations: ChatOperation[]) => {
    for (const operation of operations) {
      if (operation.op === "rename_column") {
        const col = columns.find((c) => c.id === operation.column_id);
        if (col) col.name = operation.name;
      } else if (operation.op === "add_card") {
        const col = columns.find((c) => c.id === operation.column_id);
        if (col)
          col.cards.push({
            id: nextId++,
            title: operation.title,
            details: operation.details ?? "",
          });
      } else if (operation.op === "edit_card") {
        const card = findCard(operation.card_id)?.card;
        if (card) {
          if (operation.title) card.title = operation.title;
          if (operation.details !== undefined) card.details = operation.details;
        }
      } else if (operation.op === "delete_card") {
        const found = findCard(operation.card_id);
        if (found) found.col.cards = found.col.cards.filter((c) => c !== found.card);
      } else if (operation.op === "move_card") {
        const found = findCard(operation.card_id);
        const target = columns.find((c) => c.id === operation.column_id);
        if (found && target) {
          found.col.cards = found.col.cards.filter((c) => c !== found.card);
          target.cards.splice(operation.position, 0, found.card);
        }
      }
    }
  };
  const json = (data: unknown, status = 200) =>
    Response.json(data, { status });
  const findCard = (id: number) => {
    for (const col of columns) {
      const card = col.cards.find((c) => c.id === id);
      if (card) return { col, card };
    }
    return null;
  };
  const handler = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    if (url === "/api/auth/me") return user ? json({ username: user }) : new Response(null, { status: 401 });
    if (url === "/api/auth/login")
      return body.username === "user" && body.password === "password"
        ? json({ username: "user" })
        : new Response(null, { status: 401 });
    if (url === "/api/auth/logout") return json({ status: "ok" });
    if (!user) return new Response(null, { status: 401 });
    if (url === "/api/board" && method === "GET") return json({ columns });
    if (url === "/api/chat" && method === "GET") return json(messages);
    if (url === "/api/chat" && method === "POST") {
      const userMessage: ChatMessage = {
        id: nextMessageId++,
        role: "user",
        content: body.message.trim(),
        operations: null,
        status: null,
        created_at: new Date().toISOString(),
      };
      const reply = chatReplies[replyIndex] ?? {
        response: "I made no changes.",
        operations: [],
      };
      replyIndex++;
      const operations = reply.operations?.length ? reply.operations : null;
      const assistantMessage: ChatMessage = {
        id: nextMessageId++,
        role: "assistant",
        content: reply.response,
        operations,
        status: operations ? "pending" : null,
        created_at: new Date().toISOString(),
      };
      messages.push(userMessage, assistantMessage);
      return json(assistantMessage, 201);
    }
    let m = url.match(/^\/api\/chat\/proposals\/(\d+)\/(apply|reject)$/);
    if (m && method === "POST") {
      const message = messages.find((item) => item.id === Number(m![1]));
      if (!message || !message.operations || message.status !== "pending")
        return json({ detail: "Proposal is not pending" }, 409);
      if (m[2] === "apply") {
        applyOperations(message.operations);
        message.status = "applied";
        return json({ columns: structuredClone(columns) });
      }
      message.status = "rejected";
      return json(message);
    }
    m = url.match(/^\/api\/columns\/(\d+)$/);
    if (m && method === "PATCH") {
      const col = columns.find((c) => c.id === Number(m![1]));
      if (!col) return json({ detail: "Column not found" }, 404);
      col.name = body.name.trim();
      return json(col);
    }
    m = url.match(/^\/api\/columns\/(\d+)\/cards$/);
    if (m && method === "POST") {
      const col = columns.find((c) => c.id === Number(m![1]));
      if (!col) return json({ detail: "Column not found" }, 404);
      const card: Card = { id: nextId++, title: body.title.trim(), details: body.details.trim() };
      col.cards.push(card);
      return json(card, 201);
    }
    m = url.match(/^\/api\/cards\/(\d+)$/);
    if (m) {
      const found = findCard(Number(m[1]));
      if (!found) return json({ detail: "Card not found" }, 404);
      if (method === "PATCH") {
        found.card.title = body.title.trim();
        found.card.details = body.details.trim();
        return json(found.card);
      }
      if (method === "DELETE") {
        found.col.cards = found.col.cards.filter((c) => c !== found.card);
        return new Response(null, { status: 204 });
      }
    }
    m = url.match(/^\/api\/cards\/(\d+)\/move$/);
    if (m && method === "POST") {
      const found = findCard(Number(m[1]));
      const target = columns.find((c) => c.id === Number(body.column_id));
      if (!found || !target) return json({ detail: "Not found" }, 404);
      const position = body.position == null ? target.cards.length : body.position;
      if (position > target.cards.length) return json({ detail: "Position out of range" }, 422);
      found.col.cards = found.col.cards.filter((c) => c !== found.card);
      target.cards.splice(position, 0, found.card);
      return json(found.card);
    }
    return json({ detail: "Not found" }, 404);
  };
  return { handler, board: () => structuredClone(columns) };
}
