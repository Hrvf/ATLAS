import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { decryptBackup, encryptBackup } from "../../src/data/crypto";
import type { Instrument } from "../../src/data/types";
import type { MarketRow } from "../../src/data/useMarket";
import type { Transaction } from "../../src/fin/portfolio";
import { evaluateAlerts, type Alert } from "../../src/modules/alerts";
import { buildPrompt, companyDossier, portfolioDossier } from "../../src/modules/dossier";
import { csvToTransactions, exportAll, importAll, transactionsToCsv, validateBackup } from "../../src/storage/backup";
import { getAll, kvGet, kvSet, put } from "../../src/storage/db";

const tx = (o: Partial<Transaction>): Transaction => ({ id: "t1", portfolioId: "p1", date: "2024-01-02", type: "BUY", symbol: "AAPL", quantity: 10, price: 100, fees: 1, currency: "USD", fxToBase: 0.9, ...o });

describe("IndexedDB storage & backup", () => {
  it("round-trips personal data and never exports device keys", async () => {
    await put("transactions", tx({}));
    await put("portfolios", { id: "p1", name: "PEA", baseCurrency: "EUR", createdAt: "2024-01-01" });
    await kvSet("settings", { demo: false });
    await kvSet("apiKeys", { twelvedata: "SECRETKEY1234567890" });
    await kvSet("dataKey", "fake-crypto-key");
    const b = await exportAll();
    expect(b.stores.transactions).toHaveLength(1);
    expect(JSON.stringify(b)).not.toContain("SECRETKEY");
    expect(b.kv.dataKey).toBeUndefined();
    expect(b.kv.settings).toEqual({ demo: false });
    const n = await importAll(JSON.parse(JSON.stringify(b)), "replace");
    expect(n).toBe(2);
    expect((await getAll("transactions")).length).toBe(1);
    expect(await kvGet("apiKeys")).toEqual({ twelvedata: "SECRETKEY1234567890" }); // untouched by import
  });

  it("rejects malformed or foreign backup files", () => {
    expect(() => validateBackup({ format: "x" })).toThrow();
    expect(() => validateBackup({ format: "atlas-backup", version: 1, stores: { evil: [] }, kv: {} })).toThrow(/inconnu/);
    expect(() => validateBackup({ format: "atlas-backup", version: 1, stores: { transactions: [{ noid: 1 }] }, kv: {} })).toThrow();
  });

  it("encrypted backup round-trip; wrong passphrase fails", async () => {
    const enc = await encryptBackup("correct horse battery", JSON.stringify({ a: 1 }));
    expect(enc).not.toContain('"a"');
    expect(JSON.parse(await decryptBackup("correct horse battery", enc))).toEqual({ a: 1 });
    await expect(decryptBackup("wrong passphrase!!", enc)).rejects.toThrow();
  });
});

describe("CSV import/export", () => {
  it("round-trips transactions and neutralises formula injection", () => {
    const csv = transactionsToCsv([tx({ note: "=HYPERLINK(\"http://evil\")" }), tx({ id: "t2", type: "SELL", quantity: 5, price: 120, note: "a;b,\"c\"" })]);
    expect(csv).toContain("'=HYPERLINK");
    const { txs, errors } = csvToTransactions(csv, "p9", () => "new");
    expect(errors).toEqual([]);
    expect(txs).toHaveLength(2);
    expect(txs[0].portfolioId).toBe("p9");
    expect(txs[0].note?.startsWith("=")).toBe(true); // restored text, but stored as plain string
    expect(txs[1]).toMatchObject({ type: "SELL", quantity: 5, price: 120, note: 'a;b,"c"' });
  });
  it("reports invalid lines instead of guessing", () => {
    const { txs, errors } = csvToTransactions("date,type,symbol\n2024-13-01x,BUY,AAPL\n2024-01-01,STEAL,AAPL", "p", () => "x");
    expect(txs).toHaveLength(0);
    expect(errors).toHaveLength(2);
  });
});

describe("alerts", () => {
  const inst = { s: "AAPL", n: "Apple", c: "equity", x: "NASDAQ", cur: "USD", co: "US" } as Instrument;
  const row = { inst, last: 210, changePct: -0.04, date: "2026-12-18", status: "eod", provider: "x", spark: [], perf: {}, entry: { s: "AAPL", last: 210, prev: 218.75, date: "2026-12-18", spark: [], perf: {}, earningsDate: "2026-12-24" } } as unknown as MarketRow;
  const m = { bySymbol: new Map([["AAPL", row]]) };
  const a = (o: Partial<Alert>): Alert => ({ id: "a", kind: "priceAbove", symbol: "AAPL", threshold: 200, active: true, createdAt: "", ...o });
  it("evaluates price, change, earnings and macro thresholds", () => {
    const res = evaluateAlerts(
      [a({}), a({ id: "b", kind: "priceBelow", threshold: 200 }), a({ id: "c", kind: "dayChangeBelow", threshold: 3 }), a({ id: "d", kind: "earningsWithin", threshold: 7 }), a({ id: "e", kind: "macroAbove", symbol: undefined, seriesId: "S", threshold: 3 }), a({ id: "f", active: false })],
      m,
      [{ id: "S", label: "CPI", country: "US", unit: "%", frequency: "monthly", provider: "", source: "", sourceUrl: "", license: "", retrievedAt: "", status: "historical", points: [{ t: "2026-11", v: 3.2 }] }],
      new Date("2026-12-20T00:00:00Z"),
    );
    expect(res.map((r) => r.alert.id).sort()).toEqual(["a", "c", "d", "e"]);
  });
});

describe("ATLAS Intelligence dossier", () => {
  it("contains only provided data and lists what is missing", () => {
    const d = companyDossier({ inst: { s: "XYZ", n: "Xyz Corp", c: "equity", cur: "USD", x: "NYSE" }, history: null, fundamentals: null, generatedAt: "2026-12-21T10:00:00Z" });
    expect(d.missing.join(" ")).toMatch(/Historique de cours indisponible/);
    expect(d.missing.join(" ")).toMatch(/États financiers indisponibles/);
    expect(d.markdown).not.toMatch(/\d+\s?%/); // no invented percentages
    const p = buildPrompt(d, "valuation");
    expect(p).toContain("N'invente aucun chiffre");
    expect(p).toContain("Xyz Corp");
  });
  it("builds ratios from statements and flags DEMO data", () => {
    const bars = Array.from({ length: 300 }, (_, i) => ({ time: new Date(Date.UTC(2025, 0, 1) + i * 864e5).toISOString().slice(0, 10), open: 100 + i, high: 101 + i, low: 99 + i, close: 100 + i }));
    const d = companyDossier({
      inst: { s: "XYZ", n: "Xyz", c: "equity", cur: "USD" },
      history: { symbol: "XYZ", bars, adjusted: true, meta: { provider: "DEMO", retrievedAt: "", status: "demo" } },
      fundamentals: { symbol: "XYZ", source: "SEC EDGAR", retrievedAt: "2026-12-01T00:00:00Z", years: [{ fy: 2025, periodEnd: "2025-12-31", currency: "USD", revenue: 1000, netIncome: 100, equity: 500 }] },
    });
    expect(d.markdown).toContain("FY2025");
    expect((d.data.ratios as Record<string, number>).netMargin).toBeCloseTo(0.1);
    expect(d.missing.join(" ")).toMatch(/DÉMO/);
  });
  it("portfolio dossier flags positions without price", () => {
    const d = portfolioDossier({ name: "Test", base: "EUR", totals: { value: 100, cash: 0, invested: 90 }, positions: [{ symbol: "A", name: "A", quantity: 1, value: null, weight: null, pnlPct: null, currency: "EUR" }] });
    expect(d.missing).toEqual(["Cours indisponible pour A"]);
  });
});
