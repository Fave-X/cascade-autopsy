# Limitations & Methodological Disclosures

Cascade Autopsy is a deterministic forensic measurement tool. Every edge case and data constraint is disclosed here and enforced in code via the explicit `INCOMPLETE` verdict state.

1. **Latest-Only Derivatives & Liquidation Feeds (Strict Anti-Look-Ahead Guard)**
   CoinMarketCap's liquidation and derivatives market-pair endpoints are live rolling feeds—historical liquidation series cannot be backfilled after they roll off. To preserve strict temporal integrity, `engine/features.py` requires `0.0 <= lag_h <= 4.25` (`max_snapshot_staleness_hours = 4.25`) from trough to snapshot. Older morning Dec 3 crashes (`BTC -6.75% @ 09:54Z`, lag `+4.88h`) are intentionally blocked as `INCOMPLETE` (`LOOKAHEAD_BLOCKED`) rather than contaminated with post-trough liquidations. An hourly GitHub Actions workflow (`.github/workflows/snapshot.yml`) continuously commits new top-20 snapshots so aligned coverage grows forward.

2. **Startup Tier Historical OHLCV Depth (`1-Month Hourly` vs. `1-Year Daily`)**
   Upgrading to the CoinMarketCap Startup tier (`450,000` credits/month, `600` rpm) unlocked rolling 1-month hourly OHLCV (`~719` candles per asset via `/v5/cryptocurrency/ohlcv/historical?interval=1h&count=720`, backfilled across `110` non-stablecoin assets = `75,864` history candles in `data/history/`) and 1-year daily OHLCV on `/v2/cryptocurrency/ohlcv/historical?time_period=daily&count=365`, whereas `/v5` daily `count=365` still returns `1006` on Startup.

3. **Rolling 24h Volume Denominator & Conservative 3x Crash-Volume Surge Bound**
   Index `4` of `/v5/cryptocurrency/ohlcv/historical?interval=1h` reports rolling 24-hour trading volume rather than isolated single-hour volume. `engine/features.py` normalizes the baseline denominator to `(volume_24h / 24) * window_hours`. Because crash candles typically trade above 24h average volume, `engine/adjudicator.py` also computes a conservative `3x` crash-volume surge stress bound (`liq_share_3x_surge = liq_share_of_vol / 3.0`) and labels every verdict `SURGE-ROBUST` vs. `VOLUME-SENSITIVE`.

4. **Venue Liquidation Cross-Check Anomaly Detection**
   `/v5/derivatives/liquidations/exchange/list/latest` reported `$496.03M` (and up to `$1.28B` on Dec 3) in 24h Bitfinex liquidations (`99.99%` longs) against `$470.13M` reported open interest (`106%` of OI). `engine/loader.py` cross-checks exchange liquidations against `/v5/exchange/derivatives/list` and marks venues where `24h_liq > 50%` of reported OI as `FEED ANOMALY`.

5. **Rally-Candle Exclusion & Sub-Cent Price Precision**
   `engine/detector.py` inspects CMC v5's `t_high` and `t_low` timestamps: when `t_low < t_high`, drawdown is measured strictly from `open -> low` so green rallies are never misflagged as crashes. Sub-cent tokens (`PEPE`, `SHIB`, `BONK`) are formatted to 10 significant digits (`:.10g`) to prevent underflow to `0.0`.

6. **Stated Parameter Sensitivity (`X%` Drop and `N` Hours)**
   Default thresholds (`5%` major crash, `3%` / `8%` presets, `65%` long dominance, `1.5%` liquidation/volume share, `60%` bounded wick ratio `(close - low) / (high - low)`, `N ∈ {6, 12, 24, 48}h` recovery) are explicitly parameterized in `engine/config.py` and exposed interactively in `/method`. OI change (`oi_drop_confirm_pct = -0.5%`) is surfaced as secondary `oi_corroboration` (`CONFIRMED_DELEVERAGING`, `OI_EXPANDED`, `FLAT_OI`, or `NO_PRE_SNAPSHOT`), not a hard flush gate.

7. **Asset Coverage (`INCOMPLETE` Guard) & Not Financial Advice**
   Spot-only assets (e.g., `LEO`) and temporally unaligned events explicitly emit `INCOMPLETE`. Verdicts measure historical market mechanics from CoinMarketCap data and do not constitute investment, trading, or risk advice.
