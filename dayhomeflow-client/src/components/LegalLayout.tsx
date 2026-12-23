import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { legalUpdated } from "../lib/site";
import Logo from "./Logo";

function LegalLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="legal">
      <header className="legal-top">
        <Link to="/" aria-label="DayhomeFlow home"><Logo /></Link>
        <nav aria-label="Policies">
          <Link to="/privacy">Privacy</Link>
          <Link to="/terms">Terms</Link>
        </nav>
      </header>
      <main>
        <h1>{title}</h1>
        <p className="legal-date">Last updated {legalUpdated}</p>
        {children}
      </main>
    </div>
  );
}

export default LegalLayout;
