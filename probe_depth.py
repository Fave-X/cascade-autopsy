"""Follow-up probe: OHLCV v5 history depth + derivatives market-pairs params.
Saves raw responses to evidence/probe/<stamp>_depth/. Key read from .env, never printed."""
import json, time
from datetime import datetime, timezone
from pathlib import Path
from probe import load_key, call, ROOT

NOW = datetime.now(timezone.utc)
P = "/v5/cryptocurrency/ohlcv/historical"
PROBES = [
    ("v5_1h_45d_ago", P, {"id": "1", "interval": "1h", "time_start": "2026-10-19T00:00:00Z", "time_end": "2026-10-20T00:00:00Z"}),
    ("v5_1h_400d_ago", P, {"id": "1", "interval": "1h", "time_start": "2025-10-29T00:00:00Z", "time_end": "2025-10-30T00:00:00Z"}),
    ("v5_1h_2022", P, {"id": "1", "interval": "1h", "time_start": "2022-06-13T00:00:00Z", "time_end": "2022-06-14T00:00:00Z"}),
    ("v5_1h_count_1000", P, {"id": "1", "interval": "1h", "count": "1000"}),
    ("v5_daily_2020", P, {"id": "1", "interval": "1d", "time_start": "2020-03-01T00:00:00Z", "time_end": "2020-03-31T00:00:00Z"}),
    ("v5_symbol_eth", P, {"symbol": "ETH", "interval": "1h", "count": "5"}),
    ("derivs_pairs_crypto_id", "/v5/cryptocurrency/derivatives/market-pairs/list/latest", {"crypto_id": "1"}),
    ("liquidations_by_exchange", "/v5/derivatives/liquidations/exchange/list/latest", {}),
]

def main():
    key = load_key()
    out = ROOT / "evidence" / "probe" / (NOW.strftime("%Y%m%dT%H%M%SZ") + "_depth")
    out.mkdir(parents=True, exist_ok=True)
    for name, path, params in PROBES:
        code, payload, err, ms = call(key, path, params)
        st = (payload or {}).get("status", {}) if isinstance(payload, dict) else {}
        data = (payload or {}).get("data") if isinstance(payload, dict) else None
        info = ""
        if isinstance(data, list) and data and isinstance(data[0], list):
            info = f"candles={len(data)} first={data[0][6]} last={data[-1][6]}"
        elif isinstance(data, dict):
            info = f"keys={list(data.keys())[:10]}"
        elif isinstance(data, list):
            info = f"list[{len(data)}]"
        print(f"{name:26} http={code} err={st.get('error_code')} {st.get('error_message') or err or ''} credits={st.get('credit_count')} {info}")
        (out / f"{name}.json").write_text(json.dumps({"request": {"endpoint": path, "params": params}, "http": code, "response": payload}, indent=2), encoding="utf-8")
        time.sleep(1.5)
    print("saved", out.relative_to(ROOT))

if __name__ == "__main__":
    main()
