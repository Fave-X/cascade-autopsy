"""Integration test verifying real Dec 3/4 snapshots, anti-lookahead guard, anomalies, base rate, and zero secret leaks."""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

from build_site_data import ROOT, build_all


class RealSnapshotIntegrationTests(unittest.TestCase):
    def test_real_snapshots_enforce_lookahead_anomalies_base_rate_and_no_secrets(self) -> None:
        snap_file = ROOT / "data" / "snapshots" / "20261203T144722Z.json"
        self.assertTrue(snap_file.exists(), "Expected captured Dec 3 snapshot")

        with tempfile.TemporaryDirectory() as tmp:
            out_dir = Path(tmp)
            res = build_all(data_dir=ROOT / "data", out_dir=out_dir, threshold_pct=5.0)
            events = res["events"]
            self.assertGreaterEqual(len(events), 1)
            keys = [(e["symbol"], e["t_trough"]) for e in events]
            self.assertEqual(len(keys), len(set(keys)), "Duplicate events emitted across thresholds")

            # BTC -6.75% @ 2026-12-03T09:54Z has +4.88h lag to 14:47Z snapshot -> LOOKAHEAD_BLOCKED -> INCOMPLETE
            btc_dec3 = [
                e for e in events
                if e["symbol"] == "BTC"
                and e["t_trough"].startswith("2026-12-03T09:54")
                and e["drawdown_pct"] >= 5.0
            ]
            self.assertEqual(len(btc_dec3), 1)
            self.assertEqual(btc_dec3[0]["verdict"]["verdict"], "INCOMPLETE")
            self.assertEqual(btc_dec3[0]["verdict"]["confidence"], "LOOKAHEAD_BLOCKED")

            # At least one time-aligned LEVERAGE FLUSH (ALIGNED_1H or ALIGNED_4H) and one SPOT-LED SELLING
            aligned_flush = [
                e for e in events
                if e["verdict"]["verdict"] == "LEVERAGE FLUSH"
                and e["verdict"]["confidence"] in ("ALIGNED_1H", "ALIGNED_4H")
            ]
            self.assertGreaterEqual(len(aligned_flush), 1, "Expected >=1 time-aligned LEVERAGE FLUSH event")

            spot_led = [e for e in events if e["verdict"]["verdict"] == "SPOT-LED SELLING"]
            self.assertGreaterEqual(len(spot_led), 1, "Expected >=1 SPOT-LED SELLING event")

            # Venue anomaly check: Bitfinex flagged as FEED ANOMALY
            anomalies = res["venues"]["anomalies"]
            bitfinex_anoms = [a for a in anomalies if "bitfinex" in a["name"].lower() and "FEED ANOMALY" in a["flag"]]
            self.assertGreaterEqual(len(bitfinex_anoms), 1, "Expected Bitfinex FEED ANOMALY in venues['anomalies']")

            # Empirical base rate over 100+ evaluated >=5% 24h events
            grid = res["base_rate"]["grid"]
            row_5_24 = [r for r in grid if r["threshold_pct"] == 5.0 and r["recovery_hours"] == 24]
            self.assertEqual(len(row_5_24), 1)
            self.assertGreaterEqual(row_5_24[0]["evaluated_events"], 100)

            receipts = json.loads((out_dir / "receipts.json").read_text(encoding="utf-8"))
            self.assertGreater(len(receipts), 10)
            for r in receipts.values():
                self.assertEqual(len(r["sha256"]), 64)
                self.assertIn("$CMC_API_KEY", r["curl"])

            # Verify real key from .env never leaks into generated JSON outputs
            env_path = ROOT / ".env"
            if env_path.exists():
                for line in env_path.read_text(encoding="utf-8").splitlines():
                    if line.startswith("CMC_API_KEY="):
                        key = line.split("=", 1)[1].strip()
                        if key:
                            for jf in out_dir.glob("*.json"):
                                self.assertNotIn(key, jf.read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
