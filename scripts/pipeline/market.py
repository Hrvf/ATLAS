"""Market data via yfinance (UNOFFICIAL Yahoo Finance API — experimental, restricted licence).

Output (encrypted, only if ATLAS_DATA_KEY is set):
  r/summary.bin        quotes, sparklines, performance, key stats for the whole universe
  r/hist/<ID>.bin      ~10 years of daily split/dividend-adjusted OHLCV
  r/fund/<ID>.bin      annual statements for non-SEC filers (Yahoo, unofficial)
"""
from __future__ import annotations

import datetime as dt
import math
import time

from common import UNIVERSE, Output, clean_number, file_id, now_iso, validate_bars

PROVIDER = "Yahoo Finance via yfinance (non officiel)"
LICENSE = "Yahoo Terms of Service — usage personnel, redistribution interdite (publié chiffré)"

INFO_KEYS = [
    "marketCap", "enterpriseValue", "trailingPE", "forwardPE", "priceToBook", "enterpriseToEbitda", "enterpriseToRevenue",
    "returnOnEquity", "returnOnAssets", "grossMargins", "operatingMargins", "profitMargins", "revenueGrowth", "earningsGrowth",
    "debtToEquity", "currentRatio", "quickRatio", "beta", "trailingAnnualDividendRate", "payoutRatio", "sharesOutstanding",
    "sector", "industry", "country", "fullTimeEmployees", "website", "longName", "currency", "exchange", "quoteType",
    "targetMeanPrice", "recommendationKey", "numberOfAnalystOpinions", "totalRevenue", "ebitda", "totalDebt", "totalCash", "freeCashflow",
]


def perf(closes: list[float], dates: list[str], days: int | None = None, since: str | None = None):
    if not closes:
        return None
    last = closes[-1]
    if since:
        base = next((c for d, c in zip(reversed(dates), reversed(closes)) if d < since), None)
    else:
        base = closes[-1 - days] if days is not None and len(closes) > days else None
    return (last / base - 1) if base else None


def bars_from_df(df) -> list[dict]:
    bars = []
    for idx, row in df.iterrows():
        c = clean_number(row.get("Close"))
        if c is None:
            continue
        bars.append({
            "time": idx.strftime("%Y-%m-%d"),
            "open": clean_number(row.get("Open")) or c,
            "high": clean_number(row.get("High")) or c,
            "low": clean_number(row.get("Low")) or c,
            "close": c,
            "volume": clean_number(row.get("Volume")),
        })
    return bars


def summary_entry(inst: dict, bars: list[dict]) -> dict:
    closes = [b["close"] for b in bars]
    dates = [b["time"] for b in bars]
    year = dates[-1][:4]
    last252 = closes[-252:]
    rets = [last252[i] / last252[i - 1] - 1 for i in range(1, len(last252)) if last252[i - 1]]
    vol = None
    if len(rets) > 20:
        m = sum(rets) / len(rets)
        vol = math.sqrt(sum((r - m) ** 2 for r in rets) / (len(rets) - 1)) * math.sqrt(252)
    vols = [b["volume"] for b in bars[-63:] if b.get("volume")]
    return {
        "s": inst["s"],
        "last": closes[-1],
        "prev": closes[-2] if len(closes) > 1 else None,
        "date": dates[-1],
        "spark": [round(c, 6) for c in closes[-30:]],
        "perf": {
            "1w": perf(closes, dates, 5), "1m": perf(closes, dates, 21), "3m": perf(closes, dates, 63), "6m": perf(closes, dates, 126),
            "ytd": perf(closes, dates, since=f"{year}-01-01"), "1y": perf(closes, dates, 252), "3y": perf(closes, dates, 756), "5y": perf(closes, dates, 1260),
        },
        "hi52": max(last252), "lo52": min(last252), "vol1y": vol,
        "avgVol": (sum(vols) / len(vols)) if vols else None,
        "mom12_1": (closes[-22] / closes[-253] - 1) if len(closes) > 253 and closes[-253] else None,
    }


ROWS = {
    "revenue": ["Total Revenue", "Operating Revenue"], "costOfRevenue": ["Cost Of Revenue"], "grossProfit": ["Gross Profit"],
    "operatingIncome": ["Operating Income"], "ebit": ["EBIT"], "ebitda": ["EBITDA", "Normalized EBITDA"],
    "da": ["Reconciled Depreciation", "Depreciation And Amortization"], "interestExpense": ["Interest Expense"],
    "pretaxIncome": ["Pretax Income"], "incomeTax": ["Tax Provision"], "netIncome": ["Net Income", "Net Income Common Stockholders"],
    "epsDiluted": ["Diluted EPS"], "sharesDiluted": ["Diluted Average Shares"],
    "totalAssets": ["Total Assets"], "totalLiabilities": ["Total Liabilities Net Minority Interest"], "equity": ["Stockholders Equity"],
    "cash": ["Cash And Cash Equivalents"], "inventory": ["Inventory"], "receivables": ["Accounts Receivable", "Receivables"],
    "payables": ["Accounts Payable"], "currentAssets": ["Current Assets"], "currentLiabilities": ["Current Liabilities"], "totalDebt": ["Total Debt"],
    "cfo": ["Operating Cash Flow"], "cfi": ["Investing Cash Flow"], "cff": ["Financing Cash Flow"],
    "capex": ["Capital Expenditure"], "dividendsPaid": ["Cash Dividends Paid", "Common Stock Dividend Paid"], "buybacks": ["Repurchase Of Capital Stock"],
}
OUTFLOWS = {"capex", "dividendsPaid", "buybacks"}


def yahoo_fundamentals(t, inst: dict) -> dict | None:
    frames = [t.income_stmt, t.balance_sheet, t.cashflow]
    if all(f is None or f.empty for f in frames):
        return None
    cols = sorted({c for f in frames if f is not None for c in f.columns})
    years = []
    for col in cols:
        y = {"fy": col.year, "periodEnd": col.strftime("%Y-%m-%d"), "currency": (t.info or {}).get("financialCurrency") or inst["cur"]}
        for key, names in ROWS.items():
            val = None
            for f in frames:
                if f is None or col not in f.columns:
                    continue
                for n in names:
                    if n in f.index:
                        val = clean_number(f.at[n, col])
                        if val is not None:
                            break
                if val is not None:
                    break
            if val is not None and key in OUTFLOWS:
                val = abs(val)
            y[key] = val
        years.append(y)
    return {"symbol": inst["s"], "name": inst["n"], "source": "Yahoo Finance via yfinance (non officiel, retraitement Yahoo)", "sourceUrl": f"https://finance.yahoo.com/quote/{inst['s']}/financials", "retrievedAt": now_iso(), "years": years}


def run(out: Output, with_fundamentals: bool) -> None:
    if not out.can_encrypt:
        out.record("market", path="r/summary.bin", restricted=True, provider=PROVIDER, license=LICENSE, ok=False, message="ATLAS_DATA_KEY absent: market data not published")
        print("[market] skipped: ATLAS_DATA_KEY not set")
        return
    import yfinance as yf

    symbols = [i["s"] for i in UNIVERSE]
    print(f"[market] downloading {len(symbols)} symbols")
    df = yf.download(symbols, period="10y", interval="1d", auto_adjust=True, group_by="ticker", threads=True, progress=False)
    entries: dict = {}
    failures: list[str] = []
    for inst in UNIVERSE:
        s = inst["s"]
        try:
            sub = df[s].dropna(how="all") if s in df.columns.get_level_values(0) else None
            bars = bars_from_df(sub) if sub is not None else []
            bars, warnings = validate_bars(bars, inst["c"])
            if len(bars) < 2:
                raise ValueError("no bars")
            out.write_restricted(f"r/hist/{file_id(s)}.bin", {
                "symbol": s, "bars": bars, "adjusted": True,
                "meta": {"provider": PROVIDER, "symbol": s, "exchange": inst["x"], "currency": inst["cur"], "retrievedAt": now_iso(), "publishedAt": bars[-1]["time"], "frequency": "daily", "status": "eod", "experimental": True, "license": LICENSE},
                "warnings": warnings[:20],
            })
            entries[s] = summary_entry(inst, bars)
        except Exception as e:  # noqa: BLE001
            failures.append(f"{s}: {e}")

    # Key statistics & events (slower: one request per instrument)
    for inst in UNIVERSE:
        s = inst["s"]
        if s not in entries or inst["c"] not in ("equity", "etf"):
            continue
        try:
            t = yf.Ticker(s)
            info = t.info or {}
            sel = {k: info.get(k) for k in INFO_KEYS if info.get(k) is not None}
            if isinstance(sel.get("debtToEquity"), (int, float)):
                sel["debtToEquity"] = sel["debtToEquity"] / 100.0  # Yahoo reports D/E in percent
            rate = clean_number(info.get("trailingAnnualDividendRate"))
            last = entries[s]["last"]
            sel["dividendYieldCalc"] = (rate / last) if rate and last else None
            summary = info.get("longBusinessSummary")
            if summary:
                sel["summary"] = summary[:700]
            entries[s]["info"] = sel
            try:
                cal = t.calendar or {}
                ed = cal.get("Earnings Date")
                if ed:
                    entries[s]["earningsDate"] = str(ed[0])[:10]
                exd = cal.get("Ex-Dividend Date")
                if exd:
                    entries[s]["exDividendDate"] = str(exd)[:10]
            except Exception:  # noqa: BLE001
                pass
            if with_fundamentals and not inst.get("sec_edgar"):
                f = yahoo_fundamentals(t, inst)
                if f:
                    out.write_restricted(f"r/fund/{file_id(s)}.bin", f)
            time.sleep(0.4)
        except Exception as e:  # noqa: BLE001
            failures.append(f"{s} info: {e}")

    ok = len(entries) > len(UNIVERSE) * 0.5
    if ok:
        out.write_restricted("r/summary.bin", {"generatedAt": now_iso(), "provider": PROVIDER, "experimental": True, "entries": entries})
    out.record("market", path="r/summary.bin", restricted=True, provider=PROVIDER, license=LICENSE, ok=ok, count=len(entries),
               message=("; ".join(failures))[:300] if failures else "")
    print(f"[market] {len(entries)} ok, {len(failures)} failures")
    if failures:
        print("\n".join(failures[:50]))


if __name__ == "__main__":
    import sys

    o = Output(sys.argv[1] if len(sys.argv) > 1 else "public/data")
    run(o, with_fundamentals=dt.date.today().weekday() == 0 or "--fundamentals" in sys.argv)
    o.save_manifest()
