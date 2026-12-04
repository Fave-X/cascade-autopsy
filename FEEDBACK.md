# CoinMarketCap API Developer Feedback

Observed directly during Day-1 probing (`probe.py`, `probe_depth.py`) and live snapshot integration (`snapshot.py`). Every raw response cited below is committed in [`evidence/probe/`](evidence/probe/). All `curl` commands use `$CMC_API_KEY`.

---

## What the CMC API Made Possible

1. **Pre-Split `1h`, `4h`, and `24h` Long/Short Liquidations (`/v5/derivatives/liquidations/cryptocurrency/list/latest`)**
   Returning `1h` and `4h` rolling windows alongside `24h` (already split into `long_liquidations_*` and `short_liquidations_*`) in a single `1`-credit call made hour-aligned crash attribution practical without noisy 24h subtraction math.
   ```bash
   curl -sS -H "X-CMC_PRO_API_KEY: $CMC_API_KEY" "https://pro-api.coinmarketcap.com/v5/derivatives/liquidations/cryptocurrency/list/latest"
   ```

2. **Per-Pair `funding_rate`, `open_interest`, and `index_basis` (`/v5/cryptocurrency/derivatives/market-pairs/list/latest`)**
   Exposing 100 perpetual pairs per asset (`crypto_id=1`) with both venue-reported quotes (`funding_rate`, `index_price`, `index_basis`) and normalized CMC quotes (`open_interest`, `volume_24h`) in `1` credit let us compute volume/OI-weighted funding in a single request.
   ```bash
   curl -sS -H "X-CMC_PRO_API_KEY: $CMC_API_KEY" "https://pro-api.coinmarketcap.com/v5/cryptocurrency/derivatives/market-pairs/list/latest?crypto_id=1"
   ```

3. **Intrabar `t_high` and `t_low` Timestamps in v5 OHLCV (`/v5/cryptocurrency/ohlcv/historical`)**
   Including `t_high` and `t_low` inside each hourly candle array allowed deterministic separation of real crashes (`t_high <= t_low`) from sharp green rally candles (`t_low < t_high`), eliminating false positives on volatile assets like `ZEC` and `HYPE`.

---

## Where the API Got in the Way (Reproducible Findings)

1. **`/v5/cryptocurrency/ohlcv/historical` Succeeds for Latest 24 Candles on Basic While `/v2` Returns `1006`, and `time_start` / `count=1000` Also Return `1006`**
   * **Observed:** On Basic (`15,000` monthly credits), `/v2/cryptocurrency/ohlcv/historical?id=1&time_period=hourly&interval=1h&count=24` returned HTTP `403` / `1006`, whereas `/v5/cryptocurrency/ohlcv/historical?id=1&interval=1h&count=24` returned HTTP `200` (`1` credit). Passing `time_start` or `count=1000` to v5 then returned HTTP `403` / `1006` (`evidence/probe/20261203T144608Z_depth/v5_1h_count_1000.json`).
   * **Suggestion:** Document the exact `count` cap per tier on the v5 OHLCV reference page so developers know `count=24` works on Basic.
   ```bash
   # Works on Basic (200 OK, 1 credit):
   curl -sS -H "X-CMC_PRO_API_KEY: $CMC_API_KEY" "https://pro-api.coinmarketcap.com/v5/cryptocurrency/ohlcv/historical?id=1&interval=1h&count=24"

   # Fails on Basic (HTTP 403, error_code 1006):
   curl -sS -H "X-CMC_PRO_API_KEY: $CMC_API_KEY" "https://pro-api.coinmarketcap.com/v5/cryptocurrency/ohlcv/historical?id=1&interval=1h&count=1000"
   ```

2. **Unlabeled Array Elements in v5 OHLCV (`index 4` Is Rolling 24h Volume, Not 1h Volume)**
   * **Observed:** `/v5/cryptocurrency/ohlcv/historical` returns unnamed 10-element arrays (`[59772.91, 59848.07, 59212.62, 59548.33, 25043933017.36, ...]`). On a `1h` BTC candle, index `4` (`$25.04B`–`$89.31B`) is rolling 24h volume rather than single-hour volume.
   * **Suggestion:** Either provide an optional field-schema header or clearly warn in the v5 OHLCV docs that index `4` is rolling `volume_24h` across intraday intervals so traders don't underestimate liquidation-to-volume ratios by `24x`.

3. **Parameter Naming Inconsistency (`id` vs `crypto_id`) Across v5 Endpoints**
   * **Observed:** `/v5/cryptocurrency/ohlcv/historical` accepts `id=1` (and rejects `symbol=ETH` with `4001 Invalid parameter`), whereas `/v5/cryptocurrency/derivatives/market-pairs/list/latest` rejects `id=1` with HTTP `400` (`'value' must contain at least one of [crypto_id, crypto_symbol, crypto_slug]`, saved in `evidence/probe/20261203T144412Z/derivs_market_pairs.json`).
   * **Suggestion:** Accept `id` as an alias across v5 endpoints or surface the parameter mismatch cleanly in OpenAPI examples.

4. **Generic `4002 Missing required parameter.` Without Naming the Missing Parameter**
   * **Observed:** Calling `/v5/real-world-assets/quotes/historical` without query parameters returns `4002 Missing required parameter.` without indicating which parameter is missing (`evidence/probe/20261203T144412Z/rwa_quotes_historical.json`), unlike `derivs_market_pairs` which explicitly listed `[crypto_id, crypto_symbol, crypto_slug]`.
   ```bash
   curl -sS -H "X-CMC_PRO_API_KEY: $CMC_API_KEY" "https://pro-api.coinmarketcap.com/v5/real-world-assets/quotes/historical"
   ```

5. **Venue Liquidation Outlier vs. Reported Open Interest (`Bitfinex = 106% of OI`)**
   * **Observed:** `/v5/derivatives/liquidations/exchange/list/latest` consistently prints Bitfinex 24h liquidations above its reported venue open interest (`$496.03M` 24h liquidations at `99.99%` longs vs `$470.13M` OI in `/v5/exchange/derivatives/list` on Dec 4; `$1.28B` on Dec 3), while Binance/OKX/Bybit remain single-digit percentages of OI.
   * **Suggestion:** Expose a venue liquidation normalization note or data-quality warning on `/v5/derivatives/liquidations/exchange/list/latest`. Meanwhile, Cascade Autopsy automatically flags any venue where `24h_liquidations > 50%` of reported OI as `FEED ANOMALY`.

6. **Startup-Tier Historical OHLCV Depth Asymmetry Across `/v2` and `/v5`**
   * **Observed:** After upgrading to Startup (`450,000` credits/mo, `600` rpm), `/v5/cryptocurrency/ohlcv/historical?interval=1h` and `/v2` (`time_period=hourly`) both cap cleanly at 1 rolling month (`719` hourly candles), while `/v2` daily returns `363` days (`1` year) — yet `/v5` daily `count=365` still returns HTTP `403` (`1006`) instead of matching `/v2`.
   * **Suggestion:** Document exact Startup tier rolling window caps (`1` month hourly, `1` year daily) and align `/v5` daily limits with `/v2`.
