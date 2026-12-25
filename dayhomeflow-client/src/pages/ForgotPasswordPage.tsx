import { useState } from "react";
import type { SyntheticEvent } from "react";
import { Link } from "react-router-dom";
import api, { errorText } from "../api/api";
import AuthLayout from "../components/AuthLayout";
import BusyButton from "../components/BusyButton";
import { SlowNote } from "../components/Loading";
import { contactEmail } from "../lib/site";

function ForgotPasswordPage() {
  const [sentTo, setSentTo] = useState("");
  const [error, setError] = useState("");
  const [isSending, setIsSending] = useState(false);

  const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email") ?? "").trim();

    setError("");
    setIsSending(true);
    try {
      await api.post("/Account/forgot-password", { email });
      setSentTo(email);
    } catch (err) {
      setError(errorText(err, "Couldn't send the link. Try again."));
    } finally {
      setIsSending(false);
    }
  };

  const help = (
    <p className="auth-switch">
      Still stuck? Email <a href={`mailto:${contactEmail}`}>{contactEmail}</a>. <Link to="/login">Back to log in</Link>
    </p>
  );

  if (sentTo) {
    return (
      <AuthLayout>
        <div className="form" role="status">
          <h1>Check your email</h1>
          <p>
            If there's an account for <strong>{sentTo}</strong>, a link to choose a new password is on
            its way. It works for one hour. Check your junk folder too.
          </p>
          {help}
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <form className="form" onSubmit={submit}>
        <h1>Reset your password</h1>
        <p>Enter the email you log in with and we'll send you a link.</p>
        <label className="field">
          Email
          <input name="email" type="email" autoComplete="email" maxLength={150} required />
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <BusyButton type="submit" className="button button-large" isBusy={isSending} busyLabel="Sending">
          Send reset link
        </BusyButton>
        <SlowNote isWaiting={isSending} />
        {help}
      </form>
    </AuthLayout>
  );
}

export default ForgotPasswordPage;
