import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import api, { errorText } from "../api/api";
import BusyButton from "../components/BusyButton";
import HoursSheet from "../components/HoursSheet";
import type { SheetCell, SheetRow } from "../components/HoursSheet";
import LoadError from "../components/LoadError";
import Loading from "../components/Loading";
import MonthNav from "../components/MonthNav";
import Tick from "../components/Tick";
import { useToast } from "../components/toastContext";
import { dateKey, formatMonth, isWeekend, todayKey } from "../lib/dates";
import { useLoad } from "../lib/useLoad";
import { monthParam, useMonth } from "../lib/useMonth";
import type { InvoiceChildLine, InvoicePreview } from "../types";

function toCell(value: string): SheetCell {
  if (value === "x") return { value, kind: "blank", label: "not a contracted day" };
  if (value === "a") return { value, kind: "absent", label: "absent" };
  if (value === "0") return { value, kind: "gap", label: "missing a time" };
  return { value, kind: "hours", label: `${value} hours` };
}

/** "November 3 and 4", or a count when a list would be too long to read. */
function describeDays(monthName: string, days: number[]) {
  if (days.length > 5) return `${days.length} weekdays`;
  const list = new Intl.ListFormat("en-CA", { type: "conjunction" }).format(days.map(String));
  return `${monthName.split(" ")[0]} ${list}`;
}

function InvoicePage() {
  const toast = useToast();
  const { year, month, setMonth } = useMonth();
  const [isDownloading, setIsDownloading] = useState(false);
  const [isDownloaded, setIsDownloaded] = useState(false);
  const monthName = formatMonth(year, month);

  const load = useCallback(
    async () =>
      (await api.get<InvoicePreview>("/Invoices/preview", { params: { year, month } })).data,
    [year, month]
  );
  const { data, error, isReloading, isStale, reload } = useLoad(load, `invoice ${year}-${month}`);

  const rows: SheetRow[] = (data?.children ?? []).map((child) => ({
    id: child.childId,
    name: child.childName,
    cells: child.days.map((day) => toCell(day.value)),
    total: child.totalHours
  }));

  const today = todayKey();
  const daysWith = (child: InvoiceChildLine, value: string) =>
    child.days
      .filter(
        ({ day, value: v }) =>
          v === value &&
          dateKey(year, month, day) <= today &&
          (value === "0" || !isWeekend(year, month, day))
      )
      .map(({ day }) => day);

  const checks = (data?.children ?? []).flatMap((child) => {
    const missing = daysWith(child, "0");
    const empty = daysWith(child, "x");
    return [
      missing.length > 0 && {
        key: `${child.childId}-0`,
        urgent: true,
        name: child.childName,
        text: `is missing a drop-off or pick-up time on ${describeDays(monthName, missing)}. No hours will be counted.`
      },
      empty.length > 0 && {
        key: `${child.childId}-x`,
        urgent: false,
        name: child.childName,
        text: `has nothing recorded on ${describeDays(monthName, empty)}. The form will show x there, meaning not a contracted day.`
      }
    ].filter((check) => check !== false);
  });
  checks.sort((a, b) => Number(b.urgent) - Number(a.urgent));

  const download = async () => {
    setIsDownloading(true);
    try {
      const response = await api.get<Blob>("/Invoices/export/excel", {
        params: { year, month },
        responseType: "blob"
      });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = `DayhomeFlow-Invoice-${monthParam(year, month)}.xlsx`;
      link.click();
      URL.revokeObjectURL(url);
      toast(`${monthName} invoice downloaded`);
      setIsDownloaded(true);
      window.setTimeout(() => setIsDownloaded(false), 2500);
    } catch (err) {
      toast(errorText(err, "Couldn't create the invoice. Try again."), "error");
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <>
      {isStale && <span className="refreshing" aria-hidden="true" />}
      <header className="page-head">
        <div>
          <h1>Invoice</h1>
          <p>Check the month, then download it on the agency's Excel form.</p>
        </div>
        <MonthNav year={year} month={month} onChange={setMonth} />
      </header>

      {error && <LoadError message={error} isRetrying={isReloading} onRetry={reload} />}
      {!data && !error && <Loading label="Loading the invoice" shape="sheet" />}

      {data && rows.length === 0 && (
        <div className="empty">
          <h2>Nothing to invoice yet</h2>
          <p>Add the children in your care and mark their days first.</p>
          <Link className="button" to="/children?add=1">Add a child</Link>
        </div>
      )}

      {rows.length > 0 && (
        <>
          <section className="checks">
            <div className="checks-body">
              <h2>{checks.length > 0 ? "Check before you send" : <><Tick />Every weekday is accounted for</>}</h2>
              {checks.length > 0 && (
                <ul>
                  {checks.map((check) => (
                    <li key={check.key} className={check.urgent ? "is-urgent" : undefined}>
                      <strong>{check.name}</strong> {check.text}
                    </li>
                  ))}
                </ul>
              )}
              <p>
                Fees and deductions are left blank on the form.
                {checks.length > 0 && (
                  <> <Link to={`/attendance?month=${monthParam(year, month)}`}>Fix days in Attendance</Link></>
                )}
              </p>
            </div>
            <BusyButton
              className="button button-large"
              isBusy={isDownloading}
              busyLabel="Creating the file"
              isDone={isDownloaded}
              doneLabel="Downloaded"
              onClick={download}
            >
              Download Excel invoice
            </BusyButton>
          </section>

          <HoursSheet year={year} month={month} rows={rows} />
        </>
      )}
    </>
  );
}

export default InvoicePage;
