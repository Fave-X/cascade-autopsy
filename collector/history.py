"""
Startup-tier historical hourly OHLCV backfill for Cascade Autopsy.

Startup tier unlocks 1 rolling month (~720 hourly candles) on
/v5/cryptocurrency/ohlcv/historical (including intrabar t_high & t_low).
Across the top 40 non-stablecoin assets (~28,800 asset-hours), this produces
hundreds of real hourly dumps with SHA-256 receipts for the base-rate study.

Usage:  python -m collector.history --top 40 --days 30
"""

from __future__ import annotations

import argparse
import json
import time
from datetime import datetime, timedelta, timezone

from probe import ROOT, call, load_key

STABLE_SYMBOLS = {
    "USDT", "USDC", "DAI", "FDUSD", "USDE", "TUSD", "PYUSD", "USDS", "USD1",
    "EURC", "FRAX", "CRVUSD", "GHO", "USDD", "RLUSD", "USDG", "U", "USD0", "USDF", "BFUSD",
}


def is_startup_tier(plan: dict) -> bool:
    monthly = plan.get("credit_limit_monthly")
    return bool(monthly and int(monthly) >= 400_000)


def chunk_time_windows(
    end_dt: datetime, days: int, chunk_days: int = 30
) -> list[tuple[datetime, datetime]]:
    """Split [end_dt - days, end_dt] into ascending (start, end) windows."""
    start_dt = end_dt - timedelta(days=days)
    windows: list[tuple[datetime, datetime]] = []
    cur = start_dt
    while cur < end_dt:
        nxt = min(end_dt, cur + timedelta(days=chunk_days))
        windows.append((cur, nxt))
        cur = nxt
    return windows


def _iso(dt: datetime) -> str:
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


def fetch_asset_history(
    key: str, crypto_id: int, symbol: str, days: int, sleep_sec: float = 0.15
) -> tuple[list[list], dict | None, int, str | None]:
    # Leave a 2-hour buffer inside CMC Startup's 1-month rolling boundary
    now = datetime.now(timezone.utc)
    safe_days = min(days, 29) if days <= 30 else days
    windows = chunk_time_windows(now, days=safe_days, chunk_days=29)
    by_t_open: dict[str, list] = {}
    last_req: dict | None = None
    credits = 0

    for t0, t1 in windows:
        params = {
            "id": str(crypto_id),
            "interval": "1h",
            "time_start": _iso(t0),
            "time_end": _iso(t1),
        }
        last_req = {"endpoint": "/v5/cryptocurrency/ohlcv/historical", "params": params}
        code, payload, err, _ = call(key, "/v5/cryptocurrency/ohlcv/historical", params)
        st = (payload or {}).get("status", {}) if isinstance(payload, dict) else {}
        credits += int(st.get("credit_count") or 0)
        if code == 200 and st.get("error_code") in (0, "0", None):
            for row in (payload or {}).get("data") or []:
                if isinstance(row, list) and len(row) >= 7:
                    by_t_open[str(row[6])] = row
            time.sleep(sleep_sec)
            continue

        msg = st.get("error_message") or err or f"HTTP {code}"
        return list(by_t_open.values()), last_req, credits, msg

    rows = [by_t_open[k] for k in sorted(by_t_open.keys())]
    return rows, last_req, credits, None


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--top", type=int, default=40)
    ap.add_argument("--days", type=int, default=30)
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()

    key = load_key()
    code, ki, err, _ = call(key, "/v1/key/info", {})
    if code != 200 or not isinstance(ki, dict):
        raise SystemExit(f"Failed to check /v1/key/info: HTTP {code} {err}")

    plan = (ki.get("data") or {}).get("plan") or {}
    if not is_startup_tier(plan) and not args.force:
        print(
            f"Key is currently Basic ({plan.get('credit_limit_monthly')} credits/mo). "
            "Historical OHLCV requires Startup tier (450,000 credits/mo)."
        )
        return

    code_l, listings, err_l, _ = call(
        key, "/v1/cryptocurrency/listings/latest", {"limit": str(args.top + 20)}
    )
    if code_l != 200 or not isinstance(listings, dict):
        raise SystemExit(f"Failed to fetch listings: HTTP {code_l} {err_l}")

    assets = [
        a
        for a in (listings.get("data") or [])
        if str(a.get("symbol")).upper() not in STABLE_SYMBOLS
    ][: args.top]

    out_dir = ROOT / "data" / "history"
    out_dir.mkdir(parents=True, exist_ok=True)
    total_candles = 0
    total_credits = 1

    for a in assets:
        sym = str(a["symbol"]).upper()
        cid = int(a["id"])
        dest = out_dir / f"{sym}.json"
        if dest.exists() and not args.force:
            existing = json.loads(dest.read_text(encoding="utf-8"))
            total_candles += len(existing.get("candles") or [])
            continue
        rows, req_meta, cr, ferr = fetch_asset_history(key, cid, sym, days=args.days)
        # Skip tight $1-pegged stablecoins automatically
        if rows and all(0.97 <= float(r[3]) <= 1.03 for r in rows[:48]):
            print(f"[SKIP] {sym:6} appears to be a $1 stablecoin; skipping")
            continue
        total_credits += cr
        total_candles += len(rows)
        if ferr:
            print(f"[WARN] {sym:6} id={cid:<6} stopped ({ferr}); saved {len(rows)} candles")
        else:
            print(f"[OK  ] {sym:6} id={cid:<6} saved {len(rows)} hourly candles (credits={cr})")
        if rows:
            dest.write_text(
                json.dumps(
                    {
                        "symbol": sym,
                        "crypto_id": cid,
                        "fetched_at": datetime.now(timezone.utc).isoformat(),
                        "days": args.days,
                        "credit_count": cr,
                        "request": req_meta,
                        "candles": rows,
                    }
                ),
                encoding="utf-8",
            )

    print(
        f"\nBackfill complete: assets={len(assets)} total_candles={total_candles} "
        f"total_credits={total_credits}"
    )


if __name__ == "__main__":
    main()
