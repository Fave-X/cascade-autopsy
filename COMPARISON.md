# Comparison With Round 1 & Round 2 Hackathon Submissions

Cascade Autopsy builds in the forensic, receipt-backed tradition of Round 1's strongest entries while filling a specific gap in **Markets & Trading Tools**.

## 1. Against Round 1 Top 3 & Relevant Builds
* **[Investor Intel (Round 1, 1st Place — RWA)](https://dorahacks.io/build/49075):** Pulled `/v5/derivatives/liquidations/cryptocurrency/list/latest` and `/v5/cryptocurrency/derivatives/market-pairs/list/latest` as part of broad multi-asset market overview pages, alongside RWA issuer/liquidity verification and SHA-256 receipts. **Difference:** Cascade Autopsy uses those derivatives/liquidation endpoints as a **primary event-level crash adjudicator** joined against hourly OHLCV timestamps rather than an overview table.
* **[Forwarding Address (Round 1, 2nd Place — AI Agents)](https://dorahacks.io/build/49020):** Adjudicated DEX LP removals (`rebalance` vs. `migration`) deterministically with a `/judge` route, empirical base rates, and `FEEDBACK.md`. **Difference:** Same engineering rigor applied to **centralized & perpetual derivatives crashes** instead of DEX LP removals.
* **[Baserate (Round 1 Top 30)](https://dorahacks.io/build/48763):** Backtested historical screener showing past outcomes of technical conditions. **Difference:** Cascade Autopsy separates outcomes by **forced leverage vs. voluntary spot selling** rather than price patterns alone.

## 2. Against Round 2 `Markets and Trading Tools` Submissions
* **`Crash Test`:** Replays historical daily lows since 2020 to test whether an **Aave v3 wallet/loan** would have survived collateral drops. **Difference:** Single-protocol lending stress-test vs. Cascade Autopsy's cross-market **intraday crash cause adjudication**.
* **`BottomRadar on CMC`:** Dip screener showing historical *"what happened next"* and filtering stale cross-exchange quotes. **Difference:** `BottomRadar` answers *"what happened after a dip"*; Cascade Autopsy answers ***"why did it dump (leverage flush vs. spot selling vs. thin-book wick)?"*** using liquidations, OI, and funding.
* **`Liquidity Risk Radar`:** Assigns a synthetic `0–100` liquidity-risk score to the top 300 assets. **Difference:** Cascade Autopsy refuses opaque `0–100` scores in favor of **categorical deterministic verdicts (`LEVERAGE FLUSH` / `SPOT-LED SELLING` / `THIN-BOOK WICK` / `INCOMPLETE`)** backed by verifiable division math and SHA-256 receipts.
