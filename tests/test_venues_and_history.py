"""Tests for exchange liquidations, per-asset top venues, venues.json, and history collector."""

from __future__ import annotations

import json
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

from build_site_data import ROOT, build_all
from collector.history import chunk_time_windows, is_startup_tier
from engine.loader import load_snapshot_file


class VenuesAndHistoryTests(unittest.TestCase):
    def test_snapshot_parses_exchange_liquidations_and_top_venues(self) -> None:
        snap = load_snapshot_file(
            ROOT / "data" / "snapshots" / "20261203T144722Z.json", root=ROOT
        )
        self.assertGreaterEqual(len(snap.exchange_liquidations), 5)
        totals = [e.total_24h for e in snap.exchange_liquidations]
        self.assertEqual(totals, sorted(totals, reverse=True))
        btc_deriv = snap.derivs.get("BTC")
        self.assertIsNotNone(btc_deriv)
        self.assertGreaterEqual(len(btc_deriv.top_venues), 1)

    def test_build_all_exports_venues_json_and_series(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            out_dir = Path(tmp)
            res = build_all(data_dir=ROOT / "data", out_dir=out_dir)
            venues_file = out_dir / "venues.json"
            self.assertTrue(venues_file.exists())
            venues = json.loads(venues_file.read_text(encoding="utf-8"))
            self.assertGreater(venues["total_24h_usd"], 50_000_000.0)
            self.assertGreaterEqual(len(venues["latest_exchange_liquidations"]), 5)
            self.assertIn("BTC", venues["asset_top_venues"])
            self.assertGreaterEqual(len(venues["snapshot_series"]), 5)
            self.assertGreater(venues["snapshot_series"][0]["total_exchange_liq_24h"], 1_000_000_000.0)
            self.assertEqual(res["venues"]["top_venue_name"], venues["top_venue_name"])

    def test_history_helpers(self) -> None:
        self.assertFalse(is_startup_tier({"credit_limit_monthly": 15000}))
        self.assertTrue(is_startup_tier({"credit_limit_monthly": 450000}))
        end = datetime(2026, 12, 3, 12, 0, tzinfo=timezone.utc)
        wins = chunk_time_windows(end, days=75, chunk_days=30)
        self.assertEqual(len(wins), 3)
        self.assertEqual(wins[-1][1], end)


if __name__ == "__main__":
    unittest.main()
