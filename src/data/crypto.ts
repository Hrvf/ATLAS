/**
 * Client-side decryption of restricted-licence bundles.
 *
 * Datasets whose licence forbids public redistribution (e.g. Yahoo-derived prices) are
 * encrypted in GitHub Actions with AES-256-GCM before being published. The key is derived
 * with PBKDF2-SHA256 from a passphrase that only the owner knows (GitHub secret ATLAS_DATA_KEY).
 * The derived CryptoKey is stored NON-extractable in IndexedDB on the device.
 *
 * Binary format: [12-byte IV][ciphertext+16-byte tag] of gzip(JSON).
 */
const enc = new TextEncoder();

export function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToB64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

export async function deriveKey(passphrase: string, saltB64: string, iterations: number, extractable = false): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", enc.encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt: b64ToBytes(saltB64), iterations, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, extractable, ["decrypt", "encrypt"]);
}

export async function decryptBytes(key: CryptoKey, payload: ArrayBuffer): Promise<Uint8Array> {
  const buf = new Uint8Array(payload);
  const iv = buf.slice(0, 12);
  const ct = buf.slice(12);
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ct));
}

export async function encryptBytes(key: CryptoKey, plain: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv);
  out.set(ct, 12);
  return out;
}

export async function gunzip(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function gzip(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function decryptJson<T>(key: CryptoKey, payload: ArrayBuffer): Promise<T> {
  const plain = await decryptBytes(key, payload);
  const raw = await gunzip(plain as Uint8Array<ArrayBuffer>);
  return JSON.parse(new TextDecoder().decode(raw)) as T;
}

/** Verify a passphrase against the public check token (encrypted constant "ATLAS-OK"). */
export async function verifyKey(key: CryptoKey, checkB64: string): Promise<boolean> {
  try {
    const plain = await decryptBytes(key, b64ToBytes(checkB64).buffer);
    return new TextDecoder().decode(plain) === "ATLAS-OK";
  } catch {
    return false;
  }
}

/** Password-based encryption for user backups (portfolio export). */
export async function encryptBackup(passphrase: string, json: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iterations = 310000;
  const key = await deriveKey(passphrase, bytesToB64(salt), iterations);
  const payload = await encryptBytes(key, enc.encode(json));
  return JSON.stringify({ format: "atlas-backup-encrypted", v: 1, kdf: "PBKDF2-SHA256", iterations, salt: bytesToB64(salt), data: bytesToB64(payload) });
}

export async function decryptBackup(passphrase: string, text: string): Promise<string> {
  const o = JSON.parse(text);
  if (o.format !== "atlas-backup-encrypted") throw new Error("Format de sauvegarde chiffrée inconnu.");
  const key = await deriveKey(passphrase, o.salt, o.iterations);
  try {
    return new TextDecoder().decode(await decryptBytes(key, b64ToBytes(o.data).buffer));
  } catch {
    throw new Error("Phrase de passe incorrecte ou fichier corrompu.");
  }
}
