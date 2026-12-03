"""Integration test verifying real Dec 3 snapshot end-to-end and zero secret leaks."""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

from build_site_data import ROOT, build_all


class RealSnapshotIntegrationTests(unittest.TestCase):
    def test_real_dec3_snapshot_produces_btc_leverage_flush_and_no_secrets(self) -> None:
        snap_file = ROOT / "data" / "snapshots" / "20261203T144722Z.json"
        self.assertTrue(snap_file.exists(), "Expected captured Dec 3 snapshot")

        with tempfile.TemporaryDirectory() as tmp:
            out_dir = Path(tmp)
            res = build_all(data_dir=ROOT / "data", out_dir=out_dir, threshold_pct=5.0)
            events = res["events"]
            self.assertGreaterEqual(len(events), 1)
            keys = [(e["symbol"], e["t_trough"]) for e in events]
            self.assertEqual(len(keys), len(set(keys)), "Duplicate events emitted across thresholds")

            btc_major = [e for e in events if e["symbol"] == "BTC" and e["drawdown_pct"] >= 5.0]
            self.assertGreaterEqual(len(btc_major), 1)
            self.assertEqual(btc_major[0]["verdict"]["verdict"], "LEVERAGE FLUSH")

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
