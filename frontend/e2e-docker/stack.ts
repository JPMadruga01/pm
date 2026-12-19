import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

export const E2E_APP_PORT = 8090;
const E2E_DB_PORT = 5499;
const PROJECT_NAME = "pm-e2e";
const ROOT = resolve(__dirname, "../..");

function compose(args: string[]) {
  const result = spawnSync("docker", ["compose", "-p", PROJECT_NAME, ...args], {
    cwd: ROOT,
    env: {
      ...process.env,
      APP_PORT: String(E2E_APP_PORT),
      DB_PORT: String(E2E_DB_PORT),
    },
    stdio: "inherit",
  });
  if (result.status !== 0) {
    throw new Error(`docker compose ${args.join(" ")} failed`);
  }
}

export async function startStack() {
  compose(["up", "--build", "-d", "--wait"]);
  const url = `http://127.0.0.1:${E2E_APP_PORT}/api/health`;
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // stack still starting
    }
    await new Promise((done) => setTimeout(done, 1000));
  }
  throw new Error(`Docker stack did not become healthy at ${url}`);
}

export function stopStack() {
  compose(["down", "-v"]);
}
