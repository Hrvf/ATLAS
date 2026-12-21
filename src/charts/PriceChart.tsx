/**
 * Interactive price chart (TradingView Lightweight Charts™, Apache-2.0 — attribution logo kept).
 * Every indicator is computed from the bars passed in; nothing is drawn where data is missing.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  PriceScaleMode,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type ISeriesApi,
  type SeriesType,
  type Time,
} from "lightweight-charts";
import { adx, atr, bollinger, ema, fibonacciLevels, ichimoku, macd, momentum, obv, roc, rsi, sma, stochastic, vwap, type Bar, type Num } from "../fin/indicators";
import { fmtPct, fmtPrice } from "../core/format";
import { Seg } from "../components/ui";

export type ChartType = "candles" | "line" | "area";
export type Overlay = "sma20" | "sma50" | "sma200" | "ema20" | "ema50" | "bb" | "vwap" | "ichimoku" | "fib";
export type Oscillator = "rsi" | "macd" | "atr" | "adx" | "stoch" | "obv" | "roc" | "mom";
export type Tool = "none" | "trend" | "hline" | "note" | "measure";

export interface Drawing {
  kind: "trend" | "hline" | "note";
  a: { t: string; p: number };
  b?: { t: string; p: number };
  text?: string;
}

const C = { up: "#30D158", down: "#FF453A", accent: "#FF9F0A", text: "#8E8E93", grid: "#2C2C2E", border: "#38383A" };
const OVERLAY_COLORS: Record<string, string> = { sma20: "#7CB7FF", sma50: "#FF9F0A", sma200: "#C084FC", ema20: "#2DD4BF", ema50: "#FBBF24", vwap: "#F5F5F7" };

export function resample(bars: Bar[], tf: "D" | "W" | "M"): Bar[] {
  if (tf === "D") return bars;
  const key = (t: string) => {
    if (tf === "M") return t.slice(0, 7);
    const d = new Date(`${t}T00:00:00Z`);
    const day = (d.getUTCDay() + 6) % 7;
    d.setUTCDate(d.getUTCDate() - day);
    return d.toISOString().slice(0, 10);
  };
  const out: Bar[] = [];
  let cur: Bar | null = null;
  let k = "";
  for (const b of bars) {
    const kb = key(b.time);
    if (!cur || kb !== k) {
      if (cur) out.push(cur);
      cur = { ...b };
      k = kb;
    } else {
      cur.high = Math.max(cur.high, b.high);
      cur.low = Math.min(cur.low, b.low);
      cur.close = b.close;
      cur.time = b.time;
      cur.volume = cur.volume != null && b.volume != null ? cur.volume + b.volume : null;
    }
  }
  if (cur) out.push(cur);
  return out;
}

const toLine = (bars: Bar[], vals: Num[]) => vals.map((v, i) => (v == null ? { time: bars[i].time as Time } : { time: bars[i].time as Time, value: v }));

function addDays(iso: string, n: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export interface CompareSeries {
  symbol: string;
  bars: Bar[];
  color: string;
}

export function PriceChart({
  bars: rawBars,
  symbol,
  compare = [],
  storageKey,
}: {
  bars: Bar[];
  symbol: string;
  compare?: CompareSeries[];
  storageKey?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const mainRef = useRef<ISeriesApi<SeriesType> | null>(null);
  const [type, setType] = useState<ChartType>("candles");
  const [tf, setTf] = useState<"D" | "W" | "M">("D");
  const [range, setRange] = useState<"1M" | "3M" | "6M" | "YTD" | "1A" | "5A" | "MAX">("1A");
  const [log, setLog] = useState(false);
  const [overlays, setOverlays] = useState<Overlay[]>(["sma50", "sma200"]);
  const [oscs, setOscs] = useState<Oscillator[]>(["rsi"]);
  const [tool, setTool] = useState<Tool>("none");
  const [pending, setPending] = useState<{ t: string; p: number } | null>(null);
  const [measure, setMeasure] = useState<string | null>(null);
  const [legend, setLegend] = useState<string>("");
  const [drawings, setDrawings] = useState<Drawing[]>(() => {
    try {
      return storageKey ? (JSON.parse(localStorage.getItem(`atlas:draw:${storageKey}`) ?? "[]") as Drawing[]) : [];
    } catch {
      return [];
    }
  });
  const bars = useMemo(() => resample(rawBars, tf), [rawBars, tf]);
  const hasOhlc = useMemo(() => bars.some((b) => b.high !== b.low), [bars]);
  const hasVolume = useMemo(() => bars.some((b) => b.volume != null && b.volume > 0), [bars]);

  useEffect(() => {
    if (storageKey) localStorage.setItem(`atlas:draw:${storageKey}`, JSON.stringify(drawings));
  }, [drawings, storageKey]);

  // Build chart
  useEffect(() => {
    const el = box.current;
    if (!el || bars.length < 2) return;
    const chart = createChart(el, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "#1C1C1E" }, textColor: C.text, fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, sans-serif", fontSize: 11, attributionLogo: true, panes: { separatorColor: C.border } },
      grid: { vertLines: { color: C.grid }, horzLines: { color: C.grid } },
      rightPriceScale: { borderColor: C.border, mode: compare.length ? PriceScaleMode.Percentage : log ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal },
      timeScale: { borderColor: C.border, rightOffset: 4 },
      crosshair: { mode: CrosshairMode.Normal },
      handleScale: { pinch: true, mouseWheel: true, axisPressedMouseMove: true },
      handleScroll: { horzTouchDrag: true, vertTouchDrag: false, mouseWheel: true, pressedMouseMove: true },
    });
    chartRef.current = chart;
    const effType = !hasOhlc && type === "candles" ? "line" : type;
    let main: ISeriesApi<SeriesType>;
    if (effType === "candles") {
      main = chart.addSeries(CandlestickSeries, { upColor: C.up, downColor: C.down, borderUpColor: C.up, borderDownColor: C.down, wickUpColor: C.up, wickDownColor: C.down });
      main.setData(bars.map((b) => ({ time: b.time as Time, open: b.open, high: b.high, low: b.low, close: b.close })));
    } else if (effType === "area") {
      main = chart.addSeries(AreaSeries, { lineColor: C.accent, topColor: "rgba(255,159,10,0.25)", bottomColor: "rgba(255,159,10,0.0)", lineWidth: 2 });
      main.setData(bars.map((b) => ({ time: b.time as Time, value: b.close })));
    } else {
      main = chart.addSeries(LineSeries, { color: C.accent, lineWidth: 2 });
      main.setData(bars.map((b) => ({ time: b.time as Time, value: b.close })));
    }
    mainRef.current = main;
    const closes = bars.map((b) => b.close);

    if (hasVolume) {
      const vol = chart.addSeries(HistogramSeries, { priceScaleId: "vol", priceFormat: { type: "volume" }, lastValueVisible: false, priceLineVisible: false });
      chart.priceScale("vol").applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
      vol.setData(bars.map((b, i) => ({ time: b.time as Time, value: b.volume ?? 0, color: i && b.close < bars[i - 1].close ? "rgba(255,69,58,0.35)" : "rgba(48,209,88,0.35)" })));
    }

    const line = (vals: Num[], color: string, pane = 0, opts: Record<string, unknown> = {}) => {
      const s = chart.addSeries(LineSeries, { color, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, ...opts }, pane);
      s.setData(toLine(bars, vals));
      return s;
    };

    if (!compare.length) {
      for (const o of overlays) {
        if (o === "sma20") line(sma(closes, 20), OVERLAY_COLORS.sma20);
        if (o === "sma50") line(sma(closes, 50), OVERLAY_COLORS.sma50);
        if (o === "sma200") line(sma(closes, 200), OVERLAY_COLORS.sma200);
        if (o === "ema20") line(ema(closes, 20), OVERLAY_COLORS.ema20);
        if (o === "ema50") line(ema(closes, 50), OVERLAY_COLORS.ema50);
        if (o === "bb") {
          const b = bollinger(closes);
          line(b.upper, "rgba(124,183,255,0.7)");
          line(b.middle, "rgba(124,183,255,0.4)", 0, { lineStyle: LineStyle.Dashed });
          line(b.lower, "rgba(124,183,255,0.7)");
        }
        if (o === "vwap" && hasVolume) line(vwap(bars), OVERLAY_COLORS.vwap, 0, { lineStyle: LineStyle.Dotted });
        if (o === "ichimoku") {
          const ic = ichimoku(bars);
          line(ic.tenkan, "#7CB7FF");
          line(ic.kijun, "#FF453A");
          // Senkou spans are projected `displacement` periods forward
          const shift = (vals: Num[], color: string) => {
            const s = chart.addSeries(LineSeries, { color, lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
            const step = tf === "D" ? 1 : tf === "W" ? 7 : 30;
            s.setData(
              vals
                .map((v, i) => {
                  const j = i + ic.displacement;
                  const t = j < bars.length ? bars[j].time : addDays(bars[bars.length - 1].time, (j - bars.length + 1) * step * (tf === "D" ? 1.4 : 1));
                  return v == null ? null : { time: t as Time, value: v };
                })
                .filter((x): x is { time: Time; value: number } => x != null)
                .filter((x, i, arr) => i === 0 || (x.time as string) > (arr[i - 1].time as string)),
            );
          };
          shift(ic.senkouA, "rgba(48,209,88,0.6)");
          shift(ic.senkouB, "rgba(255,69,58,0.6)");
          line(ic.chikou, "rgba(229,231,235,0.4)");
        }
        if (o === "fib") {
          const window = bars.slice(-Math.min(bars.length, 252));
          const hi = Math.max(...window.map((b) => b.high));
          const lo = Math.min(...window.map((b) => b.low));
          const up = window.findIndex((b) => b.low === lo) < window.findIndex((b) => b.high === hi);
          for (const lv of fibonacciLevels(hi, lo, up)) main.createPriceLine({ price: lv.price, color: "rgba(255,159,10,0.45)", lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: true, title: `Fib ${(lv.ratio * 100).toFixed(1)}%` });
        }
      }
    }

    compare.forEach((c) => {
      const s = chart.addSeries(LineSeries, { color: c.color, lineWidth: 2, priceLineVisible: false, title: c.symbol });
      const rb = resample(c.bars, tf);
      s.setData(rb.map((b) => ({ time: b.time as Time, value: b.close })));
    });

    let pane = 1;
    for (const o of oscs) {
      if (o === "rsi") {
        const s = line(rsi(closes), "#C084FC", pane, { lastValueVisible: true });
        s.createPriceLine({ price: 70, color: "rgba(255,69,58,0.5)", lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: false, title: "" });
        s.createPriceLine({ price: 30, color: "rgba(48,209,88,0.5)", lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: false, title: "" });
      } else if (o === "macd") {
        const m = macd(closes);
        const h = chart.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false }, pane);
        h.setData(m.histogram.map((v, i) => (v == null ? { time: bars[i].time as Time } : { time: bars[i].time as Time, value: v, color: v >= 0 ? "rgba(48,209,88,0.55)" : "rgba(255,69,58,0.55)" })));
        line(m.macd, "#7CB7FF", pane);
        line(m.signal, C.accent, pane);
      } else if (o === "atr") line(atr(bars), "#FBBF24", pane, { lastValueVisible: true });
      else if (o === "adx") {
        const a = adx(bars);
        line(a.adx, "#F5F5F7", pane, { lastValueVisible: true });
        line(a.plusDI, C.up, pane);
        line(a.minusDI, C.down, pane);
      } else if (o === "stoch") {
        const s = stochastic(bars);
        line(s.k, "#7CB7FF", pane, { lastValueVisible: true });
        line(s.d, C.accent, pane);
      } else if (o === "obv") {
        if (!hasVolume) continue;
        line(obv(bars), "#2DD4BF", pane, { lastValueVisible: true });
      } else if (o === "roc") line(roc(closes), "#FBBF24", pane, { lastValueVisible: true });
      else if (o === "mom") line(momentum(closes), "#2DD4BF", pane, { lastValueVisible: true });
      pane++;
    }
    const panes = chart.panes();
    for (let i = 1; i < panes.length; i++) panes[i].setHeight(90);

    // drawings
    const markers: { time: Time; position: "aboveBar"; color: string; shape: "arrowDown"; text: string }[] = [];
    for (const d of drawings) {
      if (d.kind === "hline") main.createPriceLine({ price: d.a.p, color: C.accent, lineWidth: 1, lineStyle: LineStyle.Solid, axisLabelVisible: true, title: d.text ?? "" });
      if (d.kind === "trend" && d.b) {
        const s = chart.addSeries(LineSeries, { color: "#F5F5F7", lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
        const pts = [d.a, d.b].sort((x, y) => x.t.localeCompare(y.t));
        if (pts[0].t !== pts[1].t) s.setData(pts.map((p) => ({ time: p.t as Time, value: p.p })));
      }
      if (d.kind === "note") markers.push({ time: d.a.t as Time, position: "aboveBar", color: C.accent, shape: "arrowDown", text: d.text ?? "note" });
    }
    if (markers.length) createSeriesMarkers(main, markers.sort((a, b) => (a.time as string).localeCompare(b.time as string)));

    chart.subscribeCrosshairMove((param) => {
      if (!param.time) {
        setLegend("");
        return;
      }
      const t = param.time as string;
      const i = bars.findIndex((b) => b.time === t);
      if (i < 0) return;
      const b = bars[i];
      const chg = i ? b.close / bars[i - 1].close - 1 : null;
      setLegend(`${t}  O ${fmtPrice(b.open)}  H ${fmtPrice(b.high)}  L ${fmtPrice(b.low)}  C ${fmtPrice(b.close)}  ${chg != null ? fmtPct(chg) : ""}`);
    });

    // initial range
    const last = bars[bars.length - 1].time;
    const from = (() => {
      const d = new Date(`${last}T00:00:00Z`);
      if (range === "MAX") return bars[0].time;
      if (range === "YTD") return `${last.slice(0, 4)}-01-01`;
      const m = { "1M": 1, "3M": 3, "6M": 6, "1A": 12, "5A": 60 }[range];
      d.setUTCMonth(d.getUTCMonth() - m);
      return d.toISOString().slice(0, 10);
    })();
    try {
      chart.timeScale().setVisibleRange({ from: (from < bars[0].time ? bars[0].time : from) as Time, to: last as Time });
    } catch {
      chart.timeScale().fitContent();
    }
    return () => {
      chart.remove();
      chartRef.current = null;
      mainRef.current = null;
    };
  }, [bars, type, log, overlays, oscs, compare, drawings, range, hasOhlc, hasVolume, tf]);

  // Drawing tools (click handling)
  useEffect(() => {
    const chart = chartRef.current;
    const main = mainRef.current;
    if (!chart || !main || tool === "none") return;
    const h = (param: { time?: Time; point?: { x: number; y: number } }) => {
      if (!param.time || !param.point) return;
      const p = main.coordinateToPrice(param.point.y);
      if (p == null) return;
      const pt = { t: param.time as string, p: p as number };
      if (tool === "hline") {
        setDrawings((d) => [...d, { kind: "hline", a: pt, text: fmtPrice(pt.p) }]);
        setTool("none");
      } else if (tool === "note") {
        const text = window.prompt("Annotation :")?.slice(0, 60);
        if (text) setDrawings((d) => [...d, { kind: "note", a: pt, text }]);
        setTool("none");
      } else if (tool === "trend" || tool === "measure") {
        if (!pending) setPending(pt);
        else {
          if (tool === "trend") setDrawings((d) => [...d, { kind: "trend", a: pending, b: pt }]);
          else {
            const days = Math.round((Date.parse(pt.t) - Date.parse(pending.t)) / 86400000);
            setMeasure(`${pending.t} → ${pt.t} · ${days} j · ${fmtPrice(pending.p)} → ${fmtPrice(pt.p)} · ${fmtPct(pt.p / pending.p - 1)}`);
          }
          setPending(null);
          setTool("none");
        }
      }
    };
    chart.subscribeClick(h);
    return () => chart.unsubscribeClick(h);
  }, [tool, pending]);

  const toggle = <T,>(arr: T[], v: T, set: (x: T[]) => void) => set(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  if (rawBars.length < 2) return <div className="empty">Historique insuffisant pour tracer un graphique.</div>;
  return (
    <div className="col">
      <div className="row between">
        <div className="row">
          <Seg label="Type" value={type} onChange={setType} options={[{ v: "candles", l: "Bougies" }, { v: "line", l: "Ligne" }, { v: "area", l: "Aire" }]} />
          <Seg label="Unité" value={tf} onChange={setTf} options={[{ v: "D", l: "J" }, { v: "W", l: "S" }, { v: "M", l: "M" }]} />
        </div>
        <Seg label="Période" value={range} onChange={setRange} options={(["1M", "3M", "6M", "YTD", "1A", "5A", "MAX"] as const).map((v) => ({ v, l: v }))} />
      </div>
      {!hasOhlc && <div className="banner small">Source sans OHLC (un prix par jour) : affichage en ligne, ATR/ADX/stochastique approximatifs.</div>}
      <div className="row" style={{ gap: 6 }}>
        {(["sma20", "sma50", "sma200", "ema20", "ema50", "bb", "vwap", "ichimoku", "fib"] as Overlay[]).map((o) => (
          <button key={o} className={`chip ${overlays.includes(o) ? "on" : ""}`} onClick={() => toggle(overlays, o, setOverlays)} disabled={!!compare.length || (o === "vwap" && !hasVolume)}>
            {{ sma20: "SMA 20", sma50: "SMA 50", sma200: "SMA 200", ema20: "EMA 20", ema50: "EMA 50", bb: "Bollinger", vwap: "VWAP", ichimoku: "Ichimoku", fib: "Fibonacci" }[o]}
          </button>
        ))}
      </div>
      <div className="row" style={{ gap: 6 }}>
        {(["rsi", "macd", "stoch", "adx", "atr", "obv", "roc", "mom"] as Oscillator[]).map((o) => (
          <button key={o} className={`chip ${oscs.includes(o) ? "on" : ""}`} onClick={() => toggle(oscs, o, setOscs)} disabled={o === "obv" && !hasVolume}>
            {{ rsi: "RSI 14", macd: "MACD", stoch: "Stoch.", adx: "ADX/DMI", atr: "ATR", obv: "OBV", roc: "ROC", mom: "Momentum" }[o]}
          </button>
        ))}
        <label className="check small" style={{ marginLeft: "auto" }}>
          <input type="checkbox" checked={log} onChange={(e) => setLog(e.target.checked)} disabled={!!compare.length} /> Échelle log
        </label>
      </div>
      <div className="legend">{legend || `${symbol} · ${bars.length} barres · ${bars[0].time} → ${bars[bars.length - 1].time}`}</div>
      <div className="chart-box" ref={box} style={{ height: 420 + Math.max(0, oscs.length - 1) * 70 }} />
      <div className="row small" style={{ gap: 6 }}>
        <span className="faint">Outils :</span>
        {(
          [
            ["trend", "Tendance"],
            ["hline", "Niveau"],
            ["note", "Annotation"],
            ["measure", "Mesure"],
          ] as [Tool, string][]
        ).map(([t, l]) => (
          <button key={t} className={`chip ${tool === t ? "on" : ""}`} onClick={() => (setTool(tool === t ? "none" : t), setPending(null))}>
            {l}
          </button>
        ))}
        {drawings.length > 0 && (
          <button className="chip" onClick={() => setDrawings([])}>
            Effacer ({drawings.length})
          </button>
        )}
        {tool !== "none" && <span className="accent">{pending ? "Touchez le second point" : "Touchez le graphique"}</span>}
        {measure && <span className="mono">{measure}</span>}
      </div>
    </div>
  );
}
