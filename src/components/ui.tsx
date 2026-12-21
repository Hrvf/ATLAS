import type { ReactNode } from "react";
import { ago, fmtDate, fmtPct, signClass } from "../core/format";
import type { DataStatus } from "../data/types";

const STATUS_LABEL: Record<DataStatus, string> = {
  realtime: "TEMPS RÉEL",
  delayed: "DIFFÉRÉ",
  eod: "CLÔTURE",
  historical: "HISTORIQUE",
  stale: "ANCIEN",
  unavailable: "INDISPONIBLE",
  demo: "DEMO · SIMULÉ",
};

export function DataBadge({ status, date, provider, title }: { status: DataStatus; date?: string | null; provider?: string; title?: string }) {
  const tip = [provider && `Source : ${provider}`, date && `Donnée du ${fmtDate(date, date.length > 10)}`, title].filter(Boolean).join(" · ");
  return (
    <span className={`badge ${status}`} title={tip}>
      {STATUS_LABEL[status]}
      {date && status !== "unavailable" ? <span style={{ fontWeight: 400, opacity: 0.85 }}> · {date.length > 10 ? ago(date) : fmtDate(date)}</span> : null}
    </span>
  );
}

export function CalcBadge({ formula }: { formula?: string }) {
  return (
    <span className="badge calc" title={formula ? `Calculé : ${formula}` : "Valeur calculée par ATLAS"}>
      CALC
    </span>
  );
}

export function Panel({ title, right, children, className = "", flush }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={`panel ${flush ? "flush" : ""} ${className}`}>
      {(title || right) && (
        <div className="panel-head">
          {typeof title === "string" ? <h3>{title}</h3> : title}
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export function Change({ value, digits = 2 }: { value: number | null | undefined; digits?: number }) {
  return <span className={`num ${signClass(value)}`}>{fmtPct(value, digits)}</span>;
}

export function Stat({ k, v, hint, className = "" }: { k: ReactNode; v: ReactNode; hint?: string; className?: string }) {
  return (
    <div className="stat" title={hint}>
      <div className="k">{k}</div>
      <div className={`v ${className}`}>{v}</div>
    </div>
  );
}

export function Seg<T extends string>({ options, value, onChange, label }: { options: { v: T; l: string }[]; value: T; onChange: (v: T) => void; label?: string }) {
  return (
    <div className="seg" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button key={o.v} role="tab" aria-selected={o.v === value} className={o.v === value ? "on" : ""} onClick={() => onChange(o.v)}>
          {o.l}
        </button>
      ))}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function Loading({ label = "Chargement…" }: { label?: string }) {
  return <div className="empty faint">{label}</div>;
}

export function ErrorBox({ error }: { error: Error | string }) {
  return <div className="banner err small">{typeof error === "string" ? error : error.message}</div>;
}

export function NumField({ label, value, onChange, step = "any", suffix, min, max }: { label: string; value: number; onChange: (v: number) => void; step?: string; suffix?: string; min?: number; max?: number }) {
  return (
    <label className="lbl">
      <span>
        {label}
        {suffix ? <span className="faint"> ({suffix})</span> : null}
      </span>
      <input
        className="field num"
        type="number"
        inputMode="decimal"
        step={step}
        min={min}
        max={max}
        value={Number.isFinite(value) ? value : ""}
        onChange={(e) => onChange(e.target.value === "" ? NaN : Number(e.target.value))}
      />
    </label>
  );
}

/** Percent input: displays 5 for 0.05. */
export function PctField({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return <NumField label={label} suffix="%" value={Math.round(value * 1e6) / 1e4} onChange={(v) => onChange(v / 100)} />;
}

export function TextField({ label, value, onChange, placeholder, type = "text" }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; type?: string }) {
  return (
    <label className="lbl">
      <span>{label}</span>
      <input className="field" type={type} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} autoComplete="off" autoCapitalize="off" spellCheck={false} />
    </label>
  );
}

export function Select<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: { v: T; l: string }[] }) {
  return (
    <label className="lbl">
      <span>{label}</span>
      <select className="field" value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => (
          <option key={o.v} value={o.v}>
            {o.l}
          </option>
        ))}
      </select>
    </label>
  );
}
