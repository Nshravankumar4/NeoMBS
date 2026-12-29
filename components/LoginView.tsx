"use client";

type LoginViewProps = {
  userId: string;
  password: string;
  busy: boolean;
  error: string;
  onUserIdChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onSubmit: () => void;
};

export function LoginView({
  userId,
  password,
  busy,
  error,
  onUserIdChange,
  onPasswordChange,
  onSubmit,
}: LoginViewProps) {
  return (
    <main className="wrap">
      <section className="panel auth">
        <div className="brand">
          NeoMBS <span style={{ color: "#60a5fa" }}>/ Attendance</span>
        </div>
        <p className="muted">Personal office attendance · India Standard Time</p>
        <h2>Sign in</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
        >
          <label htmlFor="login-user-id">User ID</label>
          <input
            id="login-user-id"
            type="text"
            autoComplete="username"
            value={userId}
            onChange={(e) => onUserIdChange(e.target.value)}
            placeholder="Admin"
          />

          <label htmlFor="login-password">Password</label>
          <input
            id="login-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => onPasswordChange(e.target.value)}
            placeholder="Password"
          />

          <button
            type="submit"
            className="primary"
            style={{ width: "100%", marginTop: 14 }}
            disabled={busy || !userId.trim() || !password}
          >
            {busy ? "Signing in…" : "Login"}
          </button>
        </form>
        {error && <p className="error-text">{error}</p>}
      </section>
    </main>
  );
}

