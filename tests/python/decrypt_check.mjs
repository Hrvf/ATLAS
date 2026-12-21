// Mirrors src/data/crypto.ts (WebCrypto) to prove Python-encrypted bundles decrypt in the browser.
import { readFileSync } from "node:fs";
import { join } from "node:path";

const [dir, pass] = process.argv.slice(2);
const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
const { salt, iterations, check } = manifest.keyinfo;
const b64 = (s) => Uint8Array.from(Buffer.from(s, "base64"));
const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveKey"]);
const key = await crypto.subtle.deriveKey({ name: "PBKDF2", salt: b64(salt), iterations, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
const dec = async (buf) => new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: buf.slice(0, 12) }, key, buf.slice(12)));
let ok = false;
try {
  ok = new TextDecoder().decode(await dec(b64(check))) === "ATLAS-OK";
} catch {
  ok = false;
}
if (!ok) {
  console.log(JSON.stringify({ check: false }));
  process.exit(0);
}
const plain = await dec(new Uint8Array(readFileSync(join(dir, "r/test.bin"))));
const stream = new Blob([plain]).stream().pipeThrough(new DecompressionStream("gzip"));
const data = JSON.parse(await new Response(stream).text());
console.log(JSON.stringify({ check: true, data }));
