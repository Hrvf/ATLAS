"""Macro-economic series from official sources (clear JSON: p/macro.json).

- FRED graph CSV (no key): only series from U.S. government sources (public domain)
  and OECD series (OECD terms: CC BY 4.0) — third-party copyrighted series are excluded.
- ECB Data Portal API (no key): reuse permitted with source attribution.
- World Bank WDI API (no key): CC BY 4.0.
Each series is fetched independently; on failure the previous version is kept (status "stale").
"""
from __future__ import annotations

import csv
import io
import json
import os

from common import Output, clean_number, http_get, now_iso

FRED = [
    # id, label, country, unit, freq, transform
    ("A191RL1Q225SBEA", "PIB réel — croissance annualisée (t/t)", "US", "%", "quarterly", None),
    ("CPIAUCSL", "Inflation (CPI, g.a.)", "US", "%", "monthly", "yoy"),
    ("CPILFESL", "Inflation sous-jacente (Core CPI, g.a.)", "US", "%", "monthly", "yoy"),
    ("PCEPILFE", "Core PCE (g.a.)", "US", "%", "monthly", "yoy"),
    ("UNRATE", "Taux de chômage", "US", "%", "monthly", None),
    ("DFEDTARU", "Fed funds — borne haute", "US", "%", "daily", None),
    ("DGS3MO", "Treasury 3 mois", "US", "%", "daily", None),
    ("DGS2", "Treasury 2 ans", "US", "%", "daily", None),
    ("DGS10", "Treasury 10 ans", "US", "%", "daily", None),
    ("T10Y2Y", "Pente 10 ans − 2 ans", "US", "pts", "daily", None),
    ("M2SL", "Masse monétaire M2 (g.a.)", "US", "%", "monthly", "yoy"),
    ("INDPRO", "Production industrielle (g.a.)", "US", "%", "monthly", "yoy"),
    ("GFDEGDQ188S", "Dette fédérale / PIB", "US", "% PIB", "quarterly", None),
    ("FYFSGDA188S", "Solde budgétaire fédéral / PIB", "US", "% PIB", "annual", None),
    ("BOPGSTB", "Balance commerciale biens & services", "US", "M USD", "monthly", None),
    ("IRLTLT01FRM156N", "Taux 10 ans — France (OCDE)", "FR", "%", "monthly", None),
    ("IRLTLT01DEM156N", "Taux 10 ans — Allemagne (OCDE)", "DE", "%", "monthly", None),
    ("IRLTLT01ITM156N", "Taux 10 ans — Italie (OCDE)", "IT", "%", "monthly", None),
    ("IRLTLT01GBM156N", "Taux 10 ans — Royaume-Uni (OCDE)", "GB", "%", "monthly", None),
    ("IRLTLT01JPM156N", "Taux 10 ans — Japon (OCDE)", "JP", "%", "monthly", None),
    ("IRLTLT01CAM156N", "Taux 10 ans — Canada (OCDE)", "CA", "%", "monthly", None),
    ("IRLTLT01CHM156N", "Taux 10 ans — Suisse (OCDE)", "CH", "%", "monthly", None),
    ("IRSTCI01GBM156N", "Taux au jour le jour — Royaume-Uni (OCDE)", "GB", "%", "monthly", None),
    ("IRSTCI01JPM156N", "Taux au jour le jour — Japon (OCDE)", "JP", "%", "monthly", None),
    ("IRSTCI01CAM156N", "Taux au jour le jour — Canada (OCDE)", "CA", "%", "monthly", None),
    ("IRSTCI01CHM156N", "Taux au jour le jour — Suisse (OCDE)", "CH", "%", "monthly", None),
]
US_CURVE = [("DGS1MO", "1M"), ("DGS3MO", "3M"), ("DGS6MO", "6M"), ("DGS1", "1A"), ("DGS2", "2A"), ("DGS3", "3A"), ("DGS5", "5A"), ("DGS7", "7A"), ("DGS10", "10A"), ("DGS20", "20A"), ("DGS30", "30A")]

ECB = [
    ("ICP/M.U2.N.000000.4.ANR", "Inflation HICP (g.a.)", "EA", "%", "monthly"),
    ("ICP/M.U2.N.XEF000.4.ANR", "Inflation sous-jacente HICP hors énergie & alimentation", "EA", "%", "monthly"),
    ("ICP/M.FR.N.000000.4.ANR", "Inflation HICP (g.a.)", "FR", "%", "monthly"),
    ("ICP/M.DE.N.000000.4.ANR", "Inflation HICP (g.a.)", "DE", "%", "monthly"),
    ("FM/D.U2.EUR.4F.KR.DFR.LEV", "BCE — taux de la facilité de dépôt", "EA", "%", "daily"),
    ("FM/D.U2.EUR.4F.KR.MRR_FR.LEV", "BCE — taux de refinancement", "EA", "%", "daily"),
    ("LFSI/M.I9.S.UNEHRT.TOTAL0.15_74.T", "Taux de chômage", "EA", "%", "monthly"),
    ("BSI/M.U2.Y.V.M30.X.I.U2.2300.Z01.A", "Masse monétaire M3 (g.a.)", "EA", "%", "monthly"),
]
ECB_CURVE = [("1Y", "1A"), ("2Y", "2A"), ("5Y", "5A"), ("10Y", "10A"), ("20Y", "20A"), ("30Y", "30A")]

WB_COUNTRIES = ["FRA", "DEU", "USA", "GBR", "CHN", "JPN", "IND", "CAN", "CHE", "ITA", "ESP", "BRA", "EMU"]
WB = [
    ("NY.GDP.MKTP.CD", "PIB (USD courants)", "USD"),
    ("NY.GDP.MKTP.KD.ZG", "Croissance du PIB réel", "%"),
    ("FP.CPI.TOTL.ZG", "Inflation (IPC)", "%"),
    ("SL.UEM.TOTL.ZS", "Chômage (modèle OIT)", "%"),
    ("GC.DOD.TOTL.GD.ZS", "Dette de l'administration centrale", "% PIB"),
    ("NE.RSB.GNFS.ZS", "Balance biens & services", "% PIB"),
    ("BN.CAB.XOKA.GD.ZS", "Solde courant", "% PIB"),
]
ISO3_TO_2 = {"FRA": "FR", "DEU": "DE", "USA": "US", "GBR": "GB", "CHN": "CN", "JPN": "JP", "IND": "IN", "CAN": "CA", "CHE": "CH", "ITA": "IT", "ESP": "ES", "BRA": "BR", "EMU": "EA"}


def yoy(points: list[dict], per_year: int) -> list[dict]:
    out = []
    for i in range(per_year, len(points)):
        a, b = points[i - per_year]["v"], points[i]["v"]
        if a:
            out.append({"t": points[i]["t"], "v": round((b / a - 1) * 100, 3)})
    return out


def fred(series_id: str, start: str = "1990-01-01") -> list[dict]:
    """Official FRED API when a (free) key is configured; otherwise the public graph CSV
    (which FRED may refuse from cloud IP ranges such as GitHub runners)."""
    key = os.environ.get("FRED_API_KEY", "").strip()
    if key:
        j = http_get(
            f"https://api.stlouisfed.org/fred/series/observations?series_id={series_id}&observation_start={start}&file_type=json&api_key={key}"
        ).json()
        pts = [{"t": o["date"], "v": v} for o in j.get("observations", []) if (v := clean_number(o.get("value"))) is not None]
        if not pts:
            raise ValueError("empty")
        return pts
    text = http_get(f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={series_id}&cosd={start}").text
    rows = list(csv.reader(io.StringIO(text)))
    pts = []
    for r in rows[1:]:
        if len(r) < 2:
            continue
        v = clean_number(r[1])
        if v is not None:
            pts.append({"t": r[0], "v": v})
    if not pts:
        raise ValueError("empty")
    return pts


def ecb(key: str, start: str = "1999-01") -> list[dict]:
    flow, k = key.split("/", 1)
    text = http_get(f"https://data-api.ecb.europa.eu/service/data/{flow}/{k}?format=csvdata&startPeriod={start}").text
    reader = csv.DictReader(io.StringIO(text))
    pts = [{"t": r["TIME_PERIOD"], "v": float(r["OBS_VALUE"])} for r in reader if clean_number(r.get("OBS_VALUE")) is not None]
    if not pts:
        raise ValueError("empty")
    return sorted(pts, key=lambda p: p["t"])


def thin_daily(points: list[dict], keep_recent: int = 800) -> list[dict]:
    """Keep full daily data for recent history, weekly samples before (size control)."""
    if len(points) <= keep_recent:
        return points
    old = points[:-keep_recent][::5]
    return old + points[-keep_recent:]


def run(out: Output) -> None:
    prev_path = out.dir / "p" / "macro.json"
    prev = {s["id"]: s for s in json.loads(prev_path.read_text())["series"]} if prev_path.exists() else {}
    series: dict[str, dict] = {}
    errors: list[str] = []

    def keep_prev(sid: str, err: Exception):
        errors.append(f"{sid}: {err}")
        if sid in prev:
            series[sid] = {**prev[sid], "status": "stale"}

    for sid, label, country, unit, freq, tr in FRED:
        try:
            pts = fred(sid)
            if tr == "yoy":
                pts = yoy(pts, 12 if freq == "monthly" else 4)
            if freq == "daily":
                pts = thin_daily(pts)
            series[f"FRED:{sid}"] = {"id": f"FRED:{sid}", "label": label, "country": country, "unit": unit, "frequency": freq, "provider": "FRED (St. Louis Fed)",
                                     "source": "OCDE via FRED" if sid.startswith("IR") else "Agences fédérales américaines via FRED", "sourceUrl": f"https://fred.stlouisfed.org/series/{sid}",
                                     "license": "OCDE CC BY 4.0" if sid.startswith("IR") else "Domaine public (U.S. Government)", "points": pts, "retrievedAt": now_iso(), "status": "historical"}
        except Exception as e:  # noqa: BLE001
            keep_prev(f"FRED:{sid}", e)

    for key, label, country, unit, freq in ECB:
        sid = f"ECB:{key}"
        try:
            pts = ecb(key)
            if freq == "daily":
                pts = thin_daily(pts)
            series[sid] = {"id": sid, "label": label, "country": country, "unit": unit, "frequency": freq, "provider": "BCE — Data Portal", "source": "Banque centrale européenne / Eurostat",
                           "sourceUrl": f"https://data.ecb.europa.eu/data/datasets/{key.split('/')[0]}/{key.replace('/', '.')}", "license": "Réutilisation autorisée avec mention de la source (BCE)",
                           "points": pts, "retrievedAt": now_iso(), "status": "historical"}
        except Exception as e:  # noqa: BLE001
            keep_prev(sid, e)

    for ind, label, unit in WB:
        for c3 in WB_COUNTRIES:
            sid = f"WB:{ind}:{c3}"
            try:
                j = http_get(f"https://api.worldbank.org/v2/country/{c3}/indicator/{ind}?format=json&per_page=80").json()
                rows = [{"t": r["date"], "v": r["value"]} for r in (j[1] or []) if r.get("value") is not None]
                if not rows:
                    raise ValueError("empty")
                series[sid] = {"id": sid, "label": label, "country": ISO3_TO_2[c3], "unit": unit, "frequency": "annual", "provider": "Banque mondiale — WDI", "source": "World Bank World Development Indicators",
                               "sourceUrl": f"https://data.worldbank.org/indicator/{ind}?locations={c3}", "license": "CC BY 4.0", "points": sorted(rows, key=lambda p: p["t"]), "retrievedAt": now_iso(), "status": "historical"}
            except Exception as e:  # noqa: BLE001
                keep_prev(sid, e)

    # Yield curves (latest + 1 year ago) — built from the series above / fetched separately
    curves = []
    try:
        us = []
        for sid, tenor in US_CURVE:
            pts = fred(sid, start="2020-01-01")
            us.append({"tenor": tenor, "latest": pts[-1], "yearAgo": next((p for p in reversed(pts) if p["t"] <= f"{int(pts[-1]['t'][:4]) - 1}{pts[-1]['t'][4:]}"), None)})
        curves.append({"id": "US", "label": "Courbe des taux Treasury (US)", "source": "U.S. Treasury via FRED", "license": "Domaine public", "points": us})
    except Exception as e:  # noqa: BLE001
        errors.append(f"US curve: {e}")
    try:
        ea = []
        for code, tenor in ECB_CURVE:
            pts = ecb(f"YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_{code}", start="2020-01-01")
            ea.append({"tenor": tenor, "latest": pts[-1], "yearAgo": next((p for p in reversed(pts) if p["t"] <= f"{int(pts[-1]['t'][:4]) - 1}{pts[-1]['t'][4:]}"), None)})
        curves.append({"id": "EA", "label": "Courbe AAA zone euro (BCE)", "source": "BCE — Svensson, émetteurs souverains AAA", "license": "Réutilisation autorisée avec mention de la source (BCE)", "points": ea})
    except Exception as e:  # noqa: BLE001
        errors.append(f"EA curve: {e}")
    if not curves and prev_path.exists():
        curves = json.loads(prev_path.read_text()).get("curves", [])

    ok = len(series) > 0
    if ok:
        out.write_public("p/macro.json", {"generatedAt": now_iso(), "series": list(series.values()), "curves": curves})
    out.record("macro", path="p/macro.json", restricted=False, provider="FRED / BCE / Banque mondiale", license="Domaine public, CC BY 4.0, BCE (attribution)", ok=ok, count=len(series), message="; ".join(errors)[:300])
    print(f"[macro] {len(series)} series, {len(errors)} errors")
    for e in errors[:30]:
        print("  ", e)


if __name__ == "__main__":
    import sys

    o = Output(sys.argv[1] if len(sys.argv) > 1 else "public/data")
    run(o)
    o.save_manifest()
