import { defineConfig } from "@playwright/test";
import { E2E_APP_PORT } from "./e2e-docker/stack";

const baseURL = `http://127.0.0.1:${E2E_APP_PORT}`;

export default defineConfig({
  testDir: "./e2e-docker",
  globalSetup: "./e2e-docker/setup.ts",
  globalTeardown: "./e2e-docker/teardown.ts",
  use: { baseURL, viewport: { width: 1440, height: 900 }, trace: "retain-on-failure" },
});
