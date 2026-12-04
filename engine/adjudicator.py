"""Deterministic crash adjudicator: verdicts + alignment confidence + surge bounds."""

from __future__ import annotations

from .config import AdjudicationConfig
from .models import DumpEvent, EventFeatures, EvidenceRow, VerdictResult


def _fmt_usd(val: float | None) -> str:
    if val is None:
        return "n/a"
    if abs(val) >= 1e9:
        return f"${val / 1e9:,.2f}B"
    if abs(val) >= 1e6:
        return f"${val / 1e6:,.2f}M"
    if abs(val) >= 1e3:
        return f"${val / 1e3:,.1f}K"
    return f"${val:,.2f}"


def adjudicate(
    event: DumpEvent,
    features: EventFeatures,
    config: AdjudicationConfig,
    candle_receipt_id: str = "",
) -> VerdictResult:
    """Classify a dump event deterministically into one of four explicit verdicts."""
    evidence: list[EvidenceRow] = []
    liq_rid = features.receipt_ids[0] if features.receipt_ids else candle_receipt_id
    deriv_rid = features.receipt_ids[1] if len(features.receipt_ids) > 1 else liq_rid

    # 1. Data completeness & temporal alignment guard (never guess or allow >4.25h look-ahead)
    if (
        features.long_liq_usd is None
        or features.long_share is None
        or features.liq_share_of_vol is None
    ):
        reason = "; ".join(features.missing_reasons) or "Required liquidation/volume data missing"
        evidence.append(
            EvidenceRow(
                metric="Drawdown",
                value=f"-{event.drawdown_pct:.2f}% (${event.peak_price:,.2f} -> ${event.trough_price:,.2f})",
                interpretation="Price drop verified in CMC v5 hourly OHLCV (t_high <= t_low)",
                receipt_id=candle_receipt_id,
            )
        )
        evidence.append(
            EvidenceRow(
                metric="Attribution Status",
                value=features.attribution_confidence or "INCOMPLETE",
                interpretation=reason,
                receipt_id=liq_rid,
            )
        )
        rec_24 = event.recovery_fraction_detail.get(24) or event.recovery_fraction_detail.get(6) or "pending"
        evidence.append(
            EvidenceRow(
                metric="Post-Trough Recovery",
                value=rec_24,
                interpretation="Measured purely from CMC hourly OHLCV (zero look-ahead)",
                receipt_id=candle_receipt_id,
            )
        )
        return VerdictResult(
            event_id=event.event_id,
            verdict="INCOMPLETE",
            rule_triggered="missing_or_unaligned_liquidations",
            headline=f"{event.symbol} -{event.drawdown_pct:.1f}% drop unattributed in live derivatives: {reason}.",
            evidence_rows=evidence,
            receipt_ids=list(dict.fromkeys([r for r in [candle_receipt_id, *features.receipt_ids] if r])),
            confidence=features.attribution_confidence,
            oi_corroboration=features.oi_corroboration,
            surge_bound_note="",
        )

    win = features.liq_window_used or "4h"
    lag_note = f"{features.snapshot_lag_hours:+.2f}h lag" if features.snapshot_lag_hours is not None else "aligned"
    long_pct = features.long_share * 100.0
    liq_vol_pct = features.liq_share_of_vol * 100.0
    surge_pct = (
        features.liq_share_3x_surge * 100.0
        if features.liq_share_3x_surge is not None
        else liq_vol_pct / config.surge_multiplier_stress
    )
    gate_pct = config.liq_share_leverage_flush * 100.0
    surge_robust = surge_pct >= gate_pct
    surge_bound_note = (
        f"Avg-vol ratio {liq_vol_pct:.2f}%; conservative 3x crash-volume surge lower bound = {surge_pct:.2f}% "
        f"({'passes' if surge_robust else 'below'} {gate_pct:.2f}% flush gate — "
        f"{'SURGE-ROBUST' if surge_robust else 'VOLUME-SENSITIVE'})."
    )

    # 2. Deterministic rule hierarchy
    if (
        features.long_share >= config.long_liq_dominance
        and features.liq_share_of_vol >= config.liq_share_leverage_flush
    ):
        verdict = "LEVERAGE FLUSH"
        rule = (
            f"long_share ({long_pct:.1f}% >= {config.long_liq_dominance * 100:.0f}%) "
            f"AND liq_vol_share ({liq_vol_pct:.2f}% >= {gate_pct:.2f}%) [{features.attribution_confidence}, {lag_note}]"
        )
        headline = (
            f"Forced long cascade ({win}, {lag_note}): {_fmt_usd(features.long_liq_usd)} long liquidations "
            f"({long_pct:.1f}% longs; {liq_vol_pct:.2f}% avg-vol / {surge_pct:.2f}% at 3x vol surge)."
        )
    elif (
        features.wick_ratio is not None
        and features.wick_ratio >= config.wick_ratio_thin_book
        and (features.recovery_1h is None or features.recovery_1h >= config.recovery_1h_thin_book)
    ):
        verdict = "THIN-BOOK WICK"
        rule = (
            f"wick_ratio ({features.wick_ratio * 100:.0f}% >= {config.wick_ratio_thin_book * 100:.0f}%) "
            f"with low liquidation share ({liq_vol_pct:.2f}%)"
        )
        headline = (
            f"Liquidity air-pocket ({win}, {lag_note}): {features.wick_ratio * 100:.0f}% of the drop snapped back "
            f"inside the candle without heavy liquidation clustering."
        )
    else:
        verdict = "SPOT-LED SELLING"
        rule = (
            f"liq_vol_share ({liq_vol_pct:.2f}% < {gate_pct:.2f}%) "
            f"or balanced/low long dominance ({long_pct:.1f}%) [{features.attribution_confidence}, {lag_note}]"
        )
        headline = (
            f"Voluntary/spot-driven selloff ({win}, {lag_note}): long liquidations were {liq_vol_pct:.2f}% "
            f"of avg volume ({surge_pct:.2f}% at 3x surge) without a thin-book snapback."
        )

    evidence.append(
        EvidenceRow(
            metric=f"Long Liquidations ({win}, {lag_note})",
            value=f"{_fmt_usd(features.long_liq_usd)} / {_fmt_usd(features.total_liq_usd)} ({long_pct:.1f}% longs)",
            interpretation=(
                f"[{features.attribution_confidence}] Longs absorbed forced closures"
                if features.long_share >= config.long_liq_dominance
                else f"[{features.attribution_confidence}] Liquidations not one-sided toward longs"
            ),
            receipt_id=liq_rid,
        )
    )
    evidence.append(
        EvidenceRow(
            metric=f"Liq / Volume ({win} + 3x Surge Bound)",
            value=f"{liq_vol_pct:.2f}% avg-vol · {surge_pct:.2f}% at 3x surge",
            interpretation=surge_bound_note,
            receipt_id=liq_rid,
        )
    )

    if features.total_open_interest is not None:
        oi_str = _fmt_usd(features.total_open_interest)
        if features.oi_change_pct is not None:
            oi_str += f" ({features.oi_change_pct:+.2f}% ΔOI · {features.oi_corroboration})"
        else:
            oi_str += f" ({features.oi_corroboration})"
        fr_str = (
            f", funding {features.funding_rate * 100:+.4f}%"
            if features.funding_rate is not None
            else ""
        )
        evidence.append(
            EvidenceRow(
                metric="Perps OI Corroboration & Funding",
                value=f"{oi_str}{fr_str}",
                interpretation="Cross-venue perpetual OI & volume-weighted funding rate",
                receipt_id=deriv_rid,
            )
        )

    rec_6h = event.recovery_fraction_detail.get(6) or "pending"
    wick_str = f"{features.wick_ratio * 100:.0f}%" if features.wick_ratio is not None else "n/a"
    evidence.append(
        EvidenceRow(
            metric="6h Recovery / Wick",
            value=f"{rec_6h} | wick {wick_str}",
            interpretation="Post-trough retracement division and intrabar rebound ratio",
            receipt_id=candle_receipt_id or liq_rid,
        )
    )

    all_rids = list(dict.fromkeys([r for r in [candle_receipt_id, *features.receipt_ids] if r]))
    return VerdictResult(
        event_id=event.event_id,
        verdict=verdict,
        rule_triggered=rule,
        headline=headline,
        evidence_rows=evidence,
        receipt_ids=all_rids,
        confidence=features.attribution_confidence,
        oi_corroboration=features.oi_corroboration,
        surge_bound_note=surge_bound_note,
    )
