import type { CSSProperties } from "react";
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { endSession, getToken } from "../lib/session";
import ConfirmEmail from "./ConfirmEmail";
import Logo from "./Logo";

const links = [
  { to: "/today", label: "Today", icon: "M4 10.5 8.2 15 16 5.5" },
  { to: "/attendance", label: "Attendance", icon: "M3 4h14v13H3zM3 8.5h14M7.7 8.5V17M12.3 8.5V17" },
  { to: "/children", label: "Children", icon: "M10 9.5a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4ZM3.5 17c.6-3.4 3-5 6.5-5s5.900 1.600 6.500 5" },
  { to: "/invoices", label: "Invoice", icon: "M5 2.500h7l3.500 3.500v11.500H5zM8 9.500h4.500M8 13h4.500" },
  { to: "/settings", label: "Settings", icon: "M3 6h8M15 6h2M3 14h2M9 14h8M13 4v4M7 12v4" }
];

function AppShell() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const at = links.findIndex(({ to }) => to === pathname);

  if (!getToken()) return <Navigate to="/login" replace />;

  const logOut = () => {
    endSession();
    navigate("/login");
  };

  return (
    <div className="shell">
      <a className="skip-link" href="#main">Skip to content</a>

      <header className="side">
        <Link to="/today" className="side-logo" aria-label="DayhomeFlow, today">
          <Logo />
        </Link>

        <nav className="side-nav" aria-label="Main">
          <span className="side-pill" aria-hidden="true" data-hidden={at < 0} style={{ "--at": Math.max(0, at) } as CSSProperties} />
          {links.map((link) => (
            <NavLink key={link.to} to={link.to}>
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d={link.icon} /></svg>
              {link.label}
            </NavLink>
          ))}
        </nav>

        <button type="button" className="side-logout" onClick={logOut}>Log out</button>
      </header>

      <main id="main" className="page" tabIndex={-1}>
        <ConfirmEmail />
        <div key={pathname} className="page-in"><Outlet /></div>
      </main>
    </div>
  );
}

export default AppShell;
