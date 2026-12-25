import { useCallback, useRef, useState } from "react";
import type { SyntheticEvent } from "react";
import { useSearchParams } from "react-router-dom";
import api, { errorText } from "../api/api";
import BusyButton from "../components/BusyButton";
import Dialog from "../components/Dialog";
import type { DialogHandle } from "../components/Dialog";
import LoadError from "../components/LoadError";
import Loading from "../components/Loading";
import { useToast } from "../components/toastContext";
import { useLoad } from "../lib/useLoad";
import type { Child } from "../types";

const loadChildren = async () => (await api.get<Child[]>("/Children")).data;

const toBody = (child: Child, changes: Partial<Child> = {}) => {
  const next = { ...child, ...changes };
  return {
    firstName: next.firstName,
    lastName: next.lastName,
    parentName: next.parentName || null,
    parentEmail: next.parentEmail || null,
    parentPhone: next.parentPhone || null,
    dailyRate: next.dailyRate ?? 0,
    isActive: next.isActive
  };
};

type DialogProps = { child?: Child; onClose: () => void; onSaved: () => void };

function ChildDialog({ child, onClose, onSaved }: DialogProps) {
  const toast = useToast();
  const dialog = useRef<DialogHandle>(null);
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const save = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const body = {
      firstName: text("firstName"),
      lastName: text("lastName"),
      parentName: text("parentName") || null,
      parentEmail: text("parentEmail") || null,
      parentPhone: text("parentPhone") || null,
      dailyRate: child?.dailyRate ?? 0,
      isActive: child?.isActive ?? true
    };

    if (!body.firstName || !body.lastName) {
      setError("Enter the child's first and last name.");
      return;
    }

    setError("");
    setIsSaving(true);
    try {
      await (child ? api.put(`/Children/${child.id}`, body) : api.post("/Children", body));
      toast(child ? `${body.firstName}'s details saved` : `${body.firstName} added`);
      onSaved();
      dialog.current?.close();
    } catch (err) {
      setError(errorText(err, "Couldn't save these details. Try again."));
      setIsSaving(false);
    }
  };

  return (
    <Dialog ref={dialog} title={child ? "Edit details" : "Add a child"} onClose={onClose}>
      <form className="form" onSubmit={save}>
        <div className="form-row">
          <label className="field">
            First name
            <input name="firstName" maxLength={100} defaultValue={child?.firstName} autoFocus />
          </label>
          <label className="field">
            Last name
            <input name="lastName" maxLength={100} defaultValue={child?.lastName} />
          </label>
        </div>
        <label className="field">
          Parent or guardian (appears on the invoice)
          <input name="parentName" maxLength={100} defaultValue={child?.parentName ?? ""} />
        </label>
        <div className="form-row">
          <label className="field">
            Phone
            <input name="parentPhone" type="tel" maxLength={25} defaultValue={child?.parentPhone ?? ""} />
          </label>
          <label className="field">
            Email
            <input name="parentEmail" type="email" maxLength={150} defaultValue={child?.parentEmail ?? ""} />
          </label>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-actions">
          <BusyButton type="submit" isBusy={isSaving} busyLabel="Saving">
            {child ? "Save details" : "Add child"}
          </BusyButton>
        </div>
      </form>
    </Dialog>
  );
}

function ChildrenPage() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const { data, error, isReloading, isStale, reload } = useLoad(loadChildren, "children");
  const [moving, setMoving] = useState<number[]>([]);
  const [editing, setEditing] = useState<Child | null>(null);
  const [search, setSearch] = useState("");
  const isAdding = params.has("add");

  const matches = (child: Child) =>
    `${child.firstName} ${child.lastName} ${child.parentName ?? ""}`
      .toLowerCase()
      .includes(search.trim().toLowerCase());

  const active = data?.filter((child) => child.isActive) ?? [];
  const past = data?.filter((child) => !child.isActive) ?? [];
  const visible = active.filter(matches);

  const setActive = useCallback(
    async (child: Child, isActive: boolean) => {
      setMoving((all) => [...all, child.id]);
      try {
        await api.put(`/Children/${child.id}`, toBody(child, { isActive }));
        toast(
          isActive
            ? `${child.firstName} is back on your list`
            : `${child.firstName} moved to past children. Their records are kept.`
        );
        await reload();
      } catch (err) {
        toast(errorText(err, `Couldn't update ${child.firstName}. Try again.`), "error");
      } finally {
        setMoving((all) => all.filter((id) => id !== child.id));
      }
    },
    [reload, toast]
  );

  const renderChild = (child: Child) => (
    <li key={child.id} className="person">
      <div className="person-name">
        <strong>{child.firstName} {child.lastName}</strong>
        <span>{child.parentName || "No parent name yet"}</span>
      </div>
      <div className="person-contact">
        {child.parentPhone && <a href={`tel:${child.parentPhone}`}>{child.parentPhone}</a>}
        {child.parentEmail && <a href={`mailto:${child.parentEmail}`}>{child.parentEmail}</a>}
      </div>
      <div className="person-actions">
        <button type="button" className="button-quiet" aria-label={`Edit ${child.firstName} ${child.lastName}`} onClick={() => setEditing(child)}>
          Edit
        </button>
        <BusyButton className="button-quiet" isBusy={moving.includes(child.id)} onClick={() => setActive(child, !child.isActive)}>
          {child.isActive ? "Move to past" : "Bring back"}
        </BusyButton>
      </div>
    </li>
  );

  return (
    <>
      {isStale && <span className="refreshing" aria-hidden="true" />}
      <header className="page-head">
        <div>
          <h1>Children</h1>
          <p>{data ? `${active.length} in your care` : "Names and parent contacts"}</p>
        </div>
        <button type="button" className="button" onClick={() => setParams({ add: "1" })}>Add a child</button>
      </header>

      {error && <LoadError message={error} isRetrying={isReloading} onRetry={reload} />}
      {!data && !error && <Loading label="Loading children" shape="list" />}

      {data && active.length === 0 && (
        <div className="empty">
          <h2>Your list is empty</h2>
          <p>Start with a name. You can add the parent's details later.</p>
        </div>
      )}

      {active.length > 5 && (
        <label className="field search">
          Find a child or parent
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
      )}

      {active.length > 0 && visible.length === 0 && <p className="loading">No one matches "{search}".</p>}
      {visible.length > 0 && <ul className="people">{visible.map(renderChild)}</ul>}

      {past.length > 0 && (
        <details className="past">
          <summary>Past children ({past.length})</summary>
          <ul className="people">{past.map(renderChild)}</ul>
        </details>
      )}

      {(isAdding || editing) && (
        <ChildDialog
          child={editing ?? undefined}
          onClose={() => {
            setEditing(null);
            if (isAdding) setParams({}, { replace: true });
          }}
          onSaved={reload}
        />
      )}
    </>
  );
}

export default ChildrenPage;
