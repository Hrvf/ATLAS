"""Pipeline entry point: python scripts/pipeline/run.py <out_dir> [market] [sec] [macro] [news] [--fundamentals]"""
from __future__ import annotations

import sys
import traceback

from common import Output


def main() -> int:
    out_dir = sys.argv[1]
    jobs = [a for a in sys.argv[2:] if not a.startswith("--")] or ["market", "sec", "macro", "news"]
    out = Output(out_dir)
    failures = 0
    for job in jobs:
        try:
            if job == "market":
                import market

                market.run(out, with_fundamentals="--fundamentals" in sys.argv)
            elif job == "sec":
                import sec

                sec.run(out)
            elif job == "macro":
                import macro

                macro.run(out)
            elif job == "news":
                import news

                news.run(out)
            else:
                print("unknown job", job)
        except Exception:  # noqa: BLE001 — one failing source must not break the others
            failures += 1
            traceback.print_exc()
            out.record(job, path="", restricted=False, provider=job, license="", ok=False, message="job crashed (see workflow logs)")
        out.save_manifest()  # save after each job so partial progress is kept
    print(f"done, {failures} job(s) crashed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
