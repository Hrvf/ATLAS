/**
 * Backup / restore of personal data (JSON, CSV, encrypted JSON). Manual transfer
 * between iPhone and iPad via Files / AirDrop — no cloud, no server.
 */
import { PERSONAL_STORES, clearStore, getAll, getAllKv, kvSet, put, type StoreName } from "./db";
import type { Transaction } from "../fin/portfolio";

/** Keys in the kv store that must never leave the device (derived keys, API keys). */
const NON_EXPORTABLE_KV = new Set(["dataKey", "apiKeys"]);

export interface BackupFile {
  format: "atlas-backup";
  version: 1;
  exportedAt: string;
  stores: Partial<Record<StoreName, unknown[]>>;
  kv: Record<string, unknown>;
}

export async function exportAll(): Promise<BackupFile> {
  const stores: BackupFile["stores"] = {};
  for (const s of PERSONAL_STORES) if (s !== "kv") stores[s] = await getAll(s);
  const kvAll = await getAllKv();
  const kv = Object.fromEntries(Object.entries(kvAll).filter(([k]) => !NON_EXPORTABLE_KV.has(k)));
  return { format: "atlas-backup", version: 1, exportedAt: new Date().toISOString(), stores, kv };
}

export function validateBackup(o: unknown): asserts o is BackupFile {
  const b = o as BackupFile;
  if (!b || b.format !== "atlas-backup" || b.version !== 1 || typeof b.stores !== "object") throw new Error("Fichier de sauvegarde ATLAS invalide.");
  for (const [k, rows] of Object.entries(b.stores)) {
    if (!PERSONAL_STORES.includes(k as StoreName)) throw new Error(`Magasin inconnu : ${k}`);
    if (!Array.isArray(rows) || rows.some((r) => typeof r !== "object" || r === null || typeof (r as { id?: unknown }).id !== "string")) throw new Error(`Données invalides dans ${k}`);
  }
}

export async function importAll(o: unknown, mode: "merge" | "replace" = "merge") {
  validateBackup(o);
  let count = 0;
  for (const [k, rows] of Object.entries(o.stores)) {
    const store = k as StoreName;
    if (mode === "replace") await clearStore(store);
    for (const r of rows as { id: string }[]) {
      await put(store, r);
      count++;
    }
  }
  for (const [k, v] of Object.entries(o.kv ?? {})) if (!NON_EXPORTABLE_KV.has(k)) await kvSet(k, v);
  return count;
}

const CSV_COLS: (keyof Transaction)[] = ["id", "portfolioId", "date", "type", "symbol", "quantity", "price", "amount", "fees", "currency", "fxToBase", "note"];

function csvEscape(v: unknown): string {
  if (v == null) return "";
  let s = String(v);
  // Neutralise spreadsheet formula injection.
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s)) s = `'${s}`;
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function transactionsToCsv(txs: Transaction[]): string {
  return [CSV_COLS.join(","), ...txs.map((t) => CSV_COLS.map((c) => csvEscape(t[c])).join(","))].join("\n");
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === "," || ch === ";") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c !== "")) rows.push(row);
  return rows;
}

export function csvToTransactions(text: string, portfolioId: string, newId: () => string): { txs: Transaction[]; errors: string[] } {
  const rows = parseCsv(text.trim());
  const errors: string[] = [];
  if (!rows.length) return { txs: [], errors: ["Fichier vide."] };
  const header = rows[0].map((h) => h.trim());
  const idx = (k: string) => header.indexOf(k);
  const num = (v: string | undefined) => (v == null || v === "" ? undefined : Number(v.replace(",", ".")));
  const txs: Transaction[] = [];
  rows.slice(1).forEach((r, i) => {
    const get = (k: string) => (idx(k) >= 0 ? r[idx(k)]?.trim().replace(/^'/, "") : undefined);
    const t: Transaction = {
      id: get("id") || newId(),
      portfolioId,
      date: get("date") ?? "",
      type: (get("type") ?? "").toUpperCase() as Transaction["type"],
      symbol: get("symbol") || undefined,
      quantity: num(get("quantity")),
      price: num(get("price")),
      amount: num(get("amount")),
      fees: num(get("fees")),
      currency: (get("currency") || "EUR").toUpperCase(),
      fxToBase: num(get("fxToBase")) ?? 1,
      note: get("note") || undefined,
    };
    if (!["BUY", "SELL", "DIVIDEND", "FEE", "DEPOSIT", "WITHDRAWAL", "SPLIT"].includes(t.type)) errors.push(`Ligne ${i + 2} : type inconnu « ${t.type} »`);
    else if (!/^\d{4}-\d{2}-\d{2}$/.test(t.date)) errors.push(`Ligne ${i + 2} : date invalide`);
    else txs.push(t);
  });
  return { txs, errors };
}

export function downloadText(filename: string, text: string, mime = "application/json") {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
