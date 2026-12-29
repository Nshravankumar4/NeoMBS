"use client";

export type AuthMode = "login" | "signup" | "reset";

type AuthViewProps = {
  resetSession: boolean;
  hasUser: boolean;
  mode: AuthMode;
  email: string;
  password: string;
  newPassword: string;
  busy: boolean;
  error: string;
  message: string;
  onModeChange: (mode: AuthMode) => void;
  onEmailChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onNewPasswordChange: (value: string) => void;
  onAuthSubmit: () => void;
  onSaveNewPassword: () => void;
};

export function AuthView({
  resetSession,
  hasUser,
  mode,
  email,
  password,
  newPassword,
  busy,
  error,
  message,
  onModeChange,
  onEmailChange,
  onPasswordChange,
  onNewPasswordChange,
  onAuthSubmit,
  onSaveNewPassword,
}: AuthViewProps) {
  if (resetSession && hasUser) {
    return (
      <main className="wrap">
        <section className="panel auth">
          <h2>Set a new password</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSaveNewPassword();
            }}
          >
            <label htmlFor="new-password">New password (minimum 8 characters)</label>
            <input
              id="new-password"
              type="password"
              value={newPassword}
              onChange={(e) => onNewPasswordChange(e.target.value)}
              autoComplete="new-password"
            />
            <button
              type="submit"
              className="primary"
              style={{ width: "100%", marginTop: 14 }}
              disabled={busy || newPassword.length < 8}
            >
              Update password
            </button>
          </form>
          {error && <p className="error-text">{error}</p>}
        </section>
      </main>
    );
  }

  return (
    <main className="wrap">
      <section className="panel auth">
        <div className="brand">
          NeoMBS <span style={{ color: "#60a5fa" }}>/ Attendance</span>
        </div>
        <p className="muted">Personal office attendance · India Standard Time</p>
        <h2>
          {mode === "login"
            ? "Welcome back"
            : mode === "signup"
              ? "Create your account"
              : "Reset password"}
        </h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onAuthSubmit();
          }}
        >
          <label htmlFor="auth-email">Email address</label>
          <input
            id="auth-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => onEmailChange(e.target.value)}
            placeholder="you@example.com"
          />
          {mode !== "reset" && (
            <>
              <label htmlFor="auth-password">Password</label>
              <input
                id="auth-password"
                type="password"
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => onPasswordChange(e.target.value)}
                placeholder="Password"
              />
            </>
          )}
          <button
            type="submit"
            className="primary"
            style={{ width: "100%", marginTop: 14 }}
            disabled={busy || !email || (mode !== "reset" && !password)}
          >
            {busy
              ? "Please wait…"
              : mode === "login"
                ? "Login"
                : mode === "signup"
                  ? "Create account"
                  : "Send reset email"}
          </button>
        </form>
        <p className="muted">
          {mode === "login" ? (
            <>
              New user?{" "}
              <a
                href="#"
                onClick={(e) => {
                  e.preventDefault();
                  onModeChange("signup");
                }}
              >
                Create account
              </a>{" "}
              ·{" "}
              <a
                href="#"
                onClick={(e) => {
                  e.preventDefault();
                  onModeChange("reset");
                }}
              >
                Forgot password?
              </a>
            </>
          ) : (
            <a
              href="#"
              onClick={(e) => {
                e.preventDefault();
                onModeChange("login");
              }}
            >
              Back to login
            </a>
          )}
        </p>
        {error && <p className="error-text">{error}</p>}
        {message && <p className="success-text">{message}</p>}
      </section>
    </main>
  );
}

