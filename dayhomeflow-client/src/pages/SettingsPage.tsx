import { useRef, useState } from "react";
import type { SyntheticEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import api, { errorText } from "../api/api";
import BusyButton from "../components/BusyButton";
import Dialog from "../components/Dialog";
import type { DialogHandle } from "../components/Dialog";
import LoadError from "../components/LoadError";
import Loading from "../components/Loading";
import PasswordField from "../components/PasswordField";
import { useToast } from "../components/toastContext";
import { endSession } from "../lib/session";
import { useLoad } from "../lib/useLoad";
import type { ProviderProfile } from "../types";

const loadProfile = async () => (await api.get<ProviderProfile>("/ProviderProfile/me")).data;

function DeleteAccountDialog({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const navigate = useNavigate();
  const dialog = useRef<DialogHandle>(null);
  const [error, setError] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);

  const remove = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get("password") ?? "");

    setError("");
    setIsDeleting(true);
    try {
      await api.post("/Account/delete", { password });
      endSession();
      navigate("/", { replace: true });
      toast("Your account and records were deleted");
    } catch (err) {
      setError(errorText(err, "Couldn't delete your account. Try again."));
      setIsDeleting(false);
    }
  };

  return (
    <Dialog ref={dialog} title="Delete your account?" onClose={onClose}>
      <form className="form" onSubmit={remove}>
        <p>
          This removes your account, every child on your list and all attendance. It can't be undone.
          Download any invoices you need to keep first.
        </p>
        <PasswordField label="Your password" />
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-actions">
          <BusyButton type="submit" className="button button-danger" isBusy={isDeleting} busyLabel="Deleting">
            Delete everything
          </BusyButton>
          <button type="button" className="button-quiet" disabled={isDeleting} onClick={() => dialog.current?.close()}>Keep my account</button>
        </div>
      </form>
    </Dialog>
  );
}

function SettingsPage() {
  const [isDeleting, setIsDeleting] = useState(false);
  const toast = useToast();
  const { data, error: loadError, isReloading, reload } = useLoad(loadProfile);
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isSaved, setIsSaved] = useState(false);

  const save = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();

    setError("");
    setIsSaving(true);
    try {
      await api.put("/ProviderProfile/me", {
        providerName: text("providerName"),
        businessName: text("businessName"),
        phone: text("phone") || null,
        email: text("email") || null
      });
      toast("Details saved");
      setIsSaved(true);
      window.setTimeout(() => setIsSaved(false), 2500);
    } catch (err) {
      setError(errorText(err, "Couldn't save your details. Try again."));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Settings</h1>
          <p>Your name and phone number go at the top of every invoice.</p>
        </div>
      </header>

      {loadError && <LoadError message={loadError} isRetrying={isReloading} onRetry={reload} />}
      {!data && !loadError && <Loading label="Loading your details" shape="form" />}

      {data && (
        <form className="form form-page" onSubmit={save}>
          <label className="field">
            Your name
            <input name="providerName" autoComplete="name" maxLength={100} required defaultValue={data.providerName} />
          </label>
          <label className="field">
            Dayhome name
            <input name="businessName" autoComplete="organization" maxLength={150} required defaultValue={data.businessName} />
          </label>
          <label className="field">
            Phone
            <input name="phone" type="tel" autoComplete="tel" maxLength={25} defaultValue={data.phone ?? ""} />
          </label>
          <label className="field">
            Contact email (this doesn't change your login)
            <input name="email" type="email" autoComplete="email" maxLength={150} defaultValue={data.email ?? ""} />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="form-actions">
            <BusyButton type="submit" isBusy={isSaving} busyLabel="Saving" isDone={isSaved} doneLabel="Saved">Save details</BusyButton>
          </div>
        </form>
      )}

      <section className="settings-end">
        <h2>Delete your account</h2>
        <p>
          Permanently remove your account and all of its records. Our <Link to="/privacy">privacy
          policy</Link> explains what we keep and why.
        </p>
        <button type="button" className="button-quiet is-danger" onClick={() => setIsDeleting(true)}>
          Delete account
        </button>
      </section>

      {isDeleting && <DeleteAccountDialog onClose={() => setIsDeleting(false)} />}
    </>
  );
}

export default SettingsPage;
