import { useState } from "react";
import type { SyntheticEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import api, { errorText } from "../api/api";
import AuthLayout from "../components/AuthLayout";
import BusyButton from "../components/BusyButton";
import { SlowNote } from "../components/Loading";
import PasswordField from "../components/PasswordField";
import { endSession } from "../lib/session";

function ResetPasswordPage() {
  const navigate = useNavigate();
  const token = useLocation().hash.slice(1);
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get("password") ?? "");

    setError("");
    setIsSaving(true);
    try {
      await api.post("/Account/reset-password", { token, password });
      endSession();
      navigate("/login?reset=1", { replace: true });
    } catch (err) {
      setError(errorText(err, "Couldn't change your password. Try again."));
      setIsSaving(false);
    }
  };

  return (
    <AuthLayout>
      <form className="form" onSubmit={submit}>
        <h1>Choose a new password</h1>
        {token ? (
          <>
            <PasswordField label="New password (8 characters or more)" isNew />
            {error && <p className="form-error" role="alert">{error}</p>}
            <BusyButton type="submit" className="button button-large" isBusy={isSaving} busyLabel="Saving">
              Change password
            </BusyButton>
            <SlowNote isWaiting={isSaving} />
          </>
        ) : (
          <p>This link is incomplete. Open it again from the email, or ask for a new one.</p>
        )}
        <p className="auth-switch"><Link to="/forgot-password">Send a new link</Link></p>
      </form>
    </AuthLayout>
  );
}

export default ResetPasswordPage;
