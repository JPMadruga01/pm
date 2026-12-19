import { test, expect, type Page, type Locator } from "@playwright/test";
import { mockBoard } from "./mock-api";

const lane = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const card = (page: Page, title: string) => page.locator("article").filter({ hasText: title });

const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  await mockBoard(page);
  await page.goto("/");
  await expect(page.locator("article[aria-roledescription]").first()).toBeVisible();
});
test.afterEach(() => expect(errors).toEqual([]));

async function drag(page: Page, source: Locator, target: Locator) {
  const from = (await source.boundingBox())!;
  const to = (await target.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 16 });
  await expect(target).toHaveAttribute("data-target", "true");
}

test("renders the five populated columns with the expected counts", async ({ page }) => {
  await expect(page.getByRole("region")).toHaveCount(5);
  await expect(page.locator(".count")).toHaveText(["3", "2", "3", "2", "2"]);
  await expect(page.locator("article")).toHaveCount(12);
  await expect(page.locator(".summary")).toContainText("12 cards");
});

test("renames inline, cancels, rejects blank names and updates the card dialog", async ({
  page,
}) => {
  const input = page.getByRole("textbox", { name: "Column name" });
  await button(page, "Rename Backlog").click();
  await input.fill("  Later  ");
  await input.press("Enter");
  await expect(lane(page, "Later")).toBeVisible();
  await button(page, "Rename Later").click();
  await input.fill("Cancelled");
  await input.press("Escape");
  await button(page, "Rename Later").click();
  await input.fill("   ");
  await page.locator("h1").click();
  await expect(lane(page, "Later").locator("article")).toHaveCount(3);
  await button(page, "Add card to Later").click();
  await expect(page.locator("option:checked")).toHaveText("Later");
});

test("creates a multiline card in a selected column and persists across reload", async ({ page }) => {
  await button(page, "New card").click();
  const title = page.getByLabel("Title", { exact: true });
  await expect(title).toBeFocused();
  await title.fill("    ");
  await expect(button(page, "Add card")).toBeDisabled();
  await title.fill("QA checklist");
  await page.getByLabel("Details").fill("Check desktop\nCheck mobile");
  await page.getByRole("combobox", { name: "Column" }).selectOption({ label: "In Review" });
  await button(page, "Add card").click();
  await expect(lane(page, "In Review").locator("article").last()).toContainText("QA checklist");
  await expect(card(page, "QA checklist").locator("p")).toHaveText("Check desktop\nCheck mobile");
  await expect(page.locator(".summary")).toContainText("13 cards");
  await page.reload();
  await expect(card(page, "QA checklist")).toBeVisible();
  await expect(card(page, "QA checklist").locator("p")).toHaveText("Check desktop\nCheck mobile");
  await expect(page.locator("article")).toHaveCount(13);
});

test("edits a card and persists the change across reload", async ({ page }) => {
  await card(page, "Welcome email").hover();
  await button(page, "Edit Welcome email").click();
  const title = page.getByLabel("Title", { exact: true });
  const details = page.getByLabel("Details");
  await expect(title).toHaveValue("Welcome email");
  await expect(details).toHaveValue("Welcome email details");
  await title.fill("Welcome message");
  await details.fill("Updated details");
  await button(page, "Save changes").click();
  await expect(card(page, "Welcome message")).toBeVisible();
  await expect(card(page, "Welcome message").locator("p")).toHaveText("Updated details");
  await page.reload();
  await expect(card(page, "Welcome message")).toBeVisible();
  await expect(card(page, "Welcome email")).toHaveCount(0);
});

test("creates from a column, discards drafts, and confirms deletion", async ({ page }) => {
  const add = button(page, "Add card to Done");
  await add.click();
  await page.getByLabel("Title", { exact: true }).fill("Draft");
  await page.keyboard.press("Escape");
  await expect(add).toBeFocused();
  await add.click();
  const title = page.getByLabel("Title", { exact: true });
  await expect(title).toBeEmpty();
  await title.fill("Ready");
  await title.press("Enter");
  await expect(lane(page, "Done").locator("article")).toHaveCount(3);
  await card(page, "Ready").hover();
  await button(page, "Delete Ready").click();
  await button(page, "Cancel").click();
  await expect(card(page, "Ready")).toBeVisible();
  await button(page, "Delete Ready").click();
  await button(page, "Delete card").click();
  await expect(card(page, "Ready")).toHaveCount(0);
  await expect(page.locator("article")).toHaveCount(12);
});

test("drags by grip, then by card, appending once per move", async ({ page }) => {
  const task = card(page, "Product demo");
  for (const [source, name, counts] of [
    [task.locator(".grip"), "To Do", ["3", "3", "2", "2", "2"]],
    [task, "Done", ["3", "2", "2", "2", "3"]],
  ] as const) {
    const target = lane(page, name);
    await expect.poll(async () => (await source.boundingBox())?.x ?? -1).toBeGreaterThan(0);
    await drag(page, source, target);
    await page.mouse.up();
    await expect(target.locator("article").last()).toContainText("Product demo");
    await expect(task).toHaveCount(1);
    await expect(page.locator("article")).toHaveCount(12);
    await expect(page.locator(".count")).toHaveText(counts);
  }
  await page.reload();
  await expect(lane(page, "Done").locator("article").last()).toContainText("Product demo");
  await expect(page.locator(".count")).toHaveText(["3", "2", "2", "2", "3"]);
});

test("cancels with Escape without changing order", async ({ page }) => {
  const task = card(page, "Competitor research");
  const backlog = lane(page, "Backlog");
  await drag(page, task, lane(page, "In Review"));
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(page.locator('[data-target="true"]')).toHaveCount(0);
  await expect(backlog.locator("article")).toHaveText([
    /Competitor research/,
    /Blog post ideas/,
    /Referral program/,
  ]);
  await expect(page.locator("article")).toHaveCount(12);
});

test("reorders cards by dropping onto another card", async ({ page }) => {
  const backlog = lane(page, "Backlog");
  await expect(backlog.locator("article")).toHaveText([
    /Competitor research/,
    /Blog post ideas/,
    /Referral program/,
  ]);
  const dragged = card(page, "Referral program");
  const target = card(page, "Competitor research");
  const from = (await dragged.boundingBox())!;
  const to = (await target.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height * 0.2, { steps: 16 });
  await expect(backlog).toHaveAttribute("data-target", "true");
  await page.mouse.up();
  await expect(backlog.locator("article")).toHaveText([
    /Referral program/,
    /Competitor research/,
    /Blog post ideas/,
  ]);
  await expect(backlog.locator("article")).toHaveCount(3);
  await page.reload();
  await expect(lane(page, "Backlog").locator("article")).toHaveText([
    /Referral program/,
    /Competitor research/,
    /Blog post ideas/,
  ]);
});

test("inserts a card at a specific spot in another column", async ({ page }) => {
  const dragged = card(page, "Competitor research");
  const target = card(page, "Product demo");
  const from = (await dragged.boundingBox())!;
  const to = (await target.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height * 0.2, { steps: 16 });
  await expect(lane(page, "In Progress")).toHaveAttribute("data-target", "true");
  await page.mouse.up();
  await expect(lane(page, "In Progress").locator("article")).toHaveText([
    /Homepage design/,
    /Competitor research/,
    /Product demo/,
    /Analytics setup/,
  ]);
  await page.reload();
  await expect(lane(page, "In Progress").locator("article")).toHaveText([
    /Homepage design/,
    /Competitor research/,
    /Product demo/,
    /Analytics setup/,
  ]);
});

test("drops into an empty column", async ({ page }) => {
  const done = lane(page, "Done");
  for (const title of ["Project kickoff", "User personas"]) {
    await card(page, title).hover();
    await button(page, "Delete " + title).click();
    await button(page, "Delete card").click();
  }
  await expect(done.locator("article")).toHaveCount(0);
  await drag(page, card(page, "Welcome email"), done);
  await page.mouse.up();
  await expect(done.locator("article")).toHaveCount(1);
  await expect(done.locator("article")).toHaveText(/Welcome email/);
});

test("moves with the keyboard", async ({ page }) => {
  await card(page, "Homepage design").focus();
  await page.keyboard.press("Space");
  await expect(lane(page, "In Progress")).toHaveAttribute("data-target", "true");
  await page.keyboard.press("ArrowRight");
  await expect(lane(page, "In Review")).toHaveAttribute("data-target", "true");
  await page.keyboard.press("Space");
  await expect(lane(page, "In Review").locator("article").first()).toContainText("Homepage design");
});

for (const width of [390, 768, 1280, 1440]) {
  test(`board fits at ${width}px without clipping content`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    expect(await page.evaluate(() => document.body.scrollWidth)).toBe(width);
    expect(await page.locator(".board").evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
      width < 1140,
    );
    await button(page, "Add card to Done").click();
    await page.getByLabel("Title", { exact: true }).fill("Long".repeat(40));
    await button(page, "Add card").click();
    const last = lane(page, "Done").locator("article").last();
    await expect(last).toBeInViewport();
    expect(await last.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  });
}

test.describe("touch", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 768, height: 1024 } });
  test("moves a card with a long press and drag", async ({ page }) => {
    const session = await page.context().newCDPSession(page);
    const grip = (await card(page, "Blog post ideas").locator(".grip").boundingBox())!;
    const target = lane(page, "To Do");
    const to = (await target.locator(".add").boundingBox())!;
    const x = grip.x + grip.width / 2;
    const y = grip.y + grip.height / 2;
    const endX = to.x + to.width / 2;
    const endY = to.y + to.height / 2;
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await expect(lane(page, "Backlog")).toHaveAttribute("data-target", "true");
    for (let step = 1; step <= 10; step++) {
      await session.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [
          { x: x + ((endX - x) * step) / 10, y: y + ((endY - y) * step) / 10 },
        ],
      });
    }
    await expect(target).toHaveAttribute("data-target", "true");
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(target.locator("article").last()).toContainText("Blog post ideas");
  });
});
