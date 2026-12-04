# Cascade Autopsy

[![Tests](https://github.com/Fave-X/cascade-autopsy/actions/workflows/tests.yml/badge.svg)](https://github.com/Fave-X/cascade-autopsy/actions/workflows/tests.yml)
[![Hourly Snapshot](https://github.com/Fave-X/cascade-autopsy/actions/workflows/snapshot.yml/badge.svg)](https://github.com/Fave-X/cascade-autopsy/actions/workflows/snapshot.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

> **Every big dump gets one deterministic verdict — `LEVERAGE FLUSH`, `SPOT-LED SELLING`, or `THIN-BOOK WICK` — with the CoinMarketCap rows and SHA-256 receipts that prove it.**

Built for **Build with CMC: API Hackathon, Round 2** · Track: **Markets & Trading Tools** · `#BuildwithCMC`

* **Live Demo (Zero Login, Zero API Key):** `https://fave-x.github.io/cascade-autopsy/` *(auto-deployed via GitHub Pages)*
* **60-Second Judge Tour:** `https://fave-x.github.io/cascade-autopsy/#/judge`

---

## Empirical Base-Rate Study + Live Snapshot Findings

Using **CoinMarketCap Startup-tier historical hourly OHLCV** (`110` top non-stablecoin assets, `75,888` total hourly candles across `30` days) merged with **5 live derivatives & liquidation snapshots** (`data/snapshots/`), **Cascade Autopsy** evaluates **`266` hourly dump events** (`54` temporally aligned within `<= 4.25h` post-trough):

* **Headline Finding (n = 238 evaluated `>= 5%` hourly dumps across 110 assets):** **`47.9%` fully retraced within 24h** (median **`97.5%`** recovered).
* **Candle-Structure Split:** Rebound-wick dumps (`lower_wick >= 35%`, `n = 42`) fully retraced **`81.0%`** within 24h (median **`100.0%`**) — nearly **2x** sustained-body selloffs (`lower_wick < 35%`, `n = 196`), which fully retraced **`40.8%`** (median **`84.0%`**).
* **Strict Anti-Look-Ahead Live Attribution (`0.0h <= lag <= 4.25h`):**
  * **`STABLE -34.83%` (`2026-12-04T07:59Z`, `ALIGNED_1H`, `+0.75h` lag):** **`LEVERAGE FLUSH`** (`99.7%` long liquidations, `2.47%` avg-volume share).
  * **`ALGO -10.02%` (`2026-12-03T13:57Z`, `ALIGNED_1H`, `+0.84h` lag):** **`LEVERAGE FLUSH`** (`$224.6K` long liquidations, `83.0%` longs, `1.85%` avg-volume share).
  * **`STRK -23.21%` (`2026-12-03T17:18Z`, `ALIGNED_4H`, `+3.05h` lag):** **`THIN-BOOK WICK`** (`97%` intrabar wick rebound).
  * **`STRK -10.97%` (`2026-12-03T18:59Z`, `ALIGNED_4H`, `+1.37h` lag):** **`SPOT-LED SELLING`**.
  * **`BTC -6.75%` (`2026-12-03T09:54Z`):** Explicitly gated to **`INCOMPLETE` (`LOOKAHEAD_BLOCKED`)** because the first snapshot landed at `14:47Z` (`+4.88h > 4.25h` limit) — preventing look-ahead contamination from later crashes.
* **Venue Cross-Check Anomaly:** Cross-checking `/v5/derivatives/liquidations/exchange/list/latest` against `/v5/exchange/derivatives/list` automatically flagged **`Bitfinex`** (`$496.03M` 24h liquidations = `106%` of `$470.13M` reported OI -> `FEED ANOMALY`).

The static **3D Archival Quant Dossier** UI includes an interactive **3D Price/Wick/Recovery Terrain (`Cascade3DStage`)**, a live **Dip-Buyer Stress Check** simulator (`DipStressSimulator`), and a **Receipt Drawer** on every figure showing the exact endpoint, query parameters, credit cost, SHA-256 response digest, committed snapshot path, and copyable `curl` command (`$CMC_API_KEY`).

---

## CoinMarketCap API Endpoints Used

| Endpoint | Purpose in Cascade Autopsy | Credits / Call | Plan Observed |
| :--- | :--- | :---: | :--- |
| `/v5/derivatives/liquidations/cryptocurrency/list/latest` | 1h, 4h, and 24h long vs. short liquidations per asset | `1` | Basic & above |
| `/v5/derivatives/liquidations/exchange/list/latest` | Venue-level liquidation distribution snapshot | `1` | Basic & above |
| `/v5/cryptocurrency/derivatives/market-pairs/list/latest` | Per-pair `funding_rate`, `open_interest`, `index_price`, `index_basis` (`crypto_id=`) | `1` | Basic & above |
| `/v5/exchange/derivatives/list` | Derivatives exchange liquidity & ranking context | `1` | Basic & above |
| `/v5/cryptocurrency/ohlcv/historical` | Last 24 hourly candles (`[o,h,l,c,volume_24h,mcap,t_open,t_high,t_low,t_close]`) | `1` | Basic (24h) / Startup (history) |
| `/v1/cryptocurrency/listings/latest` | Dynamic top-N non-stablecoin asset universe | `1` | Basic & above |
| `/v1/global-metrics/quotes/latest` | Macro dominance & market context | `1` | Basic & above |
| `/v1/key/info` | Plan credit headroom & tier verification (`probe.py`) | `0` | Basic & above |

*(Total cost per hourly top-10 snapshot run: `24` credits. Live snapshots accumulate hourly via `.github/workflows/snapshot.yml`.)*

---

## Visible Evidence of Real API Calls (Code + Trimmed Response)

1. **Parsing code:** [`engine/loader.py#L55-L79`](engine/loader.py#L55-L79) (`_parse_liquidations`) extracts the 1h, 4h, and 24h long/short split directly from CMC's response payload, while [`engine/receipts.py`](engine/receipts.py) computes the SHA-256 receipt.
2. **Verbatim trimmed JSON response** from `data/snapshots/20261203T144722Z.json` (`/v5/derivatives/liquidations/cryptocurrency/list/latest`):

```json
{
  "status": {
    "timestamp": "2026-12-03T14:46:55.459Z",
    "error_code": "0",
    "error_message": "",
    "elapsed": 8,
    "credit_count": 1
  },
  "first_asset": {
    "name": "Bitcoin",
    "symbol": "BTC",
    "slug": "bitcoin",
    "quotes": [
      {
        "symbol": "USD",
        "crypto_id": 2781,
        "total_liquidations_1h": 59856801.968092,
        "long_liquidations_1h": 21341773.532581,
        "short_liquidations_1h": 38515028.435511,
        "total_liquidations_4h": 1024583164.850622,
        "long_liquidations_4h": 936025287.4532281,
        "short_liquidations_4h": 88557877.39739393,
        "total_liquidations_24h": 2622553206.8952847,
        "long_liquidations_24h": 2460015128.4622707,
        "short_liquidations_24h": 162538078.43301398,
        "last_updated": "2026-12-03T14:46:00.000Z"
      }
    ],
    "crypto_id": 1,
    "cmc_rank": 1
  }
}
```

---

## 1-Command Local Setup & Verification

The forensic engine uses **Python 3.10+ standard library only** (zero `pip install` needed) and ships committed snapshot data so everything runs offline with no API key:

```bash
git clone https://github.com/Fave-X/cascade-autopsy.git
cd cascade-autopsy

# 1. Run all unit + real-snapshot integration tests
python -m unittest discover -s tests -v

# 2. Rebuild site JSON artifacts from committed snapshots
python build_site_data.py

# 3. Preview the React + Chart.js terminal locally
cd site && npm install && npm run dev
```

*(Optional, to run live API probes or capture fresh snapshots yourself:)*

```bash
cp .env.example .env      # add your CMC_API_KEY
python probe.py           # check endpoint access + save evidence/probe/
python snapshot.py        # capture one live snapshot
```

---

## Further Documentation

* [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — System design, data flow, and adjudication rules
* [LIMITATIONS.md](LIMITATIONS.md) — Explicit engineering & data limitations
* [FEEDBACK.md](FEEDBACK.md) — What the CMC API made possible & where it got in the way (with `curl` repros)
* [COMPARISON.md](COMPARISON.md) — Differentiation against Round 1 & Round 2 builds

## License

MIT
