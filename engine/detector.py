"""Deterministic dump detector and post-trough recovery calculator."""

from __future__ import annotations

from datetime import datetime, timezone

from .models import Candle, DumpEvent


def parse_iso(ts: str) -> datetime:
    if ts.endswith("Z"):
        ts = ts[:-1] + "+00:00"
    dt = datetime.fromisoformat(ts)
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def candle_wick_ratio(c: Candle) -> float | None:
    """Bounded lower-wick rebound ratio (close - low) / (high - low) in [0, 1]."""
    span = c.high - c.low
    if span <= 0:
        return None
    return max(0.0, min(1.0, (c.close - c.low) / span))


def _candle_downward_drawdown(c: Candle) -> tuple[float, float, str]:
    """Compute downward drawdown within one candle, avoiding green-rally false positives.

    CMC v5 OHLCV includes t_high and t_low. If t_high <= t_low (or missing), the
    peak occurred before the trough so peak=high. If t_low < t_high, price rallied
    after the low, so any downward drop was only open -> low.
    """
    if c.t_high and c.t_low and c.t_low < c.t_high:
        peak = c.open
        t_peak = c.t_open
    else:
        peak = c.high
        t_peak = c.t_high or c.t_open
    if peak <= 0 or c.low >= peak:
        return 0.0, peak, t_peak
    return (peak - c.low) / peak * 100.0, peak, t_peak


def _compute_recovery(
    candles: list[Candle],
    trough_idx: int,
    peak_price: float,
    trough_price: float,
    recovery_windows: tuple[int, ...],
) -> tuple[dict[int, float | None], dict[int, str]]:
    drop = peak_price - trough_price
    t_trough_dt = parse_iso(candles[trough_idx].t_low or candles[trough_idx].t_close)
    ratios: dict[int, float | None] = {}
    details: dict[int, str] = {}

    for h in recovery_windows:
        target_end = t_trough_dt.timestamp() + h * 3600
        post = [
            c for c in candles[trough_idx + 1 :]
            if parse_iso(c.t_close).timestamp() <= target_end
        ]
        if not candles[trough_idx + 1 :]:
            ratios[h] = None
            details[h] = f"pending (0h elapsed after trough; need {h}h)"
            continue

        last_elapsed_h = (
            parse_iso(candles[-1].t_close).timestamp() - t_trough_dt.timestamp()
        ) / 3600.0
        if last_elapsed_h < h - 0.5:
            ratios[h] = None
            details[h] = f"pending ({last_elapsed_h:.1f}h elapsed; need {h}h)"
            continue

        window_candles = post if post else candles[trough_idx + 1 :]
        best_high = max(c.high for c in window_candles)
        recovered = max(0.0, best_high - trough_price)
        ratio = min(1.0, recovered / drop) if drop > 0 else 0.0
        ratios[h] = round(ratio, 4)
        details[h] = (
            f"${recovered:,.2f} / ${drop:,.2f} = {ratio * 100:.1f}%"
            f" (peak rebound ${best_high:,.2f} from ${trough_price:,.2f})"
        )

    return ratios, details


def detect_dumps(
    *,
    crypto_id: int,
    symbol: str,
    candles: list[Candle],
    threshold_pct: float = 5.0,
    window_hours: int = 1,
    recovery_windows: tuple[int, ...] = (6, 12, 24),
) -> list[DumpEvent]:
    """Detect peak-to-trough dumps >= threshold_pct within window_hours and merge overlaps."""
    if not candles:
        return []

    raw_hits: list[tuple[int, int, float, float]] = []  # (start_idx, trough_idx, peak, dd_pct)
    for i in range(len(candles)):
        if window_hours == 1:
            dd_pct, peak, _ = _candle_downward_drawdown(candles[i])
            if dd_pct >= threshold_pct:
                raw_hits.append((i, i, peak, dd_pct))
        else:
            start = max(0, i - window_hours + 1)
            # Peak must occur on or before trough candle i
            peak_idx = max(range(start, i + 1), key=lambda k: candles[k].high)
            if peak_idx == i:
                dd_pct, peak, _ = _candle_downward_drawdown(candles[i])
            else:
                peak = candles[peak_idx].high
                dd_pct = ((peak - candles[i].low) / peak * 100.0) if peak > 0 else 0.0
            if dd_pct >= threshold_pct:
                raw_hits.append((peak_idx, i, peak, dd_pct))

    if not raw_hits:
        return []

    # Merge overlapping or consecutive-hour triggers into one event
    merged: list[list[tuple[int, int, float, float]]] = [[raw_hits[0]]]
    for hit in raw_hits[1:]:
        prev_trough = merged[-1][-1][1]
        if hit[0] <= prev_trough + 1:
            merged[-1].append(hit)
        else:
            merged.append([hit])

    events: list[DumpEvent] = []
    for group in merged:
        start_idx = min(h[0] for h in group)
        trough_idx = min((h[1] for h in group), key=lambda idx: candles[idx].low)
        end_idx = max(h[1] for h in group)
        peak_price = max(h[2] for h in group)
        trough_candle = candles[trough_idx]
        trough_price = trough_candle.low
        dd_pct = ((peak_price - trough_price) / peak_price * 100.0) if peak_price > 0 else 0.0

        t_start = candles[start_idx].t_open
        t_trough = trough_candle.t_low or trough_candle.t_close
        t_end = candles[end_idx].t_close

        ratios, details = _compute_recovery(
            candles, trough_idx, peak_price, trough_price, recovery_windows
        )

        # 1h immediate recovery if next candle exists
        if trough_idx + 1 < len(candles) and (peak_price - trough_price) > 0:
            next_rebound = max(0.0, candles[trough_idx + 1].close - trough_price)
            ratios.setdefault(1, round(min(1.0, next_rebound / (peak_price - trough_price)), 4))

        stamp_tag = t_trough.replace(":", "").replace("-", "").split(".")[0]
        event_id = f"{symbol}_{stamp_tag}"
        ctx_start = max(0, start_idx - 3)
        ctx_end = min(len(candles), end_idx + 7)

        events.append(
            DumpEvent(
                event_id=event_id,
                crypto_id=crypto_id,
                symbol=symbol,
                t_start=t_start,
                t_trough=t_trough,
                t_end=t_end,
                peak_price=float(f"{peak_price:.10g}"),
                trough_price=float(f"{trough_price:.10g}"),
                close_price=float(f"{candles[end_idx].close:.10g}"),
                drawdown_pct=round(dd_pct, 2),
                window_hours=window_hours,
                volume_24h_at_trough=trough_candle.volume_24h,
                wick_ratio=candle_wick_ratio(trough_candle),
                recovery_by_window=ratios,
                recovery_fraction_detail=details,
                candles=list(candles[ctx_start:ctx_end]),
            )
        )

    return events
