"""Historical OHLCV retracement base-rate study + sensitivity grid."""

from __future__ import annotations

import statistics
from typing import Any

from .config import AdjudicationConfig
from .detector import detect_dumps
from .models import BaseRateRow, Candle, DumpEvent, VerdictResult


def compute_base_rate(
    candles_by_symbol: dict[str, list[Candle]],
    asset_ids: dict[str, int],
    config: AdjudicationConfig,
    events_with_verdicts: list[tuple[DumpEvent, VerdictResult]] | None = None,
) -> dict[str, Any]:
    """Replay dump detection + retracement across threshold X and recovery window N."""
    grid: list[BaseRateRow] = []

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

    # Pick primary headline row (default threshold 5%, shortest evaluated recovery window)
    primary_rows = [r for r in grid if r.threshold_pct == config.drawdown_pct]
    evaluated_primary = [r for r in primary_rows if r.evaluated_events > 0]
    headline_row = evaluated_primary[0] if evaluated_primary else (primary_rows[0] if primary_rows else None)

    if headline_row and headline_row.evaluated_events > 0:
        headline = (
            f"{headline_row.full_retrace_pct:.1f}% of >={headline_row.threshold_pct:.0f}% hourly dumps "
            f"fully retraced within {headline_row.recovery_hours}h "
            f"(median {headline_row.median_recovery_pct:.1f}% recovered, n={headline_row.evaluated_events}; "
            f"{headline_row.total_events} total detected)."
        )
    elif headline_row:
        headline = (
            f"{headline_row.total_events} >={headline_row.threshold_pct:.0f}% hourly dumps detected "
            f"in current snapshot window; post-trough {headline_row.recovery_hours}h recovery still accruing."
        )
    else:
        headline = "No hourly dumps detected yet."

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

    return {
        "headline": headline,
        "scope_note": (
            "Computed across all loaded CMC hourly OHLCV candles. "
            "Expandable automatically once Startup historical backfill lands."
        ),
        "grid": [r.to_dict() for r in grid],
        "by_verdict": by_verdict,
    }
