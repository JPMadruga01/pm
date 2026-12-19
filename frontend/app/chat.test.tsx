// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Home from "./page";
import { mockApi } from "./test-api";
import type { ChatOperation } from "./chat";

HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
HTMLDialogElement.prototype.close = function () {
  this.open = false;
  this.dispatchEvent(new Event("close"));
};

let api: ReturnType<typeof mockApi>;
const replies: Array<{ response: string; operations?: ChatOperation[] }> = [];

beforeEach(() => {
  vi.unstubAllGlobals();
  replies.length = 0;
  api = mockApi(undefined, "user", replies);
  vi.stubGlobal("fetch", vi.fn(api.handler));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const button = (name: string) => screen.getByRole("button", { name });
const sidebar = () => within(screen.getByRole("complementary", { name: "AI Assistant" }));

async function openChat() {
  render(<Home />);
  await screen.findByText(/12 cards/);
  await userEvent.click(button("AI Assistant"));
  return sidebar();
}

it("opens the sidebar with an empty history and sends messages", async () => {
  replies.push({ response: "What would you like to change?" });
  const user = userEvent.setup();
  const chat = await openChat();
  expect(await chat.findByText(/Ask the assistant/)).toBeVisible();

  const input = chat.getByLabelText("Chat message");
  expect(button("Send message")).toBeDisabled();
  await user.type(input, "Hi there{Enter}");
  expect(await chat.findByText("Hi there")).toBeVisible();
  expect(await chat.findByText("What would you like to change?")).toBeVisible();
  expect(chat.getByLabelText("Your message")).toBeVisible();
});

it("shows proposed changes and applies them on confirmation", async () => {
  replies.push({
    response: "I can add that card.",
    operations: [
      { op: "add_card", column_id: 2, title: "AI added card", details: "From chat" },
      { op: "rename_column", column_id: 1, name: "Ideas" },
    ],
  });
  const user = userEvent.setup();
  const chat = await openChat();
  await user.type(chat.getByLabelText("Chat message"), "Add a card{Enter}");

  expect(await chat.findByText('Add "AI added card" to To Do')).toBeVisible();
  expect(chat.getByText("Rename Backlog to Ideas")).toBeVisible();
  // nothing applied yet
  expect(api.board()[1].cards).toHaveLength(2);
  expect(screen.getByRole("region", { name: "Backlog" })).toBeVisible();

  await user.click(chat.getByRole("button", { name: "Apply changes" }));
  expect(await chat.findByText("Applied")).toBeVisible();
  expect(screen.getByText("AI added card")).toBeVisible();
  expect(screen.getByRole("region", { name: "Ideas" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Apply changes" })).not.toBeInTheDocument();
});

it("rejects a proposal without changing the board", async () => {
  replies.push({
    response: "Delete it?",
    operations: [{ op: "delete_card", card_id: 201 }],
  });
  const user = userEvent.setup();
  const chat = await openChat();
  await user.type(chat.getByLabelText("Chat message"), "Delete Welcome email{Enter}");

  expect(await chat.findByText('Delete "Welcome email"')).toBeVisible();
  await user.click(chat.getByRole("button", { name: "Reject" }));
  expect(await chat.findByText("Rejected")).toBeVisible();
  expect(api.board()[1].cards).toHaveLength(2);
  expect(screen.getByText("Welcome email")).toBeVisible();
});

it("shows an error when the assistant request fails", async () => {
  const user = userEvent.setup();
  const chat = await openChat();
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input) === "/api/chat" && init?.method === "POST") {
      return new Response(JSON.stringify({ detail: "AI request failed" }), { status: 502 });
    }
    return api.handler(input, init);
  });
  vi.stubGlobal("fetch", fetchMock);

  await user.type(chat.getByLabelText("Chat message"), "Do something{Enter}");
  expect(await chat.findByRole("alert")).toHaveTextContent("could not respond");
});

it("reloads history and closes the sidebar", async () => {
  replies.push({ response: "Stored reply" });
  const user = userEvent.setup();
  const chat = await openChat();
  await user.type(chat.getByLabelText("Chat message"), "Remember this{Enter}");
  await chat.findByText("Stored reply");

  await user.click(button("Close chat"));
  expect(screen.queryByRole("complementary")).not.toBeInTheDocument();

  await user.click(button("AI Assistant"));
  const reopened = sidebar();
  expect(await reopened.findByText("Remember this")).toBeVisible();
  expect(reopened.getByText("Stored reply")).toBeVisible();
});
