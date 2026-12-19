import { test, expect, type Page } from "@playwright/test";
import { resetBoard } from "./reset";

const lane = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const card = (page: Page, title: string) => page.locator("article").filter({ hasText: title });

test.beforeEach(async () => {
  await resetBoard();
});

test("signs in, persists session, and signs out", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await page.getByLabel("Username").fill("user");
  await page.getByLabel("Password").fill("wrong");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Invalid username or password")).toBeVisible();
  await page.getByLabel("Password").fill("password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator("article")).toHaveCount(12);
  await page.reload();
  await expect(page.locator("article")).toHaveCount(12);
  await button(page, "Sign out").click();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
});

test("renames a column and persists it", async ({ page }) => {
  await signIn(page);
  await button(page, "Rename Backlog").click();
  const input = page.getByRole("textbox", { name: "Column name" });
  await input.fill("Later");
  await input.press("Enter");
  await expect(lane(page, "Later")).toBeVisible();
  await page.reload();
  await expect(lane(page, "Later")).toBeVisible();
});

test("creates, edits, and deletes a card across reloads", async ({ page }) => {
  await signIn(page);
  await button(page, "New card").click();
  await page.getByLabel("Title", { exact: true }).fill("Docker card");
  await page.getByLabel("Details").fill("Stored in Postgres");
  await page.getByRole("combobox", { name: "Column" }).selectOption({ label: "To Do" });
  await button(page, "Add card").click();
  await expect(card(page, "Docker card")).toBeVisible();
  await expect(page.locator(".summary")).toContainText("13 cards");
  await page.reload();
  await expect(card(page, "Docker card")).toBeVisible();

  await button(page, "Edit Docker card").click();
  await page.getByLabel("Title", { exact: true }).fill("Docker card updated");
  await button(page, "Save changes").click();
  await expect(card(page, "Docker card updated")).toBeVisible();
  await page.reload();
  await expect(card(page, "Docker card updated")).toBeVisible();

  await button(page, "Delete Docker card updated").click();
  await button(page, "Delete card").click();
  await expect(card(page, "Docker card updated")).toHaveCount(0);
  await page.reload();
  await expect(page.locator("article")).toHaveCount(12);
});

test("moves and reorders cards with persistence", async ({ page }) => {
  await signIn(page);
  const dragged = card(page, "Referral program");
  const target = card(page, "Competitor research");
  const from = (await dragged.boundingBox())!;
  const to = (await target.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height * 0.2, { steps: 16 });
  await expect(lane(page, "Backlog")).toHaveAttribute("data-target", "true");
  await page.mouse.up();
  await expect(lane(page, "Backlog").locator("article")).toHaveText([
    /Referral program/,
    /Competitor research/,
    /Blog post ideas/,
  ]);
  await page.reload();
  await expect(lane(page, "Backlog").locator("article")).toHaveText([
    /Referral program/,
    /Competitor research/,
    /Blog post ideas/,
  ]);
});

async function signIn(page: Page) {
  await page.goto("/");
  await page.getByLabel("Username").fill("user");
  await page.getByLabel("Password").fill("password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator("article")).toHaveCount(12);
}
