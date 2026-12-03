"""
Startup-tier historical hourly OHLCV backfill for Cascade Autopsy.

Probes /v1/key/info first; if the key is upgraded to Startup (>=400k monthly credits),
backfills hourly OHLCV for top N non-stablecoin assets into data/history/<SYMBOL>.json
so engine/loader.py and build_site_data.py automatically compute the multi-month
historical retracement base rate.

Usage:  python -m collector.history --top 20 --days 90
"""

from __future__ import annotations

import argparse
import json
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

from probe import ROOT, call, load_key

STABLE_SYMBOLS = {"USDT", "USDC", "DAI", "FDUSD", "USDE", "TUSD", "PYUSD", "USDS", "USD1"}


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


def _extract_v2_rows(payload: dict) -> list[list]:
    quotes = ((payload.get("data") or {}).get("quotes")) or []
    rows = []
    for q in quotes:
        u = (q.get("quote") or {}).get("USD") or {}
        if not u:
            continue
        rows.append(
            [
                u.get("open"),
                u.get("high"),
                u.get("low"),
                u.get("close"),
                u.get("volume", 0.0),
                u.get("market_cap", 0.0),
                q.get("time_open"),
                q.get("time_open"),
                q.get("time_open"),
                q.get("time_close"),
            ]
        )
    return rows


def fetch_asset_history(
    key: str, crypto_id: int, symbol: str, days: int, sleep_sec: float = 0.2
) -> tuple[list[list], str | None]:
    now = datetime.now(timezone.utc)
    windows = chunk_time_windows(now, days=days, chunk_days=30)
    by_t_open: dict[str, list] = {}

    for t0, t1 in windows:
        params = {
            "id": str(crypto_id),
            "interval": "1h",
            "time_start": _iso(t0),
            "time_end": _iso(t1),
        }
        code, payload, err, _ = call(key, "/v5/cryptocurrency/ohlcv/historical", params)
        st = (payload or {}).get("status", {}) if isinstance(payload, dict) else {}
        if code == 200 and st.get("error_code") in (0, "0", None):
            for row in (payload or {}).get("data") or []:
                if isinstance(row, list) and len(row) >= 7:
                    by_t_open[str(row[6])] = row
            time.sleep(sleep_sec)
            continue

        # Fallback to v2 historical endpoint if v5 rejects time_start
        v2_params = {
            "id": str(crypto_id),
            "time_period": "hourly",
            "interval": "1h",
            "time_start": _iso(t0),
            "time_end": _iso(t1),
        }
        code2, payload2, err2, _ = call(key, "/v2/cryptocurrency/ohlcv/historical", v2_params)
        st2 = (payload2 or {}).get("status", {}) if isinstance(payload2, dict) else {}
        if code2 == 200 and st2.get("error_code") in (0, "0", None):
            for row in _extract_v2_rows(payload2 or {}):
                by_t_open[str(row[6])] = row
            time.sleep(sleep_sec)
            continue

        msg = st2.get("error_message") or st.get("error_message") or err2 or err or f"HTTP {code2}"
        return list(by_t_open.values()), msg

    rows = [by_t_open[k] for k in sorted(by_t_open.keys())]
    return rows, None


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--top", type=int, default=20)
    ap.add_argument("--days", type=int, default=90)
    ap.add_argument("--force", action="store_true", help="Attempt backfill even if key_info reports Basic tier")
    args = ap.parse_args()

    key = load_key()
    code, ki, err, _ = call(key, "/v1/key/info", {})
    if code != 200 or not isinstance(ki, dict):
        raise SystemExit(f"Failed to check /v1/key/info: HTTP {code} {err}")

    plan = (ki.get("data") or {}).get("plan") or {}
    if not is_startup_tier(plan) and not args.force:
        print(
            f"Key is currently Basic ({plan.get('credit_limit_monthly')} credits/mo, "
            f"{plan.get('rate_limit_minute')} rpm). Historical OHLCV requires Startup tier (450,000 credits/mo)."
        )
        print("Re-run once Startup is active (or pass --force to test): python -m collector.history")
        return

    code_l, listings, err_l, _ = call(
        key, "/v1/cryptocurrency/listings/latest", {"limit": str(args.top + 10)}
    )
    if code_l != 200 or not isinstance(listings, dict):
        raise SystemExit(f"Failed to fetch listings: HTTP {code_l} {err_l}")

    assets = [
        a for a in (listings.get("data") or []) if str(a.get("symbol")).upper() not in STABLE_SYMBOLS
    ][: args.top]

    out_dir = ROOT / "data" / "history"
    out_dir.mkdir(parents=True, exist_ok=True)

    for a in assets:
        sym = str(a["symbol"]).upper()
        cid = int(a["id"])
        rows, ferr = fetch_asset_history(key, cid, sym, days=args.days)
        if ferr:
            print(f"[WARN] {sym}: stopped early ({fer}); saved {len(rows)} candles")
        else:
            print(f"[OK  ] {sym}: saved {len(rows)} hourly candles")
        if rows:
            (out_dir / f"{sym}.json").write_text(
                json.dumps(
                    {
                        "symbol": sym,
                        "crypto_id": cid,
                        "fetched_at": datetime.now(timezone.utc).isoformat(),
                        "days": args.days,
                        "candles": rows,
                    }
                ),
                encoding="utf-8",
            )

    print("\nNext step: python build_site_data.py")


if __name__ == "__main__":
    main()
