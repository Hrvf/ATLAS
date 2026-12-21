import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

/** Emits sw.js with the list of built files to precache (offline-first app shell). */
function serviceWorker(): Plugin {
  return {
    name: "atlas-sw",
    apply: "build",
    generateBundle(_, bundle) {
      const files = Object.keys(bundle).filter((f) => !f.endsWith(".map"));
      const extra = ["./", "./index.html", "./manifest.webmanifest", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/apple-touch-icon.png", "./icons/logo.svg"];
      const list = [...extra, ...files.map((f) => `./${f}`)];
      const version = createHash("sha256").update(list.join("|")).digest("hex").slice(0, 12);
      const src = readFileSync("src/sw-template.js", "utf8").replace("__VERSION__", version).replace("__PRECACHE__", JSON.stringify([...new Set(list)]));
      this.emitFile({ type: "asset", fileName: "sw.js", source: src });
    },
  };
}

// Relative base so the build works on any GitHub Pages path (https://<user>.github.io/<repo>/).
export default defineConfig({
  base: "./",
  plugins: [react(), serviceWorker()],
  build: {
    target: "es2022",
    sourcemap: false,
    chunkSizeWarningLimit: 900,
  },
  worker: { format: "es" },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    environment: "node",
  },
} as never);
