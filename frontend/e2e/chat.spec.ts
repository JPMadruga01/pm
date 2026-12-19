import { test, expect, type Page } from "@playwright/test";
import { mockBoard } from "./mock-api";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const sidebar = (page: Page) => page.getByRole("complementary", { name: "AI Assistant" });
const lane = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
});
test.afterEach(() => expect(errors).toEqual([]));

test("confirms an AI proposal, refreshes the board and persists history", async ({ page }) => {
  await mockBoard(page, () => true, [
    {
      response: "I can add that card and rename the column.",
      operations: [
        { op: "add_card", column_id: 2, title: "AI planning card", details: "Suggested by AI" },
        { op: "rename_column", column_id: 1, name: "Ideas" },
      ],
    },
  ]);
  await page.goto("/");
  await expect(page.locator("article")).toHaveCount(12);
  await button(page, "AI Assistant").click();
  const chat = sidebar(page);
  await expect(chat.getByText(/Ask the assistant/)).toBeVisible();

  await chat.getByLabel("Chat message").fill("Add a planning card");
  await chat.getByRole("button", { name: "Send message" }).click();
  await expect(chat.getByText("Add a planning card", { exact: true })).toBeVisible();
  await expect(chat.getByText('Add "AI planning card" to To Do')).toBeVisible();
  // not applied before confirmation
  await expect(page.locator("article")).toHaveCount(12);

  await chat.getByRole("button", { name: "Apply changes" }).click();
  await expect(chat.getByText("Applied")).toBeVisible();
  await expect(lane(page, "Ideas")).toBeVisible();
  await expect(lane(page, "To Do").locator("article")).toHaveCount(3);
  await expect(chat.getByRole("button", { name: "Apply changes" })).toHaveCount(0);

  await page.reload();
  await expect(page.locator("article")).toHaveCount(13);
  await button(page, "AI Assistant").click();
  await expect(sidebar(page).getByText("Add a planning card")).toBeVisible();
  await expect(sidebar(page).getByText("Applied")).toBeVisible();
});

test("rejects an AI proposal without touching the board", async ({ page }) => {
  await mockBoard(page, () => true, [
    {
      response: "Delete this card?",
      operations: [{ op: "delete_card", card_id: 201 }],
    },
  ]);
  await page.goto("/");
  await expect(page.locator("article")).toHaveCount(12);
  await button(page, "AI Assistant").click();
  const chat = sidebar(page);
  await chat.getByLabel("Chat message").fill("Delete Welcome email");
  await chat.getByRole("button", { name: "Send message" }).click();
  await expect(chat.getByText('Delete "Welcome email"')).toBeVisible();

  await chat.getByRole("button", { name: "Reject" }).click();
  await expect(chat.getByText("Rejected")).toBeVisible();
  await expect(page.locator("article")).toHaveCount(12);
  await expect(page.getByText("Welcome email", { exact: true }).first()).toBeVisible();
});

test("shows a loading state and handles AI errors", async ({ page }) => {
  await mockBoard(page);
  await page.route("**/api/chat", async (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: [] });
    return route.fulfill({ json: { detail: "AI request failed" }, status: 502 });
  });
  await page.goto("/");
  await button(page, "AI Assistant").click();
  const chat = sidebar(page);
  await chat.getByLabel("Chat message").fill("Hello");
  await chat.getByRole("button", { name: "Send message" }).click();
  await expect(chat.getByRole("alert")).toContainText("could not respond");
  // the intentional 502 logs a browser resource error
  errors.length = 0;
});
