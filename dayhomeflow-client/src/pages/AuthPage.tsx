import { useEffect, useState } from "react";
import type { SyntheticEvent } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import api, { errorText, wakeServer } from "../api/api";
import AuthLayout from "../components/AuthLayout";
import BusyButton from "../components/BusyButton";
import { SlowNote } from "../components/Loading";
import PasswordField from "../components/PasswordField";
import { getToken, startSession } from "../lib/session";
import type { AuthResponse } from "../types";

function AuthPage({ mode }: { mode: "login" | "signup" }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const isLogin = mode === "login";
  const [error, setError] = useState("");
  const [isSending, setIsSending] = useState(false);

  useEffect(wakeServer, []);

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
      navigate("/today", { replace: true, state: isLogin ? undefined : { isNew: true } });
    } catch (err) {
      setError(errorText(err, "That didn't go through. Try again."));
      setIsSending(false);
    }
  };

  return (
    <AuthLayout>
      <form className="form" onSubmit={submit}>
        <h1>{isLogin ? "Log in" : "Create your account"}</h1>
        {params.has("reset") && <p className="form-note">Password changed. Log in with your new one.</p>}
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

        <PasswordField
          label={isLogin ? "Password" : "Password (8 characters or more)"}
          isNew={!isLogin}
        />
        {isLogin && <Link to="/forgot-password">Forgot your password?</Link>}

        {!isLogin && (
          <p className="form-small">
            Your information is stored with service providers outside Canada. By creating an account
            you accept the <Link to="/terms">terms</Link> and
            the <Link to="/privacy">privacy policy</Link>.
          </p>
        )}

        {error && <p className="form-error" role="alert">{error}</p>}

        <BusyButton type="submit" className="button button-large" isBusy={isSending} busyLabel="One moment">
          {isLogin ? "Log in" : "Create account"}
        </BusyButton>
        <SlowNote isWaiting={isSending} />

        <p className="auth-switch">
          {isLogin ? "New to DayhomeFlow? " : "Already have an account? "}
          <Link to={isLogin ? "/signup" : "/login"}>{isLogin ? "Create an account" : "Log in"}</Link>
        </p>
      </form>
    </AuthLayout>
  );
}

export default AuthPage;
