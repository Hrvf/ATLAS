"""Shared helpers for the ATLAS data pipeline (runs in GitHub Actions only).

Design rules
- Never invent a value: on failure the previous file is kept and the dataset is marked "stale".
- Restricted-licence datasets are encrypted (AES-256-GCM) with a key derived from the
  ATLAS_DATA_KEY secret; if the secret is absent they are NOT published at all.
- Public datasets (public domain / open licences) are written in clear JSON.
"""
from __future__ import annotations

import base64
import datetime as dt
import gzip
import json
import math
import os
import re
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
UNIVERSE = json.loads((ROOT / "config" / "universe.json").read_text(encoding="utf-8"))["instruments"]
PBKDF2_ITERATIONS = 210_000
CHECK_PLAINTEXT = b"ATLAS-OK"
USER_AGENT = os.environ.get("SEC_USER_AGENT", "").strip()


def now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def file_id(symbol: str) -> str:
    """Must match fileId() in src/data/service.ts."""
    return re.sub(r"[^A-Za-z0-9.\-]", "_", symbol)


def clean_number(x: Any) -> float | None:
    try:
        f = float(x)
    except (TypeError, ValueError):
        return None
    return f if math.isfinite(f) else None


class Output:
    """Output directory (a checkout of the `data` branch) + manifest bookkeeping."""

    def __init__(self, out_dir: str | Path):
        self.dir = Path(out_dir)
        self.dir.mkdir(parents=True, exist_ok=True)
        self.manifest_path = self.dir / "manifest.json"
        if self.manifest_path.exists():
            self.manifest = json.loads(self.manifest_path.read_text(encoding="utf-8"))
        else:
            self.manifest = {"schema": 1, "generatedAt": None, "datasets": {}}
        self._key: bytes | None = None
        passphrase = os.environ.get("ATLAS_DATA_KEY", "")
        if passphrase:
            self._init_key(passphrase)

    # ---------- encryption ----------
    def _init_key(self, passphrase: str) -> None:
        from cryptography.hazmat.primitives import hashes
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
        from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

        def derive(salt: bytes) -> bytes:
            return PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=salt, iterations=PBKDF2_ITERATIONS).derive(passphrase.encode())

        ki = self.manifest.get("keyinfo")
        if ki and ki.get("iterations") == PBKDF2_ITERATIONS:
            salt = base64.b64decode(ki["salt"])
            key = derive(salt)
            try:
                raw = base64.b64decode(ki["check"])
                if AESGCM(key).decrypt(raw[:12], raw[12:], None) == CHECK_PLAINTEXT:
                    self._key = key
                    return
            except Exception:  # passphrase rotated → new salt, old restricted files become unreadable
                pass
        salt = os.urandom(16)
        self._key = derive(salt)
        nonce = os.urandom(12)
        check = nonce + AESGCM(self._key).encrypt(nonce, CHECK_PLAINTEXT, None)
        self.manifest["keyinfo"] = {"salt": base64.b64encode(salt).decode(), "iterations": PBKDF2_ITERATIONS, "check": base64.b64encode(check).decode()}

    @property
    def can_encrypt(self) -> bool:
        return self._key is not None

    def write_restricted(self, rel: str, obj: Any) -> None:
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM

        if not self._key:
            raise RuntimeError("ATLAS_DATA_KEY not configured: refusing to publish restricted data in clear")
        payload = gzip.compress(json.dumps(obj, separators=(",", ":"), ensure_ascii=False).encode(), mtime=0)
        nonce = os.urandom(12)
        path = self.dir / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(nonce + AESGCM(self._key).encrypt(nonce, payload, None))

    def write_public(self, rel: str, obj: Any) -> None:
        path = self.dir / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(obj, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")

    # ---------- manifest ----------
    def record(self, name: str, *, path: str, restricted: bool, provider: str, license: str, ok: bool, message: str = "", count: int | None = None) -> None:
        prev = self.manifest["datasets"].get(name, {})
        entry = {
            "path": path,
            "restricted": restricted,
            "provider": provider,
            "license": license,
            "retrievedAt": now_iso() if ok else prev.get("retrievedAt"),
            "status": "ok" if ok else ("stale" if prev.get("retrievedAt") else "error"),
        }
        if message:
            entry["message"] = redact(message)[:600]
        if count is not None:
            entry["count"] = count
        self.manifest["datasets"][name] = entry

    def save_manifest(self) -> None:
        self.manifest["generatedAt"] = now_iso()
        self.manifest_path.write_text(json.dumps(self.manifest, indent=1, ensure_ascii=False), encoding="utf-8")


def redact(text: str) -> str:
    """Never let a key end up in a published error message."""
    import re

    text = re.sub(r"(api_key|apikey|token|key)=([^&\s'\"]+)", r"\1=***", text, flags=re.I)
    for env in ("FRED_API_KEY", "ATLAS_DATA_KEY"):
        v = os.environ.get(env, "")
        if len(v) >= 6:
            text = text.replace(v, "***")
    return text


def http_get(url: str, *, timeout: int = 30, headers: dict | None = None, retries: int = 3):
    import time

    import requests

    from urllib.parse import urlparse

    host = urlparse(url).hostname or ""
    # The contact address required by the SEC is sent to sec.gov only, never to other providers.
    sec_host = host == "sec.gov" or host.endswith(".sec.gov")
    h = {"User-Agent": USER_AGENT if (sec_host and USER_AGENT) else "ATLAS-Terminal-data-pipeline/0.1 (personal research; GitHub Actions)"}
    h.update(headers or {})
    last: Exception | None = None
    for attempt in range(retries):
        try:
            r = requests.get(url, timeout=timeout, headers=h)
            if r.status_code == 429:
                time.sleep(5 * (attempt + 1))
                continue
            r.raise_for_status()
            return r
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(2 * (attempt + 1))
    raise RuntimeError(redact(f"GET failed {url}: {last}"))


def validate_bars(bars: list[dict], asset_class: str) -> tuple[list[dict], list[str]]:
    """Drop impossible bars and flag outliers (kept, but reported)."""
    warnings: list[str] = []
    out: list[dict] = []
    limit = 0.6 if asset_class == "crypto" else 0.35
    for b in bars:
        c = b.get("close")
        if c is None or c <= 0 or (b.get("high") is not None and b.get("low") is not None and b["high"] < b["low"]):
            if asset_class != "rate":  # yields can legitimately be ≤ 0
                warnings.append(f"bar dropped {b.get('time')}")
                continue
        if out and out[-1]["close"] and abs(c / out[-1]["close"] - 1) > limit and asset_class != "rate":
            warnings.append(f"outlier move {b['time']}: {out[-1]['close']} -> {c}")
        out.append(b)
    return out, warnings
