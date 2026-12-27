import { useEffect } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

const home = document.title;
const titles: Record<string, string> = {
  "/login": "Log in",
  "/signup": "Sign up",
  "/forgot-password": "Reset your password",
  "/reset-password": "New password",
  "/verify-email": "Confirm your email",
  "/privacy": "Privacy policy",
  "/terms": "Terms",
  "/today": "Today",
  "/attendance": "Attendance",
  "/scan": "Scan a sheet",
  "/sheet": "Sign-in sheet",
  "/children": "Children",
  "/invoices": "Invoice",
  "/settings": "Settings"
};

/** What a browser does by itself on an ordinary site: a new title, and a new page starts at its top. */
function PageEffects() {
  const { pathname } = useLocation();
  const how = useNavigationType();

  useEffect(() => {
    document.title = titles[pathname] ? `${titles[pathname]} · DayhomeFlow` : home;
    if (how !== "POP") window.scrollTo({ top: 0, behavior: "instant" });
  }, [pathname, how]);

  return null;
}

export default PageEffects;
