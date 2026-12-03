# Cascade Autopsy

[![Tests](https://github.com/Fave-X/cascade-autopsy/actions/workflows/tests.yml/badge.svg)](https://github.com/Fave-X/cascade-autopsy/actions/workflows/tests.yml)
[![Hourly Snapshot](https://github.com/Fave-X/cascade-autopsy/actions/workflows/snapshot.yml/badge.svg)](https://github.com/Fave-X/cascade-autopsy/actions/workflows/snapshot.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

> **Every big dump gets one deterministic verdict — `LEVERAGE FLUSH`, `SPOT-LED SELLING`, or `THIN-BOOK WICK` — with the CoinMarketCap rows and SHA-256 receipts that prove it.**

Built for **Build with CMC: API Hackathon, Round 2** · Track: **Markets & Trading Tools** · `#BuildwithCMC`

* **Live Demo (Zero Login, Zero API Key):** `https://fave-x.github.io/cascade-autopsy/` *(auto-deployed via GitHub Pages)*
* **60-Second Judge Tour:** `https://fave-x.github.io/cascade-autopsy/#/judge`

---

## Live Dec 3 Finding (Captured On-Chain / API Window)

During the Dec 3, 2026 selloff, **Cascade Autopsy** adjudicated **12 crash events across 10 top assets** from live CoinMarketCap snapshots (`data/snapshots/`):

* **`BTC -6.75%` (`2026-12-03T09:54Z`):** Classified **`LEVERAGE FLUSH`** — **`$2.46B`** 24h long liquidations (`93.8%` of total liquidations, `4.52%` of volume).
* **`BTC -3.18%` (`2026-12-03T12:55Z`):** Classified **`LEVERAGE FLUSH`** — **`$936.03M`** 4h long liquidations (`91.4%` of 4h liquidations, `6.99%` of 4h volume).
* **`BNB -3.80%` (`2026-12-03T09:58Z`):** Classified **`SPOT-LED SELLING`** — 24h long liquidations were only `0.62%` of volume with no snapback wick.

Every figure in the UI opens a **Receipt Drawer** containing the exact endpoint, query parameters, credit cost, SHA-256 response digest, committed snapshot path, and copyable `curl` command (`$CMC_API_KEY`).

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
