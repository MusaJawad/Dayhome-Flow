import { useState } from "react";
import type { SyntheticEvent } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import api, { errorText } from "../api/api";
import Logo from "../components/Logo";
import { getToken, startSession } from "../lib/session";
import type { AuthResponse } from "../types";

function AuthPage({ mode }: { mode: "login" | "signup" }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const isLogin = mode === "login";
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [isSending, setIsSending] = useState(false);

  if (getToken()) return <Navigate to="/today" replace />;

  const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const login = { email: text("email"), password: String(form.get("password") ?? "") };

    setError("");
    setIsSending(true);
    try {
      const { data } = isLogin
        ? await api.post<AuthResponse>("/Auth/login", login)
        : await api.post<AuthResponse>("/Auth/register", {
            ...login,
            providerName: text("providerName"),
            businessName: text("businessName"),
            phone: text("phone") || null
          });
      startSession(data.token, data.email);
      navigate("/today", { replace: true });
    } catch (err) {
      setError(errorText(err, "That didn't go through. Try again."));
      setIsSending(false);
    }
  };

  return (
    <div className="auth">
      <main className="auth-main">
        <Link to="/" aria-label="DayhomeFlow home"><Logo /></Link>

        <form className="form" onSubmit={submit}>
          <h1>{isLogin ? "Log in" : "Create your account"}</h1>
          {params.has("expired") && <p className="form-note">You were logged out for security. Log in to carry on.</p>}

          {!isLogin && (
            <>
              <label className="field">
                Your name
                <input name="providerName" autoComplete="name" maxLength={100} required />
              </label>
              <label className="field">
                Dayhome name
                <input name="businessName" autoComplete="organization" maxLength={150} required />
              </label>
              <label className="field">
                Phone for your invoices (optional)
                <input name="phone" type="tel" autoComplete="tel" maxLength={25} />
              </label>
            </>
          )}

          <label className="field">
            Email
            <input name="email" type="email" autoComplete="email" maxLength={150} required />
          </label>

          <div className="field">
            <label htmlFor="password">Password{!isLogin && " (8 characters or more)"}</label>
            <div className="password">
              <input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete={isLogin ? "current-password" : "new-password"}
                minLength={isLogin ? undefined : 8}
                required
              />
              <button type="button" aria-pressed={showPassword} onClick={() => setShowPassword((value) => !value)}>
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
          </div>

          {error && <p className="form-error" role="alert">{error}</p>}

          <button type="submit" className="button button-large" disabled={isSending}>
            {isSending ? "One moment" : isLogin ? "Log in" : "Create account"}
          </button>

          <p className="auth-switch">
            {isLogin ? "New to DayhomeFlow? " : "Already have an account? "}
            <Link to={isLogin ? "/signup" : "/login"}>{isLogin ? "Create an account" : "Log in"}</Link>
          </p>
        </form>
      </main>

      <aside className="auth-aside" aria-hidden="true">
        <p>
          <span>Drop-off.</span> <span>Pick-up.</span> <span>Done.</span>
        </p>
        <div className="auth-cells">
          {["8.5", "9", "a", "8.25", "8.75", "x", "x", "9", "8.5", "8.5", "7.75", "9", "x", "x"].map((value, index) => (
            <span key={index} className={/\d/.test(value) ? "" : "is-mark"}>{value}</span>
          ))}
        </div>
      </aside>
    </div>
  );
}

export default AuthPage;
