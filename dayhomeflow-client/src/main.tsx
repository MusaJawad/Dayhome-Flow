import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/bagel-fat-one/latin-400.css";
import "@fontsource-variable/gabarito";
import "@fontsource-variable/onest";
import "./styles/base.css";
import "./styles/landing.css";
import "./styles/scan-demo.css";
import "./styles/app.css";
import App from "./App";

// Older bookmarks look like /#/dashboard. Send them to the matching clean URL.
if (window.location.hash.startsWith("#/")) {
  window.history.replaceState(null, "", window.location.hash.slice(1));
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
