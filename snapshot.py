"""
Cascade Autopsy - live snapshot collector (v0).

CMC liquidations and derivatives data are latest-only: once a window rolls off,
it can't be backfilled. Each run saves one timestamped snapshot of:
  - liquidations by cryptocurrency (1h / 4h / 24h, long vs short)
  - liquidations by exchange
  - derivatives market pairs (funding, open interest, index basis) for top N assets
  - last 24 hourly OHLCV candles for top N assets (v5)
  - global metrics (context)

Output: data/snapshots/<UTC stamp>.json  (raw responses + credit counts)
Budget on Basic tier (15k credits/month): ~2N+4 credits per run.

Usage:  python snapshot.py            (top 10 assets)
        python snapshot.py --top 20
"""
from __future__ import annotations

import argparse
import json
import time
from datetime import datetime, timezone

from probe import ROOT, call, load_key


def get(key, path, params):
    code, payload, err, ms = call(key, path, params)
    status = (payload or {}).get("status", {}) if isinstance(payload, dict) else {}
    time.sleep(1.3)  # stay under 50 req/min
    return {
        "request": {"endpoint": path, "params": params},
        "http": code,
        "credit_count": status.get("credit_count"),
        "latency_ms": round(ms),
        "error": None if code == 200 else (status.get("error_message") or err),
        "response": payload,
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--top", type=int, default=10)
    args = ap.parse_args()

    key = load_key()
    now = datetime.now(timezone.utc)
    snap = {"captured_at": now.isoformat(), "top_n": args.top, "calls": {}}

    listings = get(key, "/v1/cryptocurrency/listings/latest", {"limit": str(args.top + 5)})
    snap["calls"]["listings"] = listings
    stable = {
        "USDT", "USDC", "DAI", "FDUSD", "USDE", "TUSD", "PYUSD", "USDS", "USD1",
        "EURC", "FRAX", "CRVUSD", "GHO", "USDD", "RLUSD", "USDG", "U", "USD0", "USDF", "BFUSD",
    }
    assets = [a for a in ((listings["response"] or {}).get("data") or []) if a["symbol"] not in stable][: args.top]
    snap["assets"] = [{"id": a["id"], "symbol": a["symbol"]} for a in assets]

    snap["calls"]["global_metrics"] = get(key, "/v1/global-metrics/quotes/latest", {})
    snap["calls"]["liquidations_crypto"] = get(key, "/v5/derivatives/liquidations/cryptocurrency/list/latest", {})
    snap["calls"]["liquidations_exchange"] = get(key, "/v5/derivatives/liquidations/exchange/list/latest", {})
    snap["calls"]["derivs_exchanges"] = get(key, "/v5/exchange/derivatives/list", {})

    for a in assets:
        cid = str(a["id"])
        snap["calls"][f"derivs_pairs_{a['symbol']}"] = get(
            key, "/v5/cryptocurrency/derivatives/market-pairs/list/latest", {"crypto_id": cid})
        snap["calls"][f"ohlcv_1h_{a['symbol']}"] = get(
            key, "/v5/cryptocurrency/ohlcv/historical", {"id": cid, "interval": "1h", "count": "24"})

    credits = sum((c.get("credit_count") or 0) for c in snap["calls"].values())
    errors = {k: c["error"] for k, c in snap["calls"].items() if c["error"]}
    snap["credits_used"] = credits
    snap["errors"] = errors

    out_dir = ROOT / "data" / "snapshots"
    out_dir.mkdir(parents=True, exist_ok=True)
    out = out_dir / (now.strftime("%Y%m%dT%H%M%SZ") + ".json")
    out.write_text(json.dumps(snap, indent=1), encoding="utf-8")
    print(f"saved {out.relative_to(ROOT)}  calls={len(snap['calls'])} credits={credits} errors={len(errors)}")
    for k, v in errors.items():
        print("  error", k, v)


if __name__ == "__main__":
    main()
