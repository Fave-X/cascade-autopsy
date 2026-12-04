"""Feature extraction with strict temporal alignment (no look-ahead contamination)."""

from __future__ import annotations

from .config import AdjudicationConfig
from .detector import parse_iso
from .models import DumpEvent, EventFeatures, SnapshotRecord


def _pick_aligned_snapshot(
    event: DumpEvent,
    snapshots: list[SnapshotRecord],
    max_aligned_lag_hours: float,
) -> tuple[SnapshotRecord | None, float | None, SnapshotRecord | None, float | None]:
    """Select the earliest post-trough snapshot within max_aligned_lag_hours.

    Returns (aligned_snap, lag_hours, pre_snap, nearest_unaligned_lag_hours).
    Snapshots captured > max_aligned_lag_hours after trough are rejected to prevent
    24h rolling-window look-ahead bias from subsequent crashes.
    """
    t_trough = parse_iso(event.t_trough).timestamp()
    t_start = parse_iso(event.t_start).timestamp()

    aligned: list[tuple[float, SnapshotRecord]] = []
    late_post: list[float] = []
    pre_candidates: list[tuple[float, SnapshotRecord]] = []

    for snap in snapshots:
        ts = parse_iso(snap.captured_at).timestamp()
        lag_h = (ts - t_trough) / 3600.0
        if 0.0 <= lag_h <= max_aligned_lag_hours:
            aligned.append((lag_h, snap))
        elif lag_h > max_aligned_lag_hours:
            late_post.append(lag_h)
        if ts <= t_start:
            pre_gap = (t_start - ts) / 3600.0
            if pre_gap <= 6.0:
                pre_candidates.append((pre_gap, snap))

    chosen: SnapshotRecord | None = None
    lag_hours: float | None = None
    if aligned:
        aligned.sort(key=lambda x: x[0])
        chosen = aligned[0][1]
        lag_hours = (parse_iso(chosen.captured_at).timestamp() - t_trough) / 3600.0

    pre_snap: SnapshotRecord | None = None
    if pre_candidates:
        pre_candidates.sort(key=lambda x: x[0])
        pre_snap = pre_candidates[0][1]

    nearest_late = min(late_post) if late_post else None
    return chosen, lag_hours, pre_snap, nearest_late


def extract_features(
    event: DumpEvent,
    snapshots: list[SnapshotRecord],
    config: AdjudicationConfig,
) -> EventFeatures:
    """Join a DumpEvent with strictly time-aligned liquidations, OI, funding, and basis."""
    missing: list[str] = []
    receipt_ids: list[str] = []

    snap, lag_hours, pre_snap, nearest_late = _pick_aligned_snapshot(
        event, snapshots, config.max_snapshot_staleness_hours
    )
    if snap is None:
        if nearest_late is not None and nearest_late <= 24.0:
            conf = "LOOKAHEAD_BLOCKED"
            missing.append(
                f"Look-ahead guard: earliest snapshot was +{nearest_late:.1f}h after trough "
                f"(exceeds {config.max_snapshot_staleness_hours:.2g}h alignment cap; 24h window would include later moves)"
            )
        else:
            conf = "UNATTRIBUTED"
            missing.append(
                f"Historical price-only window: no live derivatives snapshot near {event.t_trough[:10]}"
            )
        return EventFeatures(
            snapshot_captured_at=None,
            snapshot_lag_hours=round(nearest_late, 2) if nearest_late is not None else None,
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
            wick_ratio=round(event.wick_ratio, 4) if event.wick_ratio is not None else None,
            recovery_1h=event.recovery_by_window.get(1),
            receipt_ids=receipt_ids,
            missing_reasons=missing,
            attribution_confidence=conf,
            liq_share_3x_surge=None,
            oi_corroboration="NO_PRE_SNAPSHOT",
        )

    liq = snap.liquidations.get(event.symbol)
    deriv = snap.derivs.get(event.symbol)

    long_liq: float | None = None
    short_liq: float | None = None
    total_liq: float | None = None
    long_share: float | None = None
    liq_share_of_vol: float | None = None
    liq_share_3x: float | None = None
    liq_window: str | None = None
    conf = "UNATTRIBUTED"

    if liq is None:
        missing.append(f"CMC liquidations feed returned no row for {event.symbol}")
    else:
        receipt_ids.append(liq.receipt_id)
        lag_abs = max(0.0, lag_hours or 0.0)
        if lag_abs <= 1.25 and event.window_hours <= 1:
            liq_window = "1h"
            conf = "ALIGNED_1H"
            long_liq, short_liq, total_liq, win_h = liq.long_1h, liq.short_1h, liq.total_1h, 1.0
        else:
            liq_window = "4h"
            conf = "ALIGNED_4H"
            long_liq, short_liq, total_liq, win_h = liq.long_4h, liq.short_4h, liq.total_4h, 4.0

        if total_liq > 0:
            long_share = long_liq / total_liq
        if event.volume_24h_at_trough > 0:
            window_vol = (event.volume_24h_at_trough / 24.0) * win_h
            if window_vol > 0:
                liq_share_of_vol = long_liq / window_vol
                liq_share_3x = liq_share_of_vol / config.surge_multiplier_stress

    total_oi: float | None = None
    oi_change_pct: float | None = None
    funding_rate: float | None = None
    index_basis: float | None = None
    oi_corr = "NO_PRE_SNAPSHOT"

    if deriv is not None:
        receipt_ids.append(deriv.receipt_id)
        total_oi = deriv.total_open_interest
        funding_rate = deriv.volume_weighted_funding
        index_basis = deriv.median_index_basis
        if pre_snap is not None and event.symbol in pre_snap.derivs:
            pre_oi = pre_snap.derivs[event.symbol].total_open_interest
            if pre_oi > 0:
                oi_change_pct = (total_oi - pre_oi) / pre_oi * 100.0
                if oi_change_pct <= config.oi_drop_confirm_pct:
                    oi_corr = "CONFIRMED_DELEVERAGING"
                elif oi_change_pct >= 0.5:
                    oi_corr = "OI_EXPANDED"
                else:
                    oi_corr = "FLAT_OI"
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
        attribution_confidence=conf,
        liq_share_3x_surge=round(liq_share_3x, 4) if liq_share_3x is not None else None,
        oi_corroboration=oi_corr,
    )
