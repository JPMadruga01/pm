export type User = { username: string };

export async function getMe(): Promise<User | null> {
  const res = await fetch("/api/auth/me");
  return res.ok ? res.json() : null;
}

export async function login(username: string, password: string): Promise<boolean> {
  const res = await fetch("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  return res.ok;
}

export async function logout(): Promise<void> {
  await fetch("/api/auth/logout", { method: "POST" });
}
