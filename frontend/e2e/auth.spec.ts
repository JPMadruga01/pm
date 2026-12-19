import { test, expect, type Page } from "@playwright/test";
import { mockBoard } from "./mock-api";

let signedIn = false;
async function mockAuth(page: Page) {
  signedIn = false;
  await mockBoard(page, () => signedIn);
  await page.route("**/api/auth/*", async (route) => {
    const url = route.request().url();
    if (url.endsWith("/me")) {
      await route.fulfill(
        signedIn
          ? { json: { username: "user" } }
          : { status: 401, body: "" },
      );
    } else if (url.endsWith("/login")) {
      const body = route.request().postDataJSON();
      if (body.username === "user" && body.password === "password") {
        signedIn = true;
        await route.fulfill({ json: { username: "user" } });
      } else {
        await route.fulfill({ status: 401, body: "" });
      }
    } else {
      signedIn = false;
      await route.fulfill({ json: { status: "ok" } });
    }
  });
}

test("requires login, rejects bad credentials, logs in and logs out", async ({ page }) => {
  await mockAuth(page);
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await expect(page.locator("article")).toHaveCount(0);

  await page.getByLabel("Username").fill("user");
  await page.getByLabel("Password").fill("wrong");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Invalid username or password")).toBeVisible();

  await page.getByLabel("Password").fill("password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator("article")).toHaveCount(12);

  await page.reload();
  await expect(page.locator("article")).toHaveCount(12);

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
});
