"""Unit tests for deterministic 4-verdict adjudication and base-rate logic."""

from __future__ import annotations

import unittest

from engine.adjudicator import adjudicate
from engine.base_rate import compute_base_rate
from engine.config import DEFAULT_CONFIG
from engine.models import Candle, DumpEvent, EventFeatures


def _base_event(symbol: str = "BTC", wick: float | None = 0.2) -> DumpEvent:
    return DumpEvent(
        event_id=f"{symbol}_test",
        crypto_id=1,
        symbol=symbol,
        t_start="2026-12-03T09:00:00.000Z",
        t_trough="2026-12-03T09:40:00.000Z",
        t_end="2026-12-03T09:59:59.999Z",
        peak_price=60000.0,
        trough_price=55000.0,
        close_price=56000.0,
        drawdown_pct=8.33,
        window_hours=1,
        volume_24h_at_trough=48_000_000_000.0,
        wick_ratio=wick,
        recovery_by_window={1: 0.25, 6: 0.9},
        recovery_fraction_detail={6: "$4,500.00 / $5,000.00 = 90.0%"},
        candles=[],
    )


class AdjudicatorTests(unittest.TestCase):
    def test_leverage_flush_verdict(self) -> None:
        ev = _base_event()
        feats = EventFeatures(
            snapshot_captured_at="2026-12-03T10:07:00Z",
            snapshot_lag_hours=0.45,
            liq_window_used="1h",
            long_liq_usd=150_000_000.0,
            short_liq_usd=10_000_000.0,
            total_liq_usd=160_000_000.0,
            long_share=0.9375,
            liq_share_of_vol=0.075,
            total_open_interest=80_000_000_000.0,
            oi_change_pct=-4.2,
            funding_rate=-0.0001,
            index_basis=0.0002,
            wick_ratio=0.2,
            recovery_1h=0.25,
            receipt_ids=["snap1:liquidations_crypto", "snap1:derivs_pairs_BTC"],
        )
        res = adjudicate(ev, feats, DEFAULT_CONFIG, candle_receipt_id="snap1:ohlcv_1h_BTC")
        self.assertEqual(res.verdict, "LEVERAGE FLUSH")
        self.assertGreaterEqual(len(res.evidence_rows), 3)
        self.assertIn("snap1:liquidations_crypto", res.receipt_ids)

    def test_thin_book_wick_verdict(self) -> None:
        ev = _base_event(wick=0.82)
        feats = EventFeatures(
            snapshot_captured_at="2026-12-03T10:07:00Z",
            snapshot_lag_hours=0.45,
            liq_window_used="1h",
            long_liq_usd=1_000_000.0,
            short_liq_usd=800_000.0,
            total_liq_usd=1_800_000.0,
            long_share=0.555,
            liq_share_of_vol=0.0005,
            total_open_interest=5_000_000_000.0,
            oi_change_pct=None,
            funding_rate=0.0001,
            index_basis=0.0,
            wick_ratio=0.82,
            recovery_1h=0.75,
            receipt_ids=["r1"],
        )
        res = adjudicate(ev, feats, DEFAULT_CONFIG)
        self.assertEqual(res.verdict, "THIN-BOOK WICK")

    def test_spot_led_selling_verdict(self) -> None:
        ev = _base_event(wick=0.15)
        feats = EventFeatures(
            snapshot_captured_at="2026-12-03T10:07:00Z",
            snapshot_lag_hours=0.45,
            liq_window_used="1h",
            long_liq_usd=4_000_000.0,
            short_liq_usd=2_000_000.0,
            total_liq_usd=6_000_000.0,
            long_share=0.6667,
            liq_share_of_vol=0.002,
            total_open_interest=10_000_000_000.0,
            oi_change_pct=None,
            funding_rate=0.00005,
            index_basis=0.0,
            wick_ratio=0.15,
            recovery_1h=0.1,
            receipt_ids=["r1"],
        )
        res = adjudicate(ev, feats, DEFAULT_CONFIG)
        self.assertEqual(res.verdict, "SPOT-LED SELLING")

    def test_incomplete_when_liquidations_missing(self) -> None:
        ev = _base_event(symbol="LEO")
        feats = EventFeatures(
            snapshot_captured_at="2026-12-03T10:07:00Z",
            snapshot_lag_hours=0.45,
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
            wick_ratio=0.1,
            recovery_1h=0.0,
            missing_reasons=["CMC liquidations feed returned no row for LEO"],
        )
        res = adjudicate(ev, feats, DEFAULT_CONFIG, candle_receipt_id="c1")
        self.assertEqual(res.verdict, "INCOMPLETE")
        self.assertIn("LEO", res.headline)

    def test_base_rate_empty_dataset(self) -> None:
        br = compute_base_rate({"BTC": [Candle("2026-12-03T00:00:00Z", "2026-12-03T00:59:59Z", 100, 100, 99, 100, 1e9, 1e11)]}, {"BTC": 1}, DEFAULT_CONFIG)
        self.assertIn("0 >=", br["headline"])


if __name__ == "__main__":
    unittest.main()
