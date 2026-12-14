import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { useNav } from "./app/nav";
import * as core from "./game/core/battle";
import * as battle from "./store/battle";
import * as meta from "./store/meta";
import * as live from "./online/live";
import * as match from "./online/match";
import * as modes from "./online/modes";
import * as session from "./online/session";
import * as solo from "./online/solo";
import { resumeOnline } from "./online/session";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

window.__constelados = { ...window.__constelados, battle, core, meta, nav: useNav, online: { live, match, modes, session, solo } };

// O aparelho estava numa conta online: volta para ela (com o save guardado, antes do servidor responder).
void resumeOnline();

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => void navigator.serviceWorker.register("./sw.js").catch(() => {}));
}

const splash = document.getElementById("boot-splash");
if (splash) {
  splash.classList.add("is-leaving");
  setTimeout(() => splash.remove(), 600);
}
