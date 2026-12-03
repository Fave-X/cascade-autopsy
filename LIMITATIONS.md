# Limitations & Methodological Disclosures

Cascade Autopsy is a deterministic forensic measurement tool. Every edge case and data constraint is disclosed here and enforced in code via the explicit `INCOMPLETE` verdict state.

1. **Latest-Only Derivatives & Liquidation Feeds (Two-Layer Architecture)**
   CoinMarketCap's liquidation and derivatives market-pair endpoints are live rolling feeds—historical liquidation series cannot be backfilled after they roll off. To build an auditable dataset without fabricated backfills, an hourly GitHub Actions workflow (`.github/workflows/snapshot.yml`) captures and commits raw snapshots continuously into `data/snapshots/`.

2. **Basic vs. Startup Tier OHLCV Depth**
   As documented in `evidence/probe/20261203T144412Z/` and `20261203T144608Z_depth/`, `/v2/cryptocurrency/ohlcv/historical` and `/v5/cryptocurrency/ohlcv/historical` with `time_start` or `count=1000` return error `1006` on the Basic plan (15,000 credits/month). Consequently, multi-month historical base-rate depth relies on accumulated snapshots (or `data/history/` backfill once a Startup-tier upgrade is applied). `engine/loader.py` automatically merges `data/history/*.json` with zero engine changes.

3. **Rolling 24h Volume Inside v5 1h OHLCV Candles**
   Index `4` of `/v5/cryptocurrency/ohlcv/historical?interval=1h` reports rolling 24-hour trading volume rather than isolated single-hour volume. `engine/features.py` normalizes the denominator to the matching liquidation window via `(volume_24h / 24) * window_hours` (`1h`, `4h`, or `24h`). This smooths intrahour volume spikes; true per-hour spot volume would slightly lower `liq_share_of_vol` during peak panic hours.

4. **Rally-Candle Exclusion Using `t_high` and `t_low`**
   A candle with a wide high–low range is not automatically a crash—green rebound candles have `low` early in the hour and `high` near close. `engine/detector.py` inspects CMC v5's `t_high` and `t_low` timestamps: when `t_low < t_high`, drawdown is measured strictly from `open -> low` rather than `high -> low`.

5. **Stated Parameter Sensitivity (`X%` Drop and `N` Hours)**
   Default thresholds (`5%` major crash, `3%` tremor preset, `65%` long dominance, `1.5%` liquidation/volume share, `60%` wick rebound, `N ∈ {6, 12, 24}h` recovery) are explicitly parameterized in `engine/config.py` and tabulated across a full sensitivity grid in `/method`. Post-trough recovery ratios show `"pending"` until `N` full hours have elapsed in the candle series.

6. **Asset & Venue Coverage (`INCOMPLETE` Guard)**
   Spot-only or non-perp assets (for example, `LEO` in our Dec 3 snapshot) have no rows in CMC's derivatives/liquidations feeds. Cascade Autopsy **never guesses** when required attribution inputs are missing or older than `max_snapshot_staleness_hours`—it emits `INCOMPLETE` with the exact missing reason.

7. **Not Financial Advice**
   Verdicts measure historical market mechanics from CoinMarketCap data and do not constitute investment, trading, or risk advice.
