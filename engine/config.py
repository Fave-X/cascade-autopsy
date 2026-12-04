"""Explicit, inspectable thresholds for Cascade Autopsy verdict rules."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class AdjudicationConfig:
    """Deterministic thresholds controlling dump detection and verdict classification.

    Every threshold is surfaced in the UI (/method) and sensitivity tables.
    """

    drawdown_pct: float = 5.0
    preset_drawdowns: tuple[float, ...] = (3.0, 5.0, 8.0)
    window_hours: int = 1
    recovery_windows: tuple[int, ...] = (6, 12, 24, 48)

    # Liquidation dominance & intensity (long_liq / window_volume_usd)
    long_liq_dominance: float = 0.65
    liq_share_leverage_flush: float = 0.015
    surge_multiplier_stress: float = 3.0

    # Open-interest corroboration (when pre- and post-event snapshots exist)
    oi_drop_confirm_pct: float = -0.5

    # Thin-book wick: bounded lower-wick rebound (close - low) / (high - low)
    wick_ratio_thin_book: float = 0.60
    recovery_1h_thin_book: float = 0.50

    # Strict temporal alignment guard -> blocks look-ahead >4.25h post-trough
    max_snapshot_staleness_hours: float = 4.25
    max_preferred_window_hours: float = 4.25


DEFAULT_CONFIG = AdjudicationConfig()
