"""US fundamentals from SEC EDGAR XBRL "companyfacts" (U.S. government data — public domain).

SEC fair-access policy: max 10 requests/second and a User-Agent that identifies the requester
(set the repository variable SEC_USER_AGENT, e.g. "ATLAS-Terminal yourname@example.com").
Output (clear JSON): p/fundamentals/<TICKER>.json
"""
from __future__ import annotations

import datetime as dt
import time

from common import UNIVERSE, USER_AGENT, Output, file_id, http_get, now_iso

PROVIDER = "SEC EDGAR — XBRL companyfacts"
LICENSE = "Domaine public (U.S. Government work)"

# Ordered candidate us-gaap tags for each standard line.
FLOW_TAGS = {
    "revenue": ["Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax", "RevenueFromContractWithCustomerIncludingAssessedTax", "SalesRevenueNet", "RevenuesNetOfInterestExpense"],
    "costOfRevenue": ["CostOfRevenue", "CostOfGoodsAndServicesSold", "CostOfGoodsSold"],
    "grossProfit": ["GrossProfit"],
    "operatingIncome": ["OperatingIncomeLoss"],
    "da": ["DepreciationDepletionAndAmortization", "DepreciationAndAmortization", "DepreciationAmortizationAndAccretionNet"],
    "interestExpense": ["InterestExpense", "InterestExpenseNonoperating", "InterestExpenseDebt"],
    "pretaxIncome": ["IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest", "IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments"],
    "incomeTax": ["IncomeTaxExpenseBenefit"],
    "netIncome": ["NetIncomeLoss", "ProfitLoss"],
    "cfo": ["NetCashProvidedByUsedInOperatingActivities"],
    "cfi": ["NetCashProvidedByUsedInInvestingActivities"],
    "cff": ["NetCashProvidedByUsedInFinancingActivities"],
    "capex": ["PaymentsToAcquirePropertyPlantAndEquipment", "PaymentsToAcquireProductiveAssets"],
    "dividendsPaid": ["PaymentsOfDividends", "PaymentsOfDividendsCommonStock"],
    "buybacks": ["PaymentsForRepurchaseOfCommonStock"],
}
PER_SHARE_TAGS = {"epsDiluted": ["EarningsPerShareDiluted"]}
SHARE_FLOW_TAGS = {"sharesDiluted": ["WeightedAverageNumberOfDilutedSharesOutstanding"]}
INSTANT_TAGS = {
    "totalAssets": ["Assets"],
    "totalLiabilities": ["Liabilities"],
    "equity": ["StockholdersEquity", "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest"],
    "cash": ["CashAndCashEquivalentsAtCarryingValue", "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents"],
    "inventory": ["InventoryNet"],
    "receivables": ["AccountsReceivableNetCurrent"],
    "payables": ["AccountsPayableCurrent"],
    "currentAssets": ["AssetsCurrent"],
    "currentLiabilities": ["LiabilitiesCurrent"],
}
DEBT_PARTS = ["LongTermDebtNoncurrent", "LongTermDebtCurrent", "ShortTermBorrowings", "CommercialPaper"]
DEBT_TOTAL = ["LongTermDebt", "DebtLongtermAndShorttermCombinedAmount"]


def _days(a: str, b: str) -> int:
    return (dt.date.fromisoformat(b) - dt.date.fromisoformat(a)).days


def _best_by_end(node: list[dict], duration: bool) -> dict[str, float]:
    best: dict[str, tuple[str, float]] = {}
    for f in node:
        if f.get("form") not in ("10-K", "10-K/A", "10-KT"):
            continue
        if duration:
            if "start" not in f or not 350 <= _days(f["start"], f["end"]) <= 380:
                continue
        elif "start" in f:
            continue
        prev = best.get(f["end"])
        if prev is None or f.get("filed", "") > prev[0]:
            best[f["end"]] = (f.get("filed", ""), float(f["val"]))
    return {k: v for k, (_, v) in best.items()}


def _merge(facts: dict, tags: list[str], unit: str, duration: bool) -> dict[str, float]:
    """Companies switch XBRL tags over time (e.g. SalesRevenueNet -> RevenueFromContract...).
    Merge all candidate tags per period end; earlier tags in the list take priority for the same period."""
    out: dict[str, float] = {}
    for tag in tags:
        node = facts.get(tag, {}).get("units", {}).get(unit)
        if node:
            for end, v in _best_by_end(node, duration).items():
                out.setdefault(end, v)
    return out


def annual_flow(facts: dict, tags: list[str], unit: str) -> dict[str, float]:
    """end-date -> value for ~1-year durations reported in 10-K filings (latest filing wins)."""
    return _merge(facts, tags, unit, True)


def instant(facts: dict, tags: list[str], unit: str = "USD") -> dict[str, float]:
    return _merge(facts, tags, unit, False)


def standardize(companyfacts: dict, symbol: str, max_years: int = 12) -> dict:
    gaap = companyfacts.get("facts", {}).get("us-gaap", {})
    lines: dict[str, dict[str, float]] = {}
    for k, tags in FLOW_TAGS.items():
        lines[k] = annual_flow(gaap, tags, "USD")
    for k, tags in PER_SHARE_TAGS.items():
        lines[k] = annual_flow(gaap, tags, "USD/shares")
    for k, tags in SHARE_FLOW_TAGS.items():
        lines[k] = annual_flow(gaap, tags, "shares")
    for k, tags in INSTANT_TAGS.items():
        lines[k] = instant(gaap, tags)
    total = instant(gaap, DEBT_TOTAL)
    parts = [instant(gaap, [t]) for t in DEBT_PARTS]
    # Fiscal year ends = end dates of annual revenue or net income
    ends = sorted(set(lines["revenue"]) | set(lines["netIncome"]))[-max_years:]
    years = []
    for end in ends:
        y: dict = {"fy": int(end[:4]) if end[5:7] > "03" else int(end[:4]) - 1, "periodEnd": end, "currency": "USD"}
        for k, series in lines.items():
            y[k] = series.get(end)
        if end in total:
            y["totalDebt"] = total[end] + (parts[2].get(end) or 0) + (parts[3].get(end) or 0)
        elif any(end in p for p in parts):
            y["totalDebt"] = sum(p.get(end) or 0 for p in parts)
        else:
            y["totalDebt"] = None
        years.append(y)
    # de-duplicate fiscal years (keep latest end date)
    by_fy: dict[int, dict] = {}
    for y in years:
        by_fy[y["fy"]] = y
    return {
        "symbol": symbol,
        "name": companyfacts.get("entityName"),
        "cik": companyfacts.get("cik"),
        "source": PROVIDER,
        "sourceUrl": f"https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK={companyfacts.get('cik')}&type=10-K",
        "retrievedAt": now_iso(),
        "years": [by_fy[k] for k in sorted(by_fy)],
        "notes": "Valeurs publiées (10-K). Lignes absentes = non reportées sous les balises us-gaap standard. Dette totale = LongTermDebt (+ dettes court terme) selon disponibilité.",
    }


def run(out: Output) -> None:
    if not USER_AGENT or "@" not in USER_AGENT:
        out.record("sec", path="p/fundamentals/", restricted=False, provider=PROVIDER, license=LICENSE, ok=False, message="SEC_USER_AGENT variable missing (SEC requires a contact in the User-Agent)")
        print("[sec] skipped: SEC_USER_AGENT not configured")
        return
    tickers = http_get("https://www.sec.gov/files/company_tickers.json").json()
    cik_by_ticker = {v["ticker"].upper(): int(v["cik_str"]) for v in tickers.values()}
    ok = 0
    failures = []
    index = []
    for inst in UNIVERSE:
        if not inst.get("sec_edgar"):
            continue
        t = inst["s"].replace("-", ".").upper()
        cik = cik_by_ticker.get(t) or cik_by_ticker.get(inst["s"].upper())
        if not cik:
            failures.append(f"{inst['s']}: CIK not found")
            continue
        try:
            cf = http_get(f"https://data.sec.gov/api/xbrl/companyfacts/CIK{cik:010d}.json").json()
            data = standardize(cf, inst["s"])
            if not data["years"]:
                raise ValueError("no annual data")
            out.write_public(f"p/fundamentals/{file_id(inst['s'])}.json", data)
            index.append({"s": inst["s"], "cik": cik, "years": len(data["years"]), "lastFy": data["years"][-1]["fy"]})
            ok += 1
        except Exception as e:  # noqa: BLE001
            failures.append(f"{inst['s']}: {e}")
        time.sleep(0.15)  # ≤ 10 req/s
    out.write_public("p/fundamentals/index.json", {"generatedAt": now_iso(), "items": index})
    out.record("sec", path="p/fundamentals/", restricted=False, provider=PROVIDER, license=LICENSE, ok=ok > 0, count=ok, message="; ".join(failures)[:300])
    print(f"[sec] {ok} ok, {len(failures)} failures {failures[:10]}")


if __name__ == "__main__":
    import sys

    o = Output(sys.argv[1] if len(sys.argv) > 1 else "public/data")
    run(o)
    o.save_manifest()
