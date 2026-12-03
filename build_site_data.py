"""Build static JSON artifacts for the React site from raw CMC snapshots."""

from __future__ import annotations

import argparse
import json
from dataclasses import asdict
from datetime import datetime, timezone
from pathlib import Path

from engine import (
    DEFAULT_CONFIG,
    adjudicate,
    compute_base_rate,
    detect_dumps,
    extract_features,
    load_dataset,
)

ROOT = Path(__file__).resolve().parent


def build_all(
    data_dir: Path = ROOT / "data",
    out_dir: Path = ROOT / "site" / "public" / "data",
    threshold_pct: float = DEFAULT_CONFIG.drawdown_pct,
) -> dict:
    dataset = load_dataset(data_dir, root=ROOT)
    cfg = DEFAULT_CONFIG

    events_out: list[dict] = []
    paired_for_br: list[tuple] = []

    # Run highest threshold first so major >=5% crashes aren't duplicated under 3%
    thresholds = sorted(set([threshold_pct, 3.0]), reverse=True)
    seen_ids: set[str] = set()

    for thr in thresholds:
        for sym, candles in dataset.candles_by_symbol.items():
            cid = dataset.asset_ids.get(sym, 0)
            candle_rid = dataset.candle_receipt_by_symbol.get(sym, "")
            dumps = detect_dumps(
                crypto_id=cid,
                symbol=sym,
                candles=candles,
                threshold_pct=thr,
                window_hours=cfg.window_hours,
                recovery_windows=cfg.recovery_windows,
            )
            for ev in dumps:
                if ev.event_id in seen_ids:
                    continue
                seen_ids.add(ev.event_id)
                feats = extract_features(ev, dataset.snapshots, cfg)
                verdict = adjudicate(ev, feats, cfg, candle_receipt_id=candle_rid)
                if thr == threshold_pct:
                    paired_for_br.append((ev, verdict))

                ev_dict = {
                    "event_id": ev.event_id,
                    "crypto_id": ev.crypto_id,
                    "symbol": ev.symbol,
                    "threshold_pct": thr,
                    "t_start": ev.t_start,
                    "t_trough": ev.t_trough,
                    "t_end": ev.t_end,
                    "peak_price": ev.peak_price,
                    "trough_price": ev.trough_price,
                    "close_price": ev.close_price,
                    "drawdown_pct": ev.drawdown_pct,
                    "volume_24h_at_trough": ev.volume_24h_at_trough,
                    "wick_ratio": ev.wick_ratio,
                    "recovery_by_window": {str(k): v for k, v in ev.recovery_by_window.items()},
                    "recovery_fraction_detail": {
                        str(k): v for k, v in ev.recovery_fraction_detail.items()
                    },
                    "candles": [c.to_dict() for c in ev.candles],
                    "features": feats.to_dict(),
                    "verdict": verdict.to_dict(),
                }
                events_out.append(ev_dict)

    events_out.sort(key=lambda e: (e["drawdown_pct"], e["t_trough"]), reverse=True)
    base_rate = compute_base_rate(
        dataset.candles_by_symbol, dataset.asset_ids, cfg, paired_for_br
    )

    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "events.json").write_text(json.dumps(events_out, indent=2), encoding="utf-8")
    (out_dir / "base_rate.json").write_text(json.dumps(base_rate, indent=2), encoding="utf-8")
    (out_dir / "receipts.json").write_text(
        json.dumps({k: v.to_dict() for k, v in dataset.receipts.items()}, indent=2),
        encoding="utf-8",
    )
    meta = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "snapshot_count": len(dataset.snapshots),
        "snapshots": [s.captured_at for s in dataset.snapshots],
        "assets_tracked": sorted(dataset.candles_by_symbol.keys()),
        "total_credits_used": dataset.total_credits,
        "event_count": len(events_out),
        "config": asdict(cfg),
    }
    (out_dir / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    return {"meta": meta, "events": events_out, "base_rate": base_rate}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--threshold", type=float, default=DEFAULT_CONFIG.drawdown_pct)
    args = ap.parse_args()
    res = build_all(threshold_pct=args.threshold)
    print(
        f"Built site data: snapshots={res['meta']['snapshot_count']} "
        f"assets={len(res['meta']['assets_tracked'])} events={res['meta']['event_count']} "
        f"credits={res['meta']['total_credits_used']}"
    )
    print("Headline:", res["base_rate"]["headline"])
    for ev in res["events"]:
        v = ev["verdict"]
        print(
            f"  [{v['verdict']:16}] {ev['symbol']:5} -{ev['drawdown_pct']:>5.2f}% "
            f"@ {ev['t_trough']}  | {v['headline']}"
        )


if __name__ == "__main__":
    main()
