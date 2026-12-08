import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { useNav } from "./app/nav";
import * as core from "./game/core/battle";
import * as battle from "./store/battle";
import * as meta from "./store/meta";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

window.__constelados = { ...window.__constelados, battle, core, meta, nav: useNav };

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => void navigator.serviceWorker.register("./sw.js").catch(() => {}));
}

const splash = document.getElementById("boot-splash");
if (splash) {
  splash.classList.add("is-leaving");
  setTimeout(() => splash.remove(), 600);
}
