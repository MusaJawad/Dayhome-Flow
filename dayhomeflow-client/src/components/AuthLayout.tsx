import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import Logo from "./Logo";

const cells = ["8.5", "9", "a", "8.25", "8.75", "x", "x", "9", "8.5", "8.5", "7.75", "9", "x", "x"];

function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="auth">
      <main className="auth-main">
        <Link to="/" aria-label="DayhomeFlow home"><Logo /></Link>
        {children}
      </main>

      <aside className="auth-aside" aria-hidden="true">
        <p>
          <span>Drop-off.</span> <span>Pick-up.</span> <span>Done.</span>
        </p>
        <div className="auth-cells">
          {cells.map((value, index) => (
            <span key={index} className={/\d/.test(value) ? "" : "is-mark"}>{value}</span>
          ))}
        </div>
      </aside>
    </div>
  );
}

export default AuthLayout;
