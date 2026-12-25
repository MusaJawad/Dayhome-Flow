import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api/api";

/** Shown only to accounts that photo scanning is turned on for. */
let wasAvailable = false;

function ScanLink() {
  const [isAvailable, setIsAvailable] = useState(wasAvailable);

  useEffect(() => {
    let current = true;
    api.get<{ available: boolean }>("/Scans/status").then(
      ({ data }) => {
        wasAvailable = data.available;
        if (current) setIsAvailable(data.available);
      },
      () => {} // The rest of the page works without it.
    );
    return () => {
      current = false;
    };
  }, []);

  return (
    <Link className="button-quiet scan-link" to="/scan" inert={!isAvailable}>
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path d="M2.500 6.500h3.500l1.500-2.500h5l1.500 2.500h3.500V16h-15zM10 13.500a2.800 2.800 0 1 0 0-5.600 2.800 2.800 0 0 0 0 5.600Z" />
      </svg>
      Scan a paper sheet
    </Link>
  );
}

export default ScanLink;
