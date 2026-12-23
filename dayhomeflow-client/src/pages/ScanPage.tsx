import { useEffect, useState } from "react";
import type { ChangeEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import api, { errorText } from "../api/api";
import MonthNav from "../components/MonthNav";
import ScanReview from "../components/ScanReview";
import { useToast } from "../components/toastContext";
import { todayKey } from "../lib/dates";
import { preparePhoto } from "../lib/photo";
import { monthParam, useMonth } from "../lib/useMonth";
import type { ScanResult } from "../types";

type Photo = { blob: Blob; url: string };

function ScanPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const { year, month, setMonth } = useMonth();
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [isReading, setIsReading] = useState(false);
  const [error, setError] = useState("");

  // Free the photo from memory once it is replaced or the page closes.
  useEffect(() => () => void (photo && URL.revokeObjectURL(photo.url)), [photo]);

  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setError("");
    try {
      const blob = await preparePhoto(file);
      setPhoto({ blob, url: URL.createObjectURL(blob) });
    } catch (err) {
      setError(err instanceof Error ? err.message : "This photo couldn't be opened.");
    }
  };

  const read = async () => {
    if (!photo) return;
    const form = new FormData();
    form.append("photo", photo.blob, "sheet.jpg");
    form.append("year", String(year));
    form.append("month", String(month));
    form.append("today", todayKey());

    setError("");
    setIsReading(true);
    try {
      setResult((await api.post<ScanResult>("/Scans", form)).data);
    } catch (err) {
      setError(errorText(err, "This photo couldn't be read. Try a clearer one."));
    } finally {
      setIsReading(false);
    }
  };

  const restart = () => {
    setResult(null);
    setPhoto(null);
    setError("");
  };

  return (
    <>
      <header className="page-head">
        <div>
          <h1>{result ? "Check the reading" : "Scan a paper sheet"}</h1>
          <p>{result ? "Nothing is saved until you say so." : "Take a photo and the names and times are filled in for you to check."}</p>
        </div>
        {!result && !isReading && <MonthNav year={year} month={month} onChange={setMonth} />}
      </header>

      {result && photo ? (
        <ScanReview
          result={result}
          photoUrl={photo.url}
          onRestart={restart}
          onSaved={(message) => {
            toast(message);
            navigate(`/attendance?month=${monthParam(year, month)}`);
          }}
        />
      ) : (
        <div className="scan-start">
          {photo && <img className={isReading ? "scan-preview is-reading" : "scan-preview"} src={photo.url} alt="Your photo of the sheet" />}

          {error && <p className="form-error" role="alert">{error}</p>}

          {isReading ? (
            <p className="scan-progress" role="status">Reading the sheet. This can take up to two minutes.</p>
          ) : (
            <>
              <div className="scan-actions">
                {photo && <button type="button" className="button button-large" onClick={read}>Read this sheet</button>}
                <label className={photo ? "button-quiet scan-file" : "button button-large scan-file"}>
                  <input type="file" accept="image/*" onChange={choose} />
                  {photo ? "Choose another photo" : "Take or choose a photo"}
                </label>
              </div>
              <p className="scan-tip">Lay the sheet flat in good light and fit all of it in the photo. Pick the month it covers first.</p>
              <p className="form-small">
                The photo is sent to Anthropic, an AI company in the United States, to be read.
                DayhomeFlow doesn't keep it. <Link to="/privacy">Privacy policy</Link>
              </p>
            </>
          )}
        </div>
      )}
    </>
  );
}

export default ScanPage;
