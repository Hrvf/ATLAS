"""News headlines & calendar (clear JSON: p/news.json, p/calendar.json).

Only titles, dates, source names and LINKS to the original articles are stored —
never article bodies (copyright). Sources: official RSS feeds of institutions + GDELT DOC API.
Calendar: U.S. statistical release dates from the FRED API (requires the free FRED_API_KEY secret).
"""
from __future__ import annotations

import datetime as dt
import email.utils
import json
import os
import time
import urllib.parse

from defusedxml import ElementTree as ET

from common import Output, http_get, now_iso

RSS = [
    ("https://www.federalreserve.gov/feeds/press_all.xml", "Federal Reserve", "banques centrales", "US"),
    ("https://www.ecb.europa.eu/rss/press.html", "BCE", "banques centrales", "EA"),
    ("https://www.bis.org/doclist/all_pressrels.rss", "BRI (BIS)", "banques centrales", "INT"),
    ("https://www.sec.gov/news/pressreleases.rss", "SEC", "régulation", "US"),
    ("https://www.imf.org/en/News/RSS?language=eng", "FMI", "macroéconomie", "INT"),
]
GDELT_TOPICS = [
    ("marchés", '("stock market" OR "stocks" OR "equities") (Wall Street OR Nasdaq OR "S&P 500")'),
    ("marchés", '("CAC 40" OR "Bourse de Paris" OR "Euro Stoxx")'),
    ("résultats", '("quarterly results" OR "earnings beat" OR "earnings miss" OR "quarterly earnings")'),
    ("fusions-acquisitions", '("merger" OR "acquisition" OR "takeover bid") (billion)'),
    ("introductions en bourse", '("IPO" OR "initial public offering")'),
    ("macroéconomie", '("inflation" OR "GDP" OR "unemployment rate") (economy)'),
    ("matières premières", '("oil prices" OR "Brent crude" OR "gold price")'),
    ("crypto", '("bitcoin" OR "ethereum") (price OR ETF)'),
]
IMPORTANT_RELEASES = ["Consumer Price Index", "Employment Situation", "Gross Domestic Product", "Personal Income and Outlays", "Advance Monthly Sales for Retail", "Industrial Production", "Producer Price Index", "Job Openings and Labor Turnover", "Housing Starts", "Durable Goods", "Unemployment Insurance Weekly Claims", "H.15 Selected Interest Rates"]


def parse_date(s: str | None) -> str | None:
    if not s:
        return None
    try:
        return email.utils.parsedate_to_datetime(s).astimezone(dt.timezone.utc).isoformat().replace("+00:00", "Z")
    except Exception:  # noqa: BLE001
        pass
    try:
        return dt.datetime.fromisoformat(s.replace("Z", "+00:00")).astimezone(dt.timezone.utc).isoformat().replace("+00:00", "Z")
    except Exception:  # noqa: BLE001
        return None


def parse_rss(xml_text: str, source: str, topic: str, country: str, limit: int = 25) -> list[dict]:
    root = ET.fromstring(xml_text.encode() if isinstance(xml_text, str) else xml_text)
    items = []
    ns_atom = "{http://www.w3.org/2005/Atom}"
    for it in root.iter():
        tag = it.tag.split("}")[-1]
        if tag not in ("item", "entry"):
            continue
        title = (it.findtext("title") or it.findtext(f"{ns_atom}title") or "").strip()
        link = (it.findtext("link") or "").strip()
        if not link:
            le = it.find(f"{ns_atom}link")
            link = le.get("href", "") if le is not None else ""
        date = it.findtext("pubDate") or it.findtext("{http://purl.org/dc/elements/1.1/}date") or it.findtext(f"{ns_atom}updated")
        if title and link.startswith("http"):
            items.append({"title": title[:300], "url": link, "source": source, "published": parse_date(date), "topic": topic, "country": country})
        if len(items) >= limit:
            break
    return items


def run(out: Output) -> None:
    items: list[dict] = []
    errors: list[str] = []
    for url, source, topic, country in RSS:
        try:
            items += parse_rss(http_get(url).content.lstrip(b"\xef\xbb\xbf \t\r\n"), source, topic, country)
        except Exception as e:  # noqa: BLE001
            errors.append(f"{source}: {e}")
    for n, (topic, q) in enumerate(GDELT_TOPICS):
        if n:
            time.sleep(6)  # GDELT asks for at most one request every 5 seconds
        try:
            j = http_get(f"https://api.gdeltproject.org/api/v2/doc/doc?query={urllib.parse.quote(q)}%20sourcelang:english&mode=artlist&format=json&maxrecords=25&sort=datedesc&timespan=3d").json()
            for a in j.get("articles", []):
                sd = a.get("seendate", "")
                pub = f"{sd[0:4]}-{sd[4:6]}-{sd[6:8]}T{sd[9:11]}:{sd[11:13]}:00Z" if len(sd) >= 13 else None
                items.append({"title": a.get("title", "")[:300], "url": a.get("url"), "source": a.get("domain"), "published": pub, "topic": topic, "country": a.get("sourcecountry")})
        except Exception as e:  # noqa: BLE001
            errors.append(f"GDELT {topic}: {e}")
    seen = set()
    uniq = []
    for i in sorted(items, key=lambda x: x.get("published") or "", reverse=True):
        k = (i.get("url") or "").split("?")[0]
        if k and k not in seen and i.get("title"):
            seen.add(k)
            uniq.append(i)
    ok = len(uniq) > 0
    if ok:
        out.write_public("p/news.json", {"generatedAt": now_iso(), "items": uniq[:400]})
    out.record("news", path="p/news.json", restricted=False, provider="RSS institutionnels + GDELT", license="Titres + liens uniquement (courte citation, lien vers l'original)", ok=ok, count=len(uniq), message="; ".join(errors)[:300])
    print(f"[news] {len(uniq)} items, errors: {errors}")

    # ---------- calendar ----------
    events: list[dict] = []
    key = os.environ.get("FRED_API_KEY", "")
    cal_ok = False
    if key:
        try:
            today = dt.date.today()
            j = http_get(
                "https://api.stlouisfed.org/fred/releases/dates?file_type=json&include_release_dates_with_no_data=true&sort_order=asc&limit=1000"
                f"&realtime_start={today.isoformat()}&realtime_end={(today + dt.timedelta(days=60)).isoformat()}&api_key={key}"
            ).json()
            for r in j.get("release_dates", []):
                name = r.get("release_name", "")
                if any(name.startswith(p) for p in IMPORTANT_RELEASES):
                    events.append({"date": r["date"], "title": name, "kind": "macro", "country": "US", "source": "FRED release calendar", "url": f"https://fred.stlouisfed.org/release?rid={r.get('release_id')}"})
            cal_ok = True
        except Exception as e:  # noqa: BLE001
            print("[calendar] FRED error", e)
    prev_path = out.dir / "p" / "calendar.json"
    if cal_ok:
        out.write_public("p/calendar.json", {"generatedAt": now_iso(), "events": events})
    elif not prev_path.exists():
        out.write_public("p/calendar.json", {"generatedAt": now_iso(), "events": []})
    out.record("calendar", path="p/calendar.json", restricted=False, provider="FRED API (calendrier des publications US)", license="Métadonnées de publication", ok=cal_ok, count=len(events),
               message="" if key else "FRED_API_KEY absent: calendrier macro US non généré")
    print(f"[calendar] {len(events)} events (FRED key: {'yes' if key else 'no'})")


if __name__ == "__main__":
    import sys

    o = Output(sys.argv[1] if len(sys.argv) > 1 else "public/data")
    run(o)
    o.save_manifest()
