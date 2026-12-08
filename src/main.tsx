import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

const splash = document.getElementById("boot-splash");
if (splash) {
  splash.classList.add("is-leaving");
  setTimeout(() => splash.remove(), 600);
}
