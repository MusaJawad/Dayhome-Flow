import { useState } from "react";
import type { SyntheticEvent } from "react";
import api, { errorText } from "../api/api";
import { useToast } from "../components/toastContext";
import { useLoad } from "../lib/useLoad";
import type { ProviderProfile } from "../types";

const loadProfile = async () => (await api.get<ProviderProfile>("/ProviderProfile/me")).data;

function SettingsPage() {
  const toast = useToast();
  const { data, error: loadError, reload } = useLoad(loadProfile);
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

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

      {loadError && <p className="load-error" role="alert">{loadError} <button type="button" onClick={reload}>Try again</button></p>}
      {!data && !loadError && <p className="loading">Loading your details</p>}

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
            <button type="submit" className="button" disabled={isSaving}>{isSaving ? "Saving" : "Save details"}</button>
          </div>
        </form>
      )}
    </>
  );
}

export default SettingsPage;
