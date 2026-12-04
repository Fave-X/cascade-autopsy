"""Build static JSON artifacts for the React site from raw CMC snapshots & Startup history."""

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
from engine.detector import parse_iso

ROOT = Path(__file__).resolve().parent


def _build_venues_payload(dataset) -> dict:
    latest = dataset.snapshots[-1] if dataset.snapshots else None
    ex_rows = []
    anomalies = []
    total_24h = 0.0
    verified_24h = 0.0
    total_4h = 0.0
    ex_receipt_id = None

    if latest and latest.exchange_liquidations:
        ex_receipt_id = latest.exchange_liquidations[0].receipt_id
        total_24h = sum(e.total_24h for e in latest.exchange_liquidations)
        verified_24h = sum(
            e.total_24h for e in latest.exchange_liquidations if not e.anomaly_flag
        )
        total_4h = sum(e.total_4h for e in latest.exchange_liquidations)
        for ex in latest.exchange_liquidations:
            row = {
                **ex.to_dict(),
                "share_24h_pct": round(ex.total_24h / total_24h * 100.0, 2) if total_24h > 0 else 0.0,
                "verified_share_24h_pct": (
                    round(ex.total_24h / verified_24h * 100.0, 2)
                    if (verified_24h > 0 and not ex.anomaly_flag)
                    else None
                ),
                "share_4h_pct": round(ex.total_4h / total_4h * 100.0, 2) if total_4h > 0 else 0.0,
                "long_share_24h": round(ex.long_24h / ex.total_24h, 4) if ex.total_24h > 0 else None,
                "long_share_4h": round(ex.long_4h / ex.total_4h, 4) if ex.total_4h > 0 else None,
            }
            ex_rows.append(row)
            if ex.anomaly_flag:
                anomalies.append(
                    {
                        "name": ex.name,
                        "total_24h": round(ex.total_24h, 2),
                        "long_share_24h": row["long_share_24h"],
                        "reported_oi_usd": ex.reported_oi_usd,
                        "flag": ex.anomaly_flag,
                        "receipt_id": ex.receipt_id,
                    }
                )

    verified_rows = [r for r in ex_rows if not r["anomaly_flag"]]
    top_verified = verified_rows[0] if verified_rows else (ex_rows[0] if ex_rows else None)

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
        "verified_24h_usd": round(verified_24h, 2),
        "total_4h_usd": round(total_4h, 2),
        "top_venue_name": ex_rows[0]["name"] if ex_rows else None,
        "top_venue_share_24h_pct": ex_rows[0]["share_24h_pct"] if ex_rows else 0.0,
        "top_verified_venue_name": top_verified["name"] if top_verified else None,
        "top_verified_share_24h_pct": top_verified.get("verified_share_24h_pct") if top_verified else 0.0,
        "anomalies": anomalies,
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

    first_snap_ts = (
        parse_iso(dataset.snapshots[0].captured_at).timestamp() - 24 * 3600
        if dataset.snapshots
        else 0.0
    )

    live_era_events: list[dict] = []
    hist_notable_events: list[dict] = []
    historical_points_3d: list[dict] = []
    paired_for_br: list[tuple] = []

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
                    historical_points_3d.append(
                        {
                            "event_id": ev.event_id,
                            "symbol": ev.symbol,
                            "t_trough": ev.t_trough,
                            "drawdown_pct": ev.drawdown_pct,
                            "wick_ratio": round(ev.wick_ratio or 0.0, 3),
                            "rec_6h": ev.recovery_by_window.get(6),
                            "rec_24h": ev.recovery_by_window.get(24),
                            "verdict": verdict.verdict,
                            "confidence": verdict.confidence,
                        }
                    )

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

                ev_ts = parse_iso(ev.t_trough).timestamp()
                if ev_ts >= first_snap_ts or verdict.verdict != "INCOMPLETE":
                    live_era_events.append(ev_dict)
                elif ev.drawdown_pct >= 6.5:
                    hist_notable_events.append(ev_dict)

    hist_notable_events.sort(key=lambda e: e["drawdown_pct"], reverse=True)
    events_out = live_era_events + hist_notable_events[:18]
    events_out.sort(
        key=lambda e: (
            0 if e["verdict"]["verdict"] != "INCOMPLETE" else 1,
            -e["drawdown_pct"],
            e["t_trough"],
        )
    )

    base_rate = compute_base_rate(
        dataset.candles_by_symbol, dataset.asset_ids, cfg, paired_for_br
    )
    historical_points_3d.sort(key=lambda p: p["t_trough"])
    base_rate["points_3d"] = historical_points_3d[-160:]

    # Trim unused receipts not referenced by exported events/venues to keep receipts.json lean
    referenced_rids: set[str] = set()
    if venues_payload.get("exchange_receipt_id"):
        referenced_rids.add(venues_payload["exchange_receipt_id"])
    for b in venues_payload.get("asset_top_venues", {}).values():
        if b.get("receipt_id"):
            referenced_rids.add(b["receipt_id"])
    for e in events_out:
        for rid in e["verdict"].get("receipt_ids") or []:
            referenced_rids.add(rid)
        if e.get("venue_receipt_id"):
            referenced_rids.add(e["venue_receipt_id"])
    receipts_export = {
        k: v.to_dict()
        for k, v in dataset.receipts.items()
        if not referenced_rids or k in referenced_rids or k.startswith("history:")
    }

    active_event_assets = sorted({e["symbol"] for e in events_out})
    total_candles = sum(len(v) for v in dataset.candles_by_symbol.values())

    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "events.json").write_text(json.dumps(events_out, indent=2), encoding="utf-8")
    (out_dir / "base_rate.json").write_text(json.dumps(base_rate, indent=2), encoding="utf-8")
    (out_dir / "venues.json").write_text(json.dumps(venues_payload, indent=2), encoding="utf-8")
    (out_dir / "receipts.json").write_text(
        json.dumps(receipts_export, indent=2), encoding="utf-8"
    )
    meta = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "snapshot_count": len(dataset.snapshots),
        "snapshots": [s.captured_at for s in dataset.snapshots],
        "assets_tracked": sorted(dataset.candles_by_symbol.keys()),
        "active_event_assets": active_event_assets,
        "total_hourly_candles": total_candles,
        "history_candle_count": dataset.history_candle_count,
        "total_credits_used": dataset.total_credits,
        "event_count": len(events_out),
        "aligned_event_count": sum(
            1 for e in events_out if e["verdict"]["verdict"] != "INCOMPLETE"
        ),
        "config": asdict(cfg),
    }
    (out_dir / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    return {"meta": meta, "events": events_out, "base_rate": base_rate, "venues": venues_payload}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--threshold", type=float, default=DEFAULT_CONFIG.drawdown_pct)
    args = ap.parse_args()
    res = build_all(threshold_pct=args.threshold)
    m = res["meta"]
    print(
        f"Built site data: snapshots={m['snapshot_count']} "
        f"assets={len(m['assets_tracked'])} candles={m['total_hourly_candles']:,} "
        f"events={m['event_count']} (aligned={m['aligned_event_count']}) "
        f"anomalies={len(res['venues']['anomalies'])} credits={m['total_credits_used']}"
    )
    print("Headline:", res["base_rate"]["headline"])
    print("Structure split:", json.dumps(res["base_rate"]["structure_split"]))
    for a in res["venues"]["anomalies"]:
        print("  [ANOMALY]", a["name"], "->", a["flag"])
    for ev in res["events"][:10]:
        v = ev["verdict"]
        print(
            f"  [{v['verdict']:16}] [{v['confidence']:17}] {ev['symbol']:5} -{ev['drawdown_pct']:>5.2f}% "
            f"@ {ev['t_trough']} | {v['headline'][:88]}"
        )


if __name__ == "__main__":
    main()
