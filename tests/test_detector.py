"""Unit tests for dump detection, rally-candle exclusion, merging, and recovery."""

from __future__ import annotations

import unittest
from datetime import datetime, timedelta, timezone

from engine.detector import candle_wick_ratio, detect_dumps
from engine.models import Candle


def _mk_candle(
    hour_offset: int,
    o: float,
    h: float,
    l: float,
    c: float,
    vol: float = 1_000_000_000.0,
    t_high_min: int = 10,
    t_low_min: int = 50,
) -> Candle:
    base = datetime(2026, 12, 3, 0, 0, tzinfo=timezone.utc) + timedelta(hours=hour_offset)
    return Candle(
        t_open=base.strftime("%Y-%m-%dT%H:00:00.000Z"),
        t_close=base.strftime("%Y-%m-%dT%H:59:59.999Z"),
        t_high=base.replace(minute=t_high_min).strftime("%Y-%m-%dT%H:%M:00.000Z"),
        t_low=base.replace(minute=t_low_min).strftime("%Y-%m-%dT%H:%M:00.000Z"),
        open=o,
        high=h,
        low=l,
        close=c,
        volume_24h=vol,
        market_cap=100_000_000_000.0,
    )


class DetectorTests(unittest.TestCase):
    def test_quiet_market_returns_empty(self) -> None:
        candles = [_mk_candle(i, 100.0, 101.0, 99.0, 100.5) for i in range(12)]
        self.assertEqual(detect_dumps(crypto_id=1, symbol="BTC", candles=candles), [])

    def test_green_rally_candle_is_not_flagged_as_dump(self) -> None:
        # Low happened at minute 5, then rallied 8% to high at minute 55 -> not a crash
        c = _mk_candle(0, o=100.0, h=108.5, l=99.8, c=108.0, t_high_min=55, t_low_min=5)
        self.assertEqual(detect_dumps(crypto_id=1, symbol="ZEC", candles=[c], threshold_pct=5.0), [])

    def test_consecutive_dump_candles_merge_and_compute_recovery(self) -> None:
        candles = [
            _mk_candle(0, 100.0, 100.0, 94.0, 95.0),   # -6% dump
            _mk_candle(1, 95.0, 95.5, 90.0, 91.0),     # continuation (-5.8% from 95.5) -> merged
            _mk_candle(2, 91.0, 93.0, 90.5, 92.5),
            _mk_candle(3, 92.5, 96.0, 92.0, 95.0),
            _mk_candle(4, 95.0, 98.0, 94.5, 97.0),
            _mk_candle(5, 97.0, 99.0, 96.0, 98.5),
            _mk_candle(6, 98.5, 100.0, 98.0, 99.5),
            _mk_candle(7, 99.5, 101.0, 99.0, 100.5),
        ]
        events = detect_dumps(
            crypto_id=1, symbol="BTC", candles=candles, threshold_pct=5.0, recovery_windows=(6, 12)
        )
        self.assertEqual(len(events), 1)
        ev = events[0]
        self.assertEqual(ev.peak_price, 100.0)
        self.assertEqual(ev.trough_price, 90.0)
        self.assertAlmostEqual(ev.drawdown_pct, 10.0, places=2)
        self.assertEqual(ev.recovery_by_window[6], 1.0)
        self.assertIsNone(ev.recovery_by_window[12])
        self.assertIn("pending", ev.recovery_fraction_detail[12])

    def test_wick_ratio_bounded_in_unit_interval(self) -> None:
        wick = _mk_candle(0, 100.0, 100.0, 90.0, 98.0)
        self.assertAlmostEqual(candle_wick_ratio(wick), 0.8, places=4)
        flat = _mk_candle(0, 100.0, 100.0, 100.0, 100.0)
        self.assertIsNone(candle_wick_ratio(flat))


if __name__ == "__main__":
    unittest.main()
