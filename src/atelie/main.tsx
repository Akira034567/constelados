import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Atelie } from "./Atelie";
import "./atelie.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Atelie />
  </StrictMode>,
);
