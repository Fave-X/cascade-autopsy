"""
Cascade Autopsy - Day-1 CMC API endpoint probe.

Checks which CoinMarketCap endpoints the current key can reach, how much history
is available, and what fields come back. Saves every raw response to
evidence/probe/<UTC timestamp>/ so results can be cited in FEEDBACK.md.

Standard library only. The API key is read from .env and never printed.

Usage:  python probe.py
"""

from __future__ import annotations

import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

BASE = "https://pro-api.coinmarketcap.com"
ROOT = Path(__file__).resolve().parent


def load_key() -> str:
    # GitHub Actions passes the key as an environment variable (repository secret).
    import os
    if os.environ.get("CMC_API_KEY"):
        return os.environ["CMC_API_KEY"].strip()
    env = ROOT / ".env"
    if not env.exists():
        sys.exit("ERROR: no CMC_API_KEY env var and no .env file next to probe.py")
    for line in env.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line.startswith("CMC_API_KEY="):
            key = line.split("=", 1)[1].strip().strip('"').strip("'")
            if key:
                return key
    sys.exit("ERROR: CMC_API_KEY is empty in .env")


def iso(dt: datetime) -> str:
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


NOW = datetime.now(timezone.utc)

# (name, path, params, purpose)
PROBES: list[tuple[str, str, dict, str]] = [
    ("key_info", "/v1/key/info", {}, "Plan tier + credit headroom"),
    ("quotes_latest_v2", "/v2/cryptocurrency/quotes/latest", {"symbol": "BTC,ETH,SOL"}, "Latest quotes"),
    ("quotes_latest_v3", "/v3/cryptocurrency/quotes/latest", {"id": "1,1027,5426"}, "Latest quotes (v3)"),
    ("listings_latest", "/v1/cryptocurrency/listings/latest", {"limit": "5"}, "Top assets universe"),
    ("global_metrics", "/v1/global-metrics/quotes/latest", {}, "Market context"),
    # OHLCV - hourly depth tests
    ("ohlcv_1h_recent", "/v2/cryptocurrency/ohlcv/historical",
     {"id": "1", "time_period": "hourly", "interval": "1h", "count": "24"}, "Hourly OHLCV, last 24h"),
    ("ohlcv_1h_45d_ago", "/v2/cryptocurrency/ohlcv/historical",
     {"id": "1", "time_period": "hourly", "interval": "1h",
      "time_start": iso(NOW - timedelta(days=45)), "time_end": iso(NOW - timedelta(days=44))},
     "Hourly OHLCV 45 days back (tests >1 month cap)"),
    ("ohlcv_1h_400d_ago", "/v2/cryptocurrency/ohlcv/historical",
     {"id": "1", "time_period": "hourly", "interval": "1h",
      "time_start": iso(NOW - timedelta(days=400)), "time_end": iso(NOW - timedelta(days=399))},
     "Hourly OHLCV 400 days back (tests >1 year)"),
    ("ohlcv_daily_2020", "/v2/cryptocurrency/ohlcv/historical",
     {"id": "1", "time_period": "daily", "time_start": "2020-03-01", "time_end": "2020-03-31"},
     "Daily OHLCV, March 2020 crash"),
    # OHLCV v5 candidates (path not yet confirmed)
    ("ohlcv_v5_candidate_a", "/v5/cryptocurrency/ohlcv/historical",
     {"id": "1", "interval": "1h", "count": "24"}, "OHLCV Historical v5 (candidate path)"),
    # Derivatives / liquidations
    ("liquidations_crypto", "/v5/derivatives/liquidations/cryptocurrency/list/latest", {},
     "Liquidations by cryptocurrency (rolling 24h)"),
    ("derivs_market_pairs", "/v5/cryptocurrency/derivatives/market-pairs/list/latest", {"id": "1"},
     "Derivatives market pairs: funding, OI, basis"),
    ("derivs_exchanges", "/v5/exchange/derivatives/list", {}, "Derivatives exchanges"),
    # RWA fallback check
    ("rwa_map", "/v5/real-world-assets/map", {}, "RWA ID map (fallback option)"),
    ("rwa_quotes_historical", "/v5/real-world-assets/quotes/historical", {}, "RWA Quotes Historical (fallback option)"),
]


def call(key: str, path: str, params: dict) -> tuple[int, dict | None, str, float]:
    url = BASE + path + ("?" + urllib.parse.urlencode(params) if params else "")
    req = urllib.request.Request(url, headers={"X-CMC_PRO_API_KEY": key, "Accept": "application/json"})
    t0 = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            body = r.read().decode("utf-8")
            code = r.status
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="replace")
        code = e.code
    except Exception as e:  # network errors
        return 0, None, f"{type(e).__name__}: {e}", 0.0
    ms = (time.perf_counter() - t0) * 1000
    try:
        return code, json.loads(body), "", ms
    except json.JSONDecodeError:
        return code, None, body[:300], ms


def describe(data) -> str:
    if isinstance(data, list):
        first = data[0] if data else None
        keys = list(first.keys())[:12] if isinstance(first, dict) else []
        return f"list[{len(data)}] keys={keys}"
    if isinstance(data, dict):
        return f"dict keys={list(data.keys())[:12]}"
    return type(data).__name__


def main() -> None:
    key = load_key()
    stamp = NOW.strftime("%Y%m%dT%H%M%SZ")
    out_dir = ROOT / "evidence" / "probe" / stamp
    out_dir.mkdir(parents=True, exist_ok=True)

    summary = []
    print(f"Cascade Autopsy probe @ {stamp}\n")
    for name, path, params, purpose in PROBES:
        code, payload, err, ms = call(key, path, params)
        status = (payload or {}).get("status", {}) if isinstance(payload, dict) else {}
        ok = code == 200 and status.get("error_code", 0) in (0, "0")
        row = {
            "name": name,
            "purpose": purpose,
            "endpoint": path,
            "params": params,
            "http": code,
            "ok": ok,
            "error_code": status.get("error_code"),
            "error_message": status.get("error_message") or err or None,
            "credit_count": status.get("credit_count"),
            "latency_ms": round(ms),
            "shape": describe(payload.get("data")) if ok and isinstance(payload, dict) else None,
        }
        summary.append(row)
        (out_dir / f"{name}.json").write_text(
            json.dumps({"request": {"endpoint": path, "params": params}, "http": code, "response": payload,
                        "raw_error": err or None}, indent=2), encoding="utf-8")
        mark = "OK  " if ok else "FAIL"
        detail = row["shape"] if ok else f"{row['error_code']} {row['error_message']}"
        print(f"[{mark}] {name:24} http={code:<3} credits={row['credit_count']}  {detail}")
        time.sleep(2.2)  # stay under Basic tier's 30 req/min

    # Plan summary from key_info
    ki = json.loads((out_dir / "key_info.json").read_text(encoding="utf-8")).get("response") or {}
    plan = (ki.get("data") or {}).get("plan", {})
    usage = (ki.get("data") or {}).get("usage", {})
    print("\nPlan:", json.dumps(plan))
    print("Usage:", json.dumps(usage.get("current_month", {})))
    monthly = plan.get("credit_limit_monthly")
    tier = "STARTUP (upgraded)" if monthly and monthly >= 400000 else "BASIC (not upgraded yet)"
    print("Tier guess:", tier)

    (out_dir / "summary.json").write_text(json.dumps({"tier_guess": tier, "plan": plan, "results": summary},
                                                     indent=2), encoding="utf-8")
    print(f"\nRaw responses saved to {out_dir.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
