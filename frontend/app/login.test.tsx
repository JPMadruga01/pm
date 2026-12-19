// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Home from "./page";
import { mockApi } from "./test-api";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("shows login when unauthenticated and rejects bad credentials", async () => {
  const api = mockApi();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) =>
      url === "/api/auth/me" ? new Response(null, { status: 401 }) : api.handler(url, init),
    ),
  );
  const user = userEvent.setup();
  render(<Home />);
  await user.type(await screen.findByLabelText("Username"), "user");
  await user.type(screen.getByLabelText("Password"), "wrong");
  await user.click(screen.getByRole("button", { name: "Sign in" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Invalid username or password");
});

it("logs in with valid credentials, shows board and signs out", async () => {
  let signedIn = false;
  const api = mockApi();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/auth/me") {
        return signedIn ? Response.json({ username: "user" }) : new Response(null, { status: 401 });
      }
      if (url === "/api/auth/login") {
        signedIn = true;
        return Response.json({ username: "user" });
      }
      if (url === "/api/auth/logout") {
        signedIn = false;
        return Response.json({ status: "ok" });
      }
      return api.handler(url, init);
    }),
  );
  const user = userEvent.setup();
  render(<Home />);
  await user.type(await screen.findByLabelText("Username"), "user");
  await user.type(screen.getByLabelText("Password"), "password");
  await user.click(screen.getByRole("button", { name: "Sign in" }));
  expect(await screen.findByText(/12 cards/)).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Sign out" }));
  expect(await screen.findByRole("button", { name: "Sign in" })).toBeVisible();
});
