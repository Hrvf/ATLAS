import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { loadSettings } from "./core/settings";
import { registerServiceWorker } from "./core/pwa";
import "./styles/global.css";

loadSettings().finally(() => {
  createRoot(document.getElementById("root") as HTMLElement).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  const boot = document.getElementById("boot");
  if (boot) {
    boot.style.transition = "opacity .35s";
    boot.style.opacity = "0";
    setTimeout(() => boot.remove(), 400);
  }
});

registerServiceWorker();
