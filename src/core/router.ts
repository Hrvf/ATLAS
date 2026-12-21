/** Tiny hash router (GitHub Pages friendly: no server rewrite needed). */
import { useSyncExternalStore } from "react";

export interface Route {
  path: string; // e.g. "asset"
  params: string[]; // e.g. ["AAPL"]
  query: URLSearchParams;
}

function parse(): Route {
  const h = decodeURIComponent(location.hash.replace(/^#\/?/, ""));
  const [p, q = ""] = h.split("?");
  const parts = p.split("/").filter(Boolean);
  return { path: parts[0] ?? "", params: parts.slice(1), query: new URLSearchParams(q) };
}

let current = parse();
const subs = new Set<() => void>();
window.addEventListener("hashchange", () => {
  current = parse();
  subs.forEach((s) => s());
  window.scrollTo({ top: 0 });
});

export function useRoute(): Route {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => current,
  );
}

export function navigate(to: string) {
  const target = to.startsWith("#") ? to : `#/${to.replace(/^\//, "")}`;
  if (location.hash !== target) location.hash = target;
}

export const href = (to: string) => `#/${to.replace(/^\//, "")}`;
export const assetHref = (s: string) => href(`asset/${encodeURIComponent(s)}`);
