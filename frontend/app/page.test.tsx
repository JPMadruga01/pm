// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Home from "./page";
import { mockApi } from "./test-api";

let api: ReturnType<typeof mockApi>;
beforeEach(() => {
  vi.unstubAllGlobals();
  api = mockApi();
  vi.stubGlobal("fetch", vi.fn(api.handler));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// jsdom does not implement native dialog methods. Playwright tests the modal behavior.
HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
HTMLDialogElement.prototype.close = function () {
  this.open = false;
  this.dispatchEvent(new Event("close"));
};

const button = (name: string) => screen.getByRole("button", { name });
const column = (name: string) => within(screen.getByRole("region", { name }));
const ready = () => screen.findByText(/12 cards/);

it("loads the board from the API and renders fixed columns and totals", async () => {
  render(<Home />);
  await ready();
  expect(screen.getAllByRole("region")).toHaveLength(5);
  expect(column("To Do").getByText("2")).toBeVisible();
});

it("renames a column via the API and ignores cancelled or blank names", async () => {
  const user = userEvent.setup();
  render(<Home />);
  await ready();
  await user.click(button("Rename Backlog"));
  await user.keyboard("Ideas{Enter}");
  expect(await screen.findByRole("region", { name: "Ideas" })).toBeVisible();
  expect(api.board()[0].name).toBe("Ideas");
  for (const keys of ["Other{Escape}", "   {Enter}"]) {
    await user.click(button("Rename Ideas"));
    await user.keyboard(keys);
    expect(button("Rename Ideas")).toBeVisible();
  }
  expect(api.board()[0].name).toBe("Ideas");
});

it("creates a card with optional details", async () => {
  const user = userEvent.setup();
  render(<Home />);
  await ready();
  await user.click(button("Add card to To Do"));
  expect(screen.getByLabelText("Column")).toHaveValue("2");
  await user.type(screen.getByLabelText("Title"), "   ");
  expect(button("Add card")).toBeDisabled();
  await user.type(screen.getByLabelText("Title"), "Launch checklist");
  await user.type(screen.getByLabelText("Details"), "With details");
  await user.click(button("Add card"));
  expect(await column("To Do").findByText("Launch checklist")).toBeVisible();
  expect(column("To Do").getByText("3")).toBeVisible();
  expect(screen.getByText(/13 cards/)).toBeVisible();
  expect(api.board()[1].cards[2]).toMatchObject({
    title: "Launch checklist",
    details: "With details",
  });
});

it("edits an existing card", async () => {
  const user = userEvent.setup();
  render(<Home />);
  await ready();
  await user.click(button("Edit Welcome email"));
  const title = screen.getByLabelText("Title");
  expect(title).toHaveValue("Welcome email");
  await user.clear(title);
  await user.type(title, "Welcome message");
  await user.click(button("Save changes"));
  expect(await column("To Do").findByText("Welcome message")).toBeVisible();
  expect(api.board()[1].cards[1]).toMatchObject({ title: "Welcome message", details: "Welcome email details" });
});

it("discards cancelled input and deletes only confirmed cards", async () => {
  const user = userEvent.setup();
  render(<Home />);
  await ready();
  await user.click(button("New card"));
  await user.type(screen.getByLabelText("Title"), "Discard me");
  await user.click(button("Cancel"));
  expect(screen.queryByText("Discard me")).not.toBeInTheDocument();
  await user.click(button("Delete Project kickoff"));
  await user.click(button("Cancel"));
  expect(column("Done").getByText("Project kickoff")).toBeVisible();
  await user.click(button("Delete Project kickoff"));
  await user.click(button("Delete card"));
  await screen.findByText(/11 cards/);
  expect(screen.queryByText("Project kickoff")).not.toBeInTheDocument();
  expect(api.board()[4].cards.map((c) => c.title)).toEqual(["User personas"]);
});
