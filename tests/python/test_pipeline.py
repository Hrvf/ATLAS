"""Offline tests of the data pipeline (no network). Fixtures are minimal, shaped like the real
SEC companyfacts / RSS formats, and are used ONLY to test the parsers."""
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "pipeline"))

import common  # noqa: E402
import macro  # noqa: E402
import news  # noqa: E402
import sec  # noqa: E402


def fact(val, start, end, filed, form="10-K"):
    d = {"val": val, "end": end, "filed": filed, "form": form}
    if start:
        d["start"] = start
    return d


COMPANYFACTS = {
    "cik": 1234,
    "entityName": "Test Corp",
    "facts": {
        "us-gaap": {
            "Revenues": {"units": {"USD": [
                fact(1000, "2022-01-01", "2022-12-31", "2023-02-01"),
                fact(1100, "2023-01-01", "2023-12-31", "2024-02-01"),
                fact(1150, "2023-01-01", "2023-12-31", "2025-02-01"),  # restated in a later 10-K → wins
                fact(300, "2023-10-01", "2023-12-31", "2024-02-01"),  # quarter → ignored
                fact(999, "2023-01-01", "2023-12-31", "2024-05-01", form="10-Q"),  # not a 10-K → ignored
            ]}},
            "NetIncomeLoss": {"units": {"USD": [fact(100, "2022-01-01", "2022-12-31", "2023-02-01"), fact(120, "2023-01-01", "2023-12-31", "2024-02-01")]}},
            "Assets": {"units": {"USD": [fact(5000, None, "2023-12-31", "2024-02-01")]}},
            "LongTermDebt": {"units": {"USD": [fact(800, None, "2023-12-31", "2024-02-01")]}},
            "ShortTermBorrowings": {"units": {"USD": [fact(50, None, "2023-12-31", "2024-02-01")]}},
            "PaymentsToAcquirePropertyPlantAndEquipment": {"units": {"USD": [fact(70, "2023-01-01", "2023-12-31", "2024-02-01")]}},
            "EarningsPerShareDiluted": {"units": {"USD/shares": [fact(1.2, "2023-01-01", "2023-12-31", "2024-02-01")]}},
        }
    },
}


def test_sec_standardize():
    d = sec.standardize(COMPANYFACTS, "TEST")
    assert [y["fy"] for y in d["years"]] == [2022, 2023]
    y = d["years"][1]
    assert y["revenue"] == 1150
    assert y["netIncome"] == 120
    assert y["totalAssets"] == 5000
    assert y["totalDebt"] == 850
    assert y["capex"] == 70
    assert y["epsDiluted"] == 1.2
    assert y["inventory"] is None  # missing stays missing


def test_fiscal_year_label_for_january_year_end():
    cf = {"facts": {"us-gaap": {"Revenues": {"units": {"USD": [fact(10, "2024-02-01", "2025-01-31", "2025-03-15")]}}}}}
    assert sec.standardize(cf, "X")["years"][0]["fy"] == 2024


def test_yoy_transform():
    pts = [{"t": f"2020-{m:02d}-01", "v": 100.0} for m in range(1, 13)] + [{"t": "2021-01-01", "v": 103.0}]
    assert macro.yoy(pts, 12) == [{"t": "2021-01-01", "v": 3.0}]


def test_rss_parsing_keeps_titles_and_links_only():
    xml = """<?xml version="1.0"?><rss><channel>
      <item><title>Rate decision</title><link>https://example.org/a</link><pubDate>Wed, 17 Dec 2025 19:00:00 GMT</pubDate><description>LONG BODY</description></item>
      <item><title>No link</title></item></channel></rss>"""
    items = news.parse_rss(xml, "Fed", "banques centrales", "US")
    assert items == [{"title": "Rate decision", "url": "https://example.org/a", "source": "Fed", "published": "2025-12-17T19:00:00Z", "topic": "banques centrales", "country": "US"}]


def test_rss_rejects_xml_bombs():
    bomb = '<?xml version="1.0"?><!DOCTYPE l [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;&a;">]><rss><channel><item><title>&b;</title></item></channel></rss>'
    try:
        news.parse_rss(bomb, "x", "t", "c")
        raised = False
    except Exception:
        raised = True
    assert raised


def test_validate_bars():
    bars = [{"time": "a", "open": 1, "high": 1, "low": 1, "close": 10}, {"time": "b", "open": 1, "high": 1, "low": 1, "close": -1}, {"time": "c", "open": 1, "high": 1, "low": 1, "close": 20}]
    out, warnings = common.validate_bars(bars, "equity")
    assert [b["time"] for b in out] == ["a", "c"]
    assert any("outlier" in w for w in warnings)


def test_restricted_requires_key(tmp_path, monkeypatch):
    monkeypatch.delenv("ATLAS_DATA_KEY", raising=False)
    o = common.Output(tmp_path)
    assert not o.can_encrypt
    try:
        o.write_restricted("r/x.bin", {"a": 1})
        assert False, "must refuse"
    except RuntimeError:
        pass


def test_stale_status_preserves_last_good_date(tmp_path, monkeypatch):
    monkeypatch.delenv("ATLAS_DATA_KEY", raising=False)
    o = common.Output(tmp_path)
    o.record("macro", path="p/macro.json", restricted=False, provider="x", license="y", ok=True)
    first = o.manifest["datasets"]["macro"]["retrievedAt"]
    o.record("macro", path="p/macro.json", restricted=False, provider="x", license="y", ok=False, message="boom")
    assert o.manifest["datasets"]["macro"]["status"] == "stale"
    assert o.manifest["datasets"]["macro"]["retrievedAt"] == first


def test_encryption_roundtrip_with_webcrypto(tmp_path, monkeypatch):
    """Python (cryptography) encrypts → Node WebCrypto (same code path as the app) decrypts."""
    if not shutil.which("node"):
        return
    monkeypatch.setenv("ATLAS_DATA_KEY", "correct horse battery staple")
    o = common.Output(tmp_path)
    o.write_restricted("r/test.bin", {"hello": "monde", "n": [1, 2, 3]})
    o.save_manifest()
    # same salt reused on next run with the same passphrase
    salt = o.manifest["keyinfo"]["salt"]
    assert common.Output(tmp_path).manifest["keyinfo"]["salt"] == salt
    script = ROOT / "tests" / "python" / "decrypt_check.mjs"
    res = subprocess.run(["node", str(script), str(tmp_path), "correct horse battery staple"], capture_output=True, text=True, timeout=60)
    assert res.returncode == 0, res.stderr
    assert json.loads(res.stdout) == {"check": True, "data": {"hello": "monde", "n": [1, 2, 3]}}
    bad = subprocess.run(["node", str(script), str(tmp_path), "wrong"], capture_output=True, text=True, timeout=60)
    assert json.loads(bad.stdout)["check"] is False
