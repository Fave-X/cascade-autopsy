"""Historical OHLCV retracement base-rate study, structure split, and dip-stress profiles."""

from __future__ import annotations

import statistics
from typing import Any

from .config import AdjudicationConfig
from .detector import detect_dumps, parse_iso
from .models import BaseRateRow, Candle, DumpEvent, VerdictResult


def _build_dip_stress_profiles(
    candles_by_symbol: dict[str, list[Candle]], asset_ids: dict[str, int]
) -> dict[str, list[dict[str, Any]]]:
    """Build per-asset >=3% hourly dump profiles for the interactive Dip-Buyer Stress Simulator."""
    profiles: dict[str, list[dict[str, Any]]] = {}
    for sym, clist in candles_by_symbol.items():
        if not clist:
            continue
        dumps = detect_dumps(
            crypto_id=asset_ids.get(sym, 0),
            symbol=sym,
            candles=clist,
            threshold_pct=3.0,
            window_hours=1,
            recovery_windows=(6, 12, 24),
        )
        idx_by_open = {c.t_open: i for i, c in enumerate(clist)}
        rows: list[dict[str, Any]] = []
        for ev in dumps:
            # Find trough candle index to compute 24h post-entry max adverse excursion & 24h close return
            t_trough_ts = parse_iso(ev.t_trough).timestamp()
            post_24h = [
                c
                for c in clist
                if 0 < (parse_iso(c.t_close).timestamp() - t_trough_ts) / 3600.0 <= 24.5
            ]
            if len(post_24h) < 6:
                continue
            entry_mid = (ev.peak_price + ev.trough_price) / 2.0
            entry_trough = ev.close_price if ev.close_price > 0 else ev.trough_price
            if entry_mid <= 0 or entry_trough <= 0:
                continue
            min_low_24h = min(c.low for c in post_24h)
            close_24h = post_24h[min(len(post_24h) - 1, 23)].close

            rows.append(
                {
                    "t_trough": ev.t_trough,
                    "drawdown_pct": ev.drawdown_pct,
                    "peak_price": ev.peak_price,
                    "trough_price": ev.trough_price,
                    "close_price": ev.close_price,
                    "wick_ratio": round(ev.wick_ratio, 3) if ev.wick_ratio is not None else 0.0,
                    # Mid-dump knife-catch vs post-candle-close confirmation
                    "mid_entry_mae_pct": round(min(0.0, (min(ev.trough_price, min_low_24h) - entry_mid) / entry_mid * 100.0), 2),
                    "mid_entry_24h_ret_pct": round((close_24h - entry_mid) / entry_mid * 100.0, 2),
                    "close_entry_mae_pct": round(min(0.0, (min_low_24h - entry_trough) / entry_trough * 100.0), 2),
                    "close_entry_24h_ret_pct": round((close_24h - entry_trough) / entry_trough * 100.0, 2),
                    "retrace_24h_ratio": ev.recovery_by_window.get(24),
                }
            )
        if rows:
            profiles[sym] = rows
    return profiles


def compute_base_rate(
    candles_by_symbol: dict[str, list[Candle]],
    asset_ids: dict[str, int],
    config: AdjudicationConfig,
    events_with_verdicts: list[tuple[DumpEvent, VerdictResult]] | None = None,
) -> dict[str, Any]:
    """Replay dump detection + retracement across threshold X and recovery window N."""
    grid: list[BaseRateRow] = []
    events_by_thr: dict[float, list[DumpEvent]] = {}

    for x_pct in config.preset_drawdowns:
        all_events: list[DumpEvent] = []
        for sym, clist in candles_by_symbol.items():
            all_events.extend(
                detect_dumps(
                    crypto_id=asset_ids.get(sym, 0),
                    symbol=sym,
                    candles=clist,
                    threshold_pct=x_pct,
                    window_hours=config.window_hours,
                    recovery_windows=config.recovery_windows,
                )
            )
        events_by_thr[x_pct] = all_events

        for n_hours in config.recovery_windows:
            evaluated = [
                e.recovery_by_window[n_hours]
                for e in all_events
                if e.recovery_by_window.get(n_hours) is not None
            ]
            full_count = sum(1 for r in evaluated if r >= 0.99)
            pct = round(full_count / len(evaluated) * 100.0, 1) if evaluated else None
            med = round(statistics.median(evaluated) * 100.0, 1) if evaluated else None
            grid.append(
                BaseRateRow(
                    threshold_pct=x_pct,
                    recovery_hours=n_hours,
                    total_events=len(all_events),
                    evaluated_events=len(evaluated),
                    full_retrace_count=full_count,
                    full_retrace_pct=pct,
                    median_recovery_pct=med,
                )
            )

    # Prefer 24h recovery horizon for >=5% dumps when evaluated >= 5; else 6h
    primary_rows = [r for r in grid if r.threshold_pct == config.drawdown_pct]
    row_24h = next((r for r in primary_rows if r.recovery_hours == 24 and r.evaluated_events >= 5), None)
    evaluated_primary = [r for r in primary_rows if r.evaluated_events > 0]
    headline_row = row_24h or (evaluated_primary[0] if evaluated_primary else (primary_rows[0] if primary_rows else None))

    asset_count = len(candles_by_symbol)
    if headline_row and headline_row.evaluated_events > 0:
        noun = "dump" if headline_row.evaluated_events == 1 else "dumps"
        headline = (
            f"{headline_row.full_retrace_pct:.1f}% of >={headline_row.threshold_pct:.0f}% hourly {noun} "
            f"fully retraced within {headline_row.recovery_hours}h "
            f"(median {headline_row.median_recovery_pct:.1f}% recovered, n={headline_row.evaluated_events} "
            f"across {asset_count} assets)."
        )
    elif headline_row:
        noun = "dump" if headline_row.total_events == 1 else "dumps"
        headline = (
            f"{headline_row.total_events} >={headline_row.threshold_pct:.0f}% hourly {noun} detected "
            f"in current snapshot window; post-trough {headline_row.recovery_hours}h recovery still accruing."
        )
    else:
        headline = "No hourly dumps detected yet."

    # Historical price-structure comparison (lower wick >=35% vs full-body close-near-low <35%)
    primary_evs = events_by_thr.get(config.drawdown_pct, [])
    wick_24 = [
        e.recovery_by_window[24]
        for e in primary_evs
        if (e.wick_ratio or 0.0) >= 0.35 and e.recovery_by_window.get(24) is not None
    ]
    body_24 = [
        e.recovery_by_window[24]
        for e in primary_evs
        if (e.wick_ratio or 0.0) < 0.35 and e.recovery_by_window.get(24) is not None
    ]
    structure_split = {
        "wick_rebound_count": len(wick_24),
        "wick_full_retrace_24h_pct": round(sum(1 for r in wick_24 if r >= 0.99) / len(wick_24) * 100.0, 1) if wick_24 else None,
        "wick_median_recovery_24h_pct": round(statistics.median(wick_24) * 100.0, 1) if wick_24 else None,
        "sustained_body_count": len(body_24),
        "sustained_full_retrace_24h_pct": round(sum(1 for r in body_24 if r >= 0.99) / len(body_24) * 100.0, 1) if body_24 else None,
        "sustained_median_recovery_24h_pct": round(statistics.median(body_24) * 100.0, 1) if body_24 else None,
    }

    by_verdict: dict[str, dict[str, Any]] = {}
    if events_with_verdicts:
        buckets: dict[str, list[DumpEvent]] = {}
        for ev, vr in events_with_verdicts:
            buckets.setdefault(vr.verdict, []).append(ev)
        for v_name, evs in buckets.items():
            rec6 = [e.recovery_by_window.get(6) for e in evs if e.recovery_by_window.get(6) is not None]
            by_verdict[v_name] = {
                "count": len(evs),
                "evaluated_6h": len(rec6),
                "median_recovery_6h_pct": round(statistics.median(rec6) * 100.0, 1) if rec6 else None,
            }

    dip_profiles = _build_dip_stress_profiles(candles_by_symbol, asset_ids)

    return {
        "headline": headline,
        "scope_note": (
            f"Computed across {sum(len(v) for v in candles_by_symbol.values()):,} CMC v5 hourly OHLCV candles "
            f"covering {asset_count} top non-stablecoin assets (zero look-ahead)."
        ),
        "grid": [r.to_dict() for r in grid],
        "structure_split": structure_split,
        "by_verdict": by_verdict,
        "dip_profiles": dip_profiles,
    }
