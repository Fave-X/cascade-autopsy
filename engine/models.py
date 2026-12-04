"""Typed domain models for Cascade Autopsy."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any


@dataclass(frozen=True)
class Candle:
    t_open: str
    t_close: str
    open: float
    high: float
    low: float
    close: float
    volume_24h: float
    market_cap: float
    t_high: str = ""
    t_low: str = ""

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class Receipt:
    receipt_id: str
    endpoint: str
    params: dict[str, Any]
    captured_at: str
    credit_count: int
    sha256: str
    source_file: str
    curl: str

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class AssetLiquidation:
    crypto_id: int
    symbol: str
    captured_at: str
    total_1h: float
    long_1h: float
    short_1h: float
    total_4h: float
    long_4h: float
    short_4h: float
    total_24h: float
    long_24h: float
    short_24h: float
    receipt_id: str


@dataclass(frozen=True)
class ExchangeLiquidation:
    exchange_id: int
    name: str
    slug: str
    captured_at: str
    total_1h: float
    long_1h: float
    short_1h: float
    total_4h: float
    long_4h: float
    short_4h: float
    total_24h: float
    long_24h: float
    short_24h: float
    receipt_id: str
    reported_oi_usd: float | None = None
    anomaly_flag: str | None = None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class VenuePairSummary:
    exchange_name: str
    market_pair_symbol: str
    open_interest: float
    volume_24h: float
    funding_rate: float | None
    index_basis: float | None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class AssetDerivsSummary:
    crypto_id: int
    symbol: str
    captured_at: str
    pair_count: int
    total_open_interest: float
    volume_weighted_funding: float | None
    median_index_basis: float | None
    top_venue: str | None
    receipt_id: str
    top_venues: list[VenuePairSummary] = field(default_factory=list)


@dataclass(frozen=True)
class SnapshotRecord:
    captured_at: str
    source_file: str
    credits_used: int
    liquidations: dict[str, AssetLiquidation]
    derivs: dict[str, AssetDerivsSummary]
    candles_by_symbol: dict[str, list[Candle]]
    receipts: dict[str, Receipt]
    exchange_liquidations: list[ExchangeLiquidation] = field(default_factory=list)
    derivs_exchange_oi: dict[str, float] = field(default_factory=dict)


@dataclass(frozen=True)
class DumpEvent:
    event_id: str
    crypto_id: int
    symbol: str
    t_start: str
    t_trough: str
    t_end: str
    peak_price: float
    trough_price: float
    close_price: float
    drawdown_pct: float
    window_hours: int
    volume_24h_at_trough: float
    wick_ratio: float | None
    recovery_by_window: dict[int, float | None]
    recovery_fraction_detail: dict[int, str]
    candles: list[Candle] = field(default_factory=list)


@dataclass(frozen=True)
class EventFeatures:
    snapshot_captured_at: str | None
    snapshot_lag_hours: float | None
    liq_window_used: str | None  # "1h", "4h"
    long_liq_usd: float | None
    short_liq_usd: float | None
    total_liq_usd: float | None
    long_share: float | None
    liq_share_of_vol: float | None
    total_open_interest: float | None
    oi_change_pct: float | None
    funding_rate: float | None
    index_basis: float | None
    wick_ratio: float | None
    recovery_1h: float | None
    receipt_ids: list[str] = field(default_factory=list)
    missing_reasons: list[str] = field(default_factory=list)
    attribution_confidence: str = "UNATTRIBUTED"
    liq_share_3x_surge: float | None = None
    oi_corroboration: str = "NO_PRE_SNAPSHOT"

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class EvidenceRow:
    metric: str
    value: str
    interpretation: str
    receipt_id: str

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class VerdictResult:
    event_id: str
    verdict: str  # LEVERAGE FLUSH | SPOT-LED SELLING | THIN-BOOK WICK | INCOMPLETE
    rule_triggered: str
    headline: str
    evidence_rows: list[EvidenceRow]
    receipt_ids: list[str]
    confidence: str = "UNATTRIBUTED"
    oi_corroboration: str = "NO_PRE_SNAPSHOT"
    surge_bound_note: str = ""

    def to_dict(self) -> dict[str, Any]:
        return {
            "event_id": self.event_id,
            "verdict": self.verdict,
            "rule_triggered": self.rule_triggered,
            "headline": self.headline,
            "confidence": self.confidence,
            "oi_corroboration": self.oi_corroboration,
            "surge_bound_note": self.surge_bound_note,
            "evidence_rows": [r.to_dict() for r in self.evidence_rows],
            "receipt_ids": list(self.receipt_ids),
        }


@dataclass(frozen=True)
class BaseRateRow:
    threshold_pct: float
    recovery_hours: int
    total_events: int
    evaluated_events: int
    full_retrace_count: int
    full_retrace_pct: float | None
    median_recovery_pct: float | None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)
