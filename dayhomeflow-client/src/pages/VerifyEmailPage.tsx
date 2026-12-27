import { useCallback } from "react";
import { Link, useLocation } from "react-router-dom";
import api from "../api/api";
import AuthLayout from "../components/AuthLayout";
import { SlowNote } from "../components/Loading";
import { getToken } from "../lib/session";
import { useLoad } from "../lib/useLoad";

function VerifyEmailPage() {
  const token = useLocation().hash.slice(1);
  const confirm = useCallback(async () => {
    if (token) await api.post("/Account/confirm-email", { token });
    return Boolean(token);
  }, [token]);
  const { data: isConfirmed, error } = useLoad(confirm);
  const isWaiting = isConfirmed === undefined && !error;

  return (
    <AuthLayout>
      <div className="form" role="status">
        <h1>{isWaiting ? "Confirming your email" : isConfirmed ? "Email confirmed" : "That link didn't work"}</h1>
        {isConfirmed && <p>Thanks. If you ever forget your password, we can send you a new link.</p>}
        {isConfirmed === false && <p>This link is incomplete. Open it again from the email.</p>}
        {error && <p className="form-error">{error}</p>}
        <SlowNote isWaiting={isWaiting} />
        {!isWaiting && (
          <Link className="button button-large" to={getToken() ? "/today" : "/login"}>
            {getToken() ? "Go to today" : "Log in"}
          </Link>
        )}
      </div>
    </AuthLayout>
  );
}

export default VerifyEmailPage;
