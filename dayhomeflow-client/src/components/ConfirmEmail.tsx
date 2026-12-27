import { useState } from "react";
import { useLocation } from "react-router-dom";
import api, { errorText } from "../api/api";
import { contactEmail } from "../lib/site";
import { useLoad } from "../lib/useLoad";
import type { AccountStatus } from "../types";
import BusyButton from "./BusyButton";

const loadStatus = async () => (await api.get<AccountStatus>("/Account/status")).data;

/** Asks for a confirmed email without getting in the way. Hidden if the server can't send one. */
function ConfirmEmail() {
  const { data } = useLoad(loadStatus);
  const [isSending, setIsSending] = useState(false);
  // Signing up already sent the first link.
  const [isSent, setIsSent] = useState(useLocation().state?.isNew === true);
  const [error, setError] = useState("");

  if (!data || data.emailConfirmed || !data.canSendEmail) return null;

  const send = async () => {
    setError("");
    setIsSending(true);
    try {
      await api.post("/Account/send-confirmation");
      setIsSent(true);
    } catch (err) {
      setError(errorText(err, "Couldn't send it. Try again."));
    } finally {
      setIsSending(false);
    }
  };

  return (
    <aside className="confirm-email no-print" aria-label="Confirm your email">
      <p role="status">
        {error || (isSent ? (
          <>We sent a link to <strong>{data.email}</strong> to confirm it's yours. Check your junk folder too.</>
        ) : (
          <>Confirm <strong>{data.email}</strong> so you can always get back into your account.</>
        ))}{" "}
        Wrong address? <a href={`mailto:${contactEmail}`}>Email us</a>.
      </p>
      {!isSent && (
        <BusyButton type="button" className="button-quiet" isBusy={isSending} busyLabel="Sending" onClick={send}>
          Send link
        </BusyButton>
      )}
    </aside>
  );
}

export default ConfirmEmail;
