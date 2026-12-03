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


def _build_venues_payload(dataset) -> dict:
    latest = dataset.snapshots[-1] if dataset.snapshots else None
    ex_rows = []
    total_24h = 0.0
    total_4h = 0.0
    ex_receipt_id = None

    if latest and latest.exchange_liquidations:
        ex_receipt_id = latest.exchange_liquidations[0].receipt_id
        total_24h = sum(e.total_24h for e in latest.exchange_liquidations)
        total_4h = sum(e.total_4h for e in latest.exchange_liquidations)
        for ex in latest.exchange_liquidations:
            ex_rows.append(
                {
                    **ex.to_dict(),
                    "share_24h_pct": round(ex.total_24h / total_24h * 100.0, 2) if total_24h > 0 else 0.0,
                    "share_4h_pct": round(ex.total_4h / total_4h * 100.0, 2) if total_4h > 0 else 0.0,
                    "long_share_24h": round(ex.long_24h / ex.total_24h, 4) if ex.total_24h > 0 else None,
                    "long_share_4h": round(ex.long_4h / ex.total_4h, 4) if ex.total_4h > 0 else None,
                }
            )

    asset_top_venues = {}
    if latest:
        for sym, d in latest.derivs.items():
            asset_top_venues[sym] = {
                "receipt_id": d.receipt_id,
                "pair_count": d.pair_count,
                "total_open_interest": round(d.total_open_interest, 2),
                "venues": [v.to_dict() for v in d.top_venues],
            }

    snapshot_series = []
    for snap in dataset.snapshots:
        btc_liq = snap.liquidations.get("BTC")
        btc_deriv = snap.derivs.get("BTC")
        ex_sum_24h = sum(e.total_24h for e in snap.exchange_liquidations)
        snapshot_series.append(
            {
                "captured_at": snap.captured_at,
                "btc_oi_usd": round(btc_deriv.total_open_interest, 2) if btc_deriv else None,
                "btc_funding_rate": btc_deriv.volume_weighted_funding if btc_deriv else None,
                "btc_long_liq_4h": round(btc_liq.long_4h, 2) if btc_liq else None,
                "btc_long_liq_24h": round(btc_liq.long_24h, 2) if btc_liq else None,
                "total_exchange_liq_24h": round(ex_sum_24h, 2),
            }
        )

    return {
        "captured_at": latest.captured_at if latest else None,
        "exchange_receipt_id": ex_receipt_id,
        "total_24h_usd": round(total_24h, 2),
        "total_4h_usd": round(total_4h, 2),
        "top_venue_name": ex_rows[0]["name"] if ex_rows else None,
        "top_venue_share_24h_pct": ex_rows[0]["share_24h_pct"] if ex_rows else 0.0,
        "latest_exchange_liquidations": ex_rows,
        "asset_top_venues": asset_top_venues,
        "snapshot_series": snapshot_series,
    }


def build_all(
    data_dir: Path = ROOT / "data",
    out_dir: Path = ROOT / "site" / "public" / "data",
    threshold_pct: float = DEFAULT_CONFIG.drawdown_pct,
) -> dict:
    dataset = load_dataset(data_dir, root=ROOT)
    cfg = DEFAULT_CONFIG
    venues_payload = _build_venues_payload(dataset)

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

                venue_bundle = venues_payload["asset_top_venues"].get(sym, {})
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
                    "top_venues": venue_bundle.get("venues", []),
                    "venue_receipt_id": venue_bundle.get("receipt_id"),
                }
                events_out.append(ev_dict)

    events_out.sort(key=lambda e: (e["drawdown_pct"], e["t_trough"]), reverse=True)
    base_rate = compute_base_rate(
        dataset.candles_by_symbol, dataset.asset_ids, cfg, paired_for_br
    )

    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "events.json").write_text(json.dumps(events_out, indent=2), encoding="utf-8")
    (out_dir / "base_rate.json").write_text(json.dumps(base_rate, indent=2), encoding="utf-8")
    (out_dir / "venues.json").write_text(json.dumps(venues_payload, indent=2), encoding="utf-8")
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
    return {"meta": meta, "events": events_out, "base_rate": base_rate, "venues": venues_payload}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--threshold", type=float, default=DEFAULT_CONFIG.drawdown_pct)
    args = ap.parse_args()
    res = build_all(threshold_pct=args.threshold)
    print(
        f"Built site data: snapshots={res['meta']['snapshot_count']} "
        f"assets={len(res['meta']['assets_tracked'])} events={res['meta']['event_count']} "
        f"exchanges={len(res['venues']['latest_exchange_liquidations'])} "
        f"credits={res['meta']['total_credits_used']}"
    )
    print("Headline:", res["base_rate"]["headline"])


if __name__ == "__main__":
    main()
