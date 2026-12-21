/** Service-worker registration with an explicit "update available" flow. */
import { toast } from "./hooks";

export function registerServiceWorker() {
  if (!("serviceWorker" in navigator) || import.meta.env.DEV) return;
  window.addEventListener("load", async () => {
    try {
      const reg = await navigator.serviceWorker.register("./sw.js", { scope: "./" });
      reg.addEventListener("updatefound", () => {
        const w = reg.installing;
        w?.addEventListener("statechange", () => {
          if (w.state === "installed" && navigator.serviceWorker.controller) {
            toast("Nouvelle version d'ATLAS disponible — elle sera active au prochain lancement.");
          }
        });
      });
      // Check for updates when the app comes back to the foreground.
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") reg.update().catch(() => undefined);
      });
    } catch {
      /* SW unsupported (e.g. private mode) — app still works online */
    }
  });
  window.addEventListener("offline", () => toast("Hors ligne — affichage des dernières données enregistrées."));
  window.addEventListener("online", () => toast("Connexion rétablie."));
}
