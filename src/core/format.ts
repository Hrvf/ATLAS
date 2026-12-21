/** Number / date formatting (fr-FR conventions, explicit "—" for missing values). */
export const DASH = "—";
const nf = (min: number, max: number) => new Intl.NumberFormat("fr-FR", { minimumFractionDigits: min, maximumFractionDigits: max });
const cache = new Map<string, Intl.NumberFormat>();
const f = (min: number, max: number) => {
  const k = `${min}-${max}`;
  if (!cache.has(k)) cache.set(k, nf(min, max));
  return cache.get(k) as Intl.NumberFormat;
};

const ok = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

export function fmtNum(x: number | null | undefined, digits?: number): string {
  if (!ok(x)) return DASH;
  if (digits == null) {
    const a = Math.abs(x);
    digits = a >= 1000 ? 2 : a >= 10 ? 2 : a >= 1 ? 3 : 4;
  }
  return f(digits, digits).format(x);
}

export function fmtPrice(x: number | null | undefined): string {
  if (!ok(x)) return DASH;
  const a = Math.abs(x);
  return f(a >= 100 ? 2 : a >= 1 ? 2 : 4, a >= 100 ? 2 : a >= 1 ? 3 : 5).format(x);
}

export function fmtPct(x: number | null | undefined, digits = 2, signed = true): string {
  if (!ok(x)) return DASH;
  const s = f(digits, digits).format(x * 100);
  return `${signed && x > 0 ? "+" : ""}${s} %`;
}

export function fmtBig(x: number | null | undefined, cur = ""): string {
  if (!ok(x)) return DASH;
  const a = Math.abs(x);
  const [d, u] = a >= 1e12 ? [1e12, " T"] : a >= 1e9 ? [1e9, " Md"] : a >= 1e6 ? [1e6, " M"] : a >= 1e3 ? [1e3, " k"] : [1, ""];
  return `${f(0, a >= 1e3 ? 2 : 0).format(x / d)}${u}${cur ? ` ${cur}` : ""}`;
}

export function fmtMoney(x: number | null | undefined, cur = "EUR", digits = 2): string {
  if (!ok(x)) return DASH;
  try {
    return new Intl.NumberFormat("fr-FR", { style: "currency", currency: cur, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(x);
  } catch {
    return `${f(digits, digits).format(x)} ${cur}`;
  }
}

export function fmtX(x: number | null | undefined, digits = 1): string {
  return ok(x) ? `${f(digits, digits).format(x)}×` : DASH;
}

export function fmtDate(iso: string | null | undefined, withTime = false): string {
  if (!iso) return DASH;
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("fr-FR", withTime ? { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" } : { day: "2-digit", month: "short", year: "numeric" });
}

export function ago(iso: string | null | undefined): string {
  if (!iso) return DASH;
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms)) return DASH;
  const m = Math.round(ms / 60000);
  if (m < 1) return "à l'instant";
  if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60);
  if (h < 48) return `il y a ${h} h`;
  return `il y a ${Math.round(h / 24)} j`;
}

export const signClass = (x: number | null | undefined) => (!ok(x) || x === 0 ? "" : x > 0 ? "up" : "down");

export const todayIso = () => new Date().toISOString().slice(0, 10);
