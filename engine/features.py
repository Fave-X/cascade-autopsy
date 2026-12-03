"""Feature extraction aligning dump events with nearest CMC derivatives snapshots."""

from __future__ import annotations

from .config import AdjudicationConfig
from .detector import parse_iso
from .models import DumpEvent, EventFeatures, SnapshotRecord


def _pick_snapshot(
    event: DumpEvent,
    snapshots: list[SnapshotRecord],
    max_staleness_hours: float,
) -> tuple[SnapshotRecord | None, float | None, SnapshotRecord | None]:
    """Select the best snapshot covering the trough (preferring post-trough within 24h) and optional pre-event snapshot."""
    t_trough = parse_iso(event.t_trough).timestamp()
    t_start = parse_iso(event.t_start).timestamp()

    post_candidates: list[tuple[float, SnapshotRecord]] = []
    any_candidates: list[tuple[float, SnapshotRecord]] = []
    pre_candidates: list[tuple[float, SnapshotRecord]] = []

    for snap in snapshots:
        ts = parse_iso(snap.captured_at).timestamp()
        lag_h = (ts - t_trough) / 3600.0
        if abs(lag_h) <= max_staleness_hours:
            any_candidates.append((abs(lag_h), snap))
            if lag_h >= -0.25:
                post_candidates.append((lag_h, snap))
        if ts <= t_start:
            pre_candidates.append(((t_start - ts) / 3600.0, snap))

    chosen: SnapshotRecord | None = None
    lag_hours: float | None = None
    if post_candidates:
        post_candidates.sort(key=lambda x: x[0])
        chosen = post_candidates[0][1]
        lag_hours = (parse_iso(chosen.captured_at).timestamp() - t_trough) / 3600.0
    elif any_candidates:
        any_candidates.sort(key=lambda x: x[0])
        chosen = any_candidates[0][1]
        lag_hours = (parse_iso(chosen.captured_at).timestamp() - t_trough) / 3600.0

    pre_snap: SnapshotRecord | None = None
    if pre_candidates:
        pre_candidates.sort(key=lambda x: x[0])
        if pre_candidates[0][0] <= max_staleness_hours:
            pre_snap = pre_candidates[0][1]

    return chosen, lag_hours, pre_snap


def extract_features(
    event: DumpEvent,
    snapshots: list[SnapshotRecord],
    config: AdjudicationConfig,
) -> EventFeatures:
    """Join a DumpEvent with liquidations, OI, funding, and basis from bracketing snapshots."""
    missing: list[str] = []
    receipt_ids: list[str] = []

    snap, lag_hours, pre_snap = _pick_snapshot(
        event, snapshots, config.max_snapshot_staleness_hours
    )
    if snap is None:
        missing.append(
            f"No snapshot within {config.max_snapshot_staleness_hours:.0f}h of trough {event.t_trough}"
        )
        return EventFeatures(
            snapshot_captured_at=None,
            snapshot_lag_hours=None,
            liq_window_used=None,
            long_liq_usd=None,
            short_liq_usd=None,
            total_liq_usd=None,
            long_share=None,
            liq_share_of_vol=None,
            total_open_interest=None,
            oi_change_pct=None,
            funding_rate=None,
            index_basis=None,
            wick_ratio=event.wick_ratio,
            recovery_1h=event.recovery_by_window.get(1),
            receipt_ids=receipt_ids,
            missing_reasons=missing,
        )

    liq = snap.liquidations.get(event.symbol)
    deriv = snap.derivs.get(event.symbol)

    long_liq: float | None = None
    short_liq: float | None = None
    total_liq: float | None = None
    long_share: float | None = None
    liq_share_of_vol: float | None = None
    liq_window: str | None = None

    if liq is None:
        missing.append(f"CMC liquidations feed returned no row for {event.symbol}")
    else:
        receipt_ids.append(liq.receipt_id)
        # Pick tightest liquidation window (1h / 4h / 24h) covering the trough
        lag_abs = max(0.0, lag_hours or 0.0)
        if lag_abs <= 1.25 and event.window_hours <= 1:
            liq_window = "1h"
            long_liq, short_liq, total_liq, win_h = liq.long_1h, liq.short_1h, liq.total_1h, 1.0
        elif lag_abs <= 4.25:
            liq_window = "4h"
            long_liq, short_liq, total_liq, win_h = liq.long_4h, liq.short_4h, liq.total_4h, 4.0
        else:
            liq_window = "24h"
            long_liq, short_liq, total_liq, win_h = liq.long_24h, liq.short_24h, liq.total_24h, 24.0

        if total_liq > 0:
            long_share = long_liq / total_liq
        if event.volume_24h_at_trough > 0:
            window_vol = (event.volume_24h_at_trough / 24.0) * win_h
            liq_share_of_vol = long_liq / window_vol if window_vol > 0 else None

    total_oi: float | None = None
    oi_change_pct: float | None = None
    funding_rate: float | None = None
    index_basis: float | None = None

    if deriv is not None:
        receipt_ids.append(deriv.receipt_id)
        total_oi = deriv.total_open_interest
        funding_rate = deriv.volume_weighted_funding
        index_basis = deriv.median_index_basis
        if pre_snap is not None and event.symbol in pre_snap.derivs:
            pre_oi = pre_snap.derivs[event.symbol].total_open_interest
            if pre_oi > 0:
                oi_change_pct = (total_oi - pre_oi) / pre_oi * 100.0
    else:
        missing.append(f"No derivatives market-pair data for {event.symbol}")

    return EventFeatures(
        snapshot_captured_at=snap.captured_at,
        snapshot_lag_hours=round(lag_hours, 2) if lag_hours is not None else None,
        liq_window_used=liq_window,
        long_liq_usd=round(long_liq, 2) if long_liq is not None else None,
        short_liq_usd=round(short_liq, 2) if short_liq is not None else None,
        total_liq_usd=round(total_liq, 2) if total_liq is not None else None,
        long_share=round(long_share, 4) if long_share is not None else None,
        liq_share_of_vol=round(liq_share_of_vol, 4) if liq_share_of_vol is not None else None,
        total_open_interest=round(total_oi, 2) if total_oi is not None else None,
        oi_change_pct=round(oi_change_pct, 2) if oi_change_pct is not None else None,
        funding_rate=funding_rate,
        index_basis=index_basis,
        wick_ratio=round(event.wick_ratio, 4) if event.wick_ratio is not None else None,
        recovery_1h=event.recovery_by_window.get(1),
        receipt_ids=list(dict.fromkeys(receipt_ids)),
        missing_reasons=missing,
    )
