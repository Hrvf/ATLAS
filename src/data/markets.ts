/** Regular trading sessions of major exchanges (local time). Public holidays are NOT modelled. */
export interface Exchange {
  id: string;
  name: string;
  city: string;
  tz: string;
  open: string; // HH:MM local
  close: string;
  lunch?: [string, string];
}

export const EXCHANGES: Exchange[] = [
  { id: "NYSE", name: "NYSE / Nasdaq", city: "New York", tz: "America/New_York", open: "09:30", close: "16:00" },
  { id: "XPAR", name: "Euronext", city: "Paris", tz: "Europe/Paris", open: "09:00", close: "17:30" },
  { id: "XETR", name: "Xetra", city: "Francfort", tz: "Europe/Berlin", open: "09:00", close: "17:30" },
  { id: "XLON", name: "LSE", city: "Londres", tz: "Europe/London", open: "08:00", close: "16:30" },
  { id: "XTKS", name: "Bourse de Tokyo", city: "Tokyo", tz: "Asia/Tokyo", open: "09:00", close: "15:30", lunch: ["11:30", "12:30"] },
  { id: "XHKG", name: "HKEX", city: "Hong Kong", tz: "Asia/Hong_Kong", open: "09:30", close: "16:00", lunch: ["12:00", "13:00"] },
];

export function localParts(date: Date, tz: string) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { weekday: get("weekday"), hhmm: `${get("hour").replace("24", "00")}:${get("minute")}` };
}

export type SessionState = "open" | "closed" | "lunch" | "weekend";

export function sessionState(ex: Exchange, date = new Date()): { state: SessionState; local: string } {
  const { weekday, hhmm } = localParts(date, ex.tz);
  if (weekday === "Sat" || weekday === "Sun") return { state: "weekend", local: hhmm };
  if (ex.lunch && hhmm >= ex.lunch[0] && hhmm < ex.lunch[1]) return { state: "lunch", local: hhmm };
  return { state: hhmm >= ex.open && hhmm < ex.close ? "open" : "closed", local: hhmm };
}
