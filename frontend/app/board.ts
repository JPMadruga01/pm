export type Card = { id: number; title: string; details: string };
export type Column = { id: number; name: string; cards: Card[] };
export type CardInput = { title: string; details: string };

const LANES = ["backlog", "todo", "progress", "review", "done"];

export function laneClass(index: number): string {
  return LANES[index] ?? "";
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`${init?.method ?? "GET"} ${url} failed: ${res.status}`);
  return res.status === 204 ? (undefined as T) : res.json();
}

export const getBoard = () =>
  request<{ columns: Column[] }>("/api/board").then((data) => data.columns);

export const renameColumn = (columnId: number, name: string) =>
  request<Column>(`/api/columns/${columnId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });

export const addCard = (columnId: number, card: CardInput) =>
  request<Card>(`/api/columns/${columnId}/cards`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(card),
  });

export const editCard = (cardId: number, card: CardInput) =>
  request<Card>(`/api/cards/${cardId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(card),
  });

export const deleteCard = (cardId: number) =>
  request<void>(`/api/cards/${cardId}`, { method: "DELETE" });

export const moveCard = (cardId: number, columnId: number, position?: number) =>
  request<Card>(`/api/cards/${cardId}/move`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ column_id: columnId, position }),
  });
