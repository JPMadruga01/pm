import { useState } from "react";
import { login, type User } from "./api";

export function Login({ onLogin }: { onLogin: (user: User) => void }) {
  const [error, setError] = useState(false);
  const [pending, setPending] = useState(false);

  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <form
        className="login flex w-full max-w-sm flex-col gap-5"
        onSubmit={async (event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          setPending(true);
          setError(false);
          const ok = await login(String(data.get("username")), String(data.get("password")));
          setPending(false);
          if (ok) onLogin({ username: String(data.get("username")) });
          else setError(true);
        }}
      >
        <div className="flex items-center gap-2.5">
          <div className="brand">Kanban</div>
        </div>
        <h1>Sign in</h1>
        <label>
          Username
          <input name="username" autoComplete="username" required autoFocus />
        </label>
        <label>
          Password
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        {error && (
          <p role="alert" className="error">
            Invalid username or password
          </p>
        )}
        <button className="primary" disabled={pending}>
          {pending ? "Signing in..." : "Sign in"}
        </button>
      </form>
    </main>
  );
}
