# Cascade Autopsy — Architecture Blueprint

> Every big dump gets one verdict — **LEVERAGE FLUSH**, **SPOT-LED SELLING**, or **THIN-BOOK WICK** — with the CoinMarketCap rows that prove it.

Track: **Markets & Trading Tools** · Deadline **Wed 9 Dec 2026, 23:59 UTC**

---

## 1. What the Day-1 probe proved (3 Dec 2026, Basic tier)

| Capability | Endpoint | Basic tier | Notes |
|---|---|---|---|
| Plan check | `/v1/key/info` | ✅ | 15,000 credits/month, 50 req/min |
| Latest quotes | `/v2` + `/v3/cryptocurrency/quotes/latest` | ✅ | 1 credit |
| Universe | `/v1/cryptocurrency/listings/latest` | ✅ | 1 credit |
| Context | `/v1/global-metrics/quotes/latest` | ✅ | 1 credit |
| **Liquidations by crypto** | `/v5/derivatives/liquidations/cryptocurrency/list/latest` | ✅ | **1h / 4h / 24h, long vs short**, ~1,030 assets, paged |
| **Liquidations by exchange** | `/v5/derivatives/liquidations/exchange/list/latest` | ✅ | 1 credit |
| **Funding / OI / basis** | `/v5/cryptocurrency/derivatives/market-pairs/list/latest?crypto_id=` | ✅ | per pair: `funding_rate`, `open_interest`, `index_price`, `index_basis`, perpetual category |
| Derivatives exchanges | `/v5/exchange/derivatives/list` | ✅ | |
| **Hourly OHLCV, last 24 candles** | `/v5/cryptocurrency/ohlcv/historical?interval=1h&count=24` | ✅ | array rows: `[o,h,l,c,volume,mcap,t_open,t_high,t_low,t_close]` |
| Hourly OHLCV history (>24h back) | v5 + v2 OHLCV with `time_start` | ❌ `1006` | **Needs Startup tier** |
| Daily OHLCV history | v2/v5 | ❌ `1006` | **Needs Startup tier** |
| RWA map | `/v5/real-world-assets/map` | ✅ | fallback option stays open |

**Implications**
1. The live layer (liquidations, funding, OI, basis, recent candles) **works today on Basic**. Bigger news: the liquidations feed already includes **1h and 4h windows split long vs short**, so a crash can be attributed to the hour. No fragile 24h-delta maths needed.
2. The **historical base rate** (the "X% retraced within Y hours" headline) **depends on the Startup upgrade**. Until it lands, the base rate is computed from our own accumulating snapshots. The design treats history as a pluggable source.
3. Live data rolls off, so **snapshot collection starts now**. Market on 3 Dec: BTC ≈ $59.5k → ≈ $53.2k in ~24h, with **$2.45B long liquidations in 24h ($926M in 4h)**. That's a live LEVERAGE FLUSH to capture for the demo.

---

## 2. System overview

```mermaid
flowchart LR
    subgraph CMC["CoinMarketCap Pro API"]
        L["Liquidations 1h/4h/24h"]
        D["Derivatives pairs: funding, OI, basis"]
        O["OHLCV v5 hourly"]
        Q["Quotes + global metrics"]
    end

    subgraph Collect["1. Collector (Python, cron)"]
        S["snapshot.py: hourly"]
        H["history.py: OHLCV backfill (Startup)"]
    end

    subgraph Store["2. Evidence store (git)"]
        SN["data/snapshots/*.json"]
        HI["data/history/*.json"]
    end

    subgraph Engine["3. Engine (pure, unit-tested)"]
        DET["detector: find dumps"]
        FEAT["features: liq share, funding/OI change, recovery"]
        ADJ["adjudicator: verdict"]
        BR["base_rate: retracement study"]
    end

    subgraph Out["4. Outputs"]
        J["site/data/*.json + receipts"]
        UI["React + Chart.js site, /judge route"]
        BOT["Stretch: Telegram/X alert bot"]
    end

    CMC --> S --> SN
    CMC --> H --> HI
    SN --> DET
    HI --> DET
    DET --> FEAT --> ADJ --> J
    HI --> BR --> J
    J --> UI
    ADJ --> BOT
```

---

## 3. Components

### 3.1 Collector (`collector/`)
| File | Job | Schedule | Credits/run (top 10) |
|---|---|---|---|
| `snapshot.py` | listings, global, liquidations (crypto + exchange), derivatives pairs + 24h candles per asset | hourly | ~24 |
| `history.py` | backfill hourly OHLCV for top 20 assets as far back as the plan allows | once, after Startup lands | depends on tier |

**Credit budget (Basic, 15k/month):** hourly × top 10 × 6.5 days ≈ 3,700 credits. Safe. At top 20, candles drop to every 6h.

**Where it runs:** GitHub Actions cron (`.github/workflows/snapshot.yml`) with `CMC_API_KEY` as a repository secret. It keeps running when your laptop is off, and git history is a tamper-evident log. Until the repo exists it runs locally.

### 3.2 Evidence store
- Every raw response is stored verbatim with its endpoint, params, HTTP code, credit count and latency.
- A receipt = `{endpoint, params, captured_at, credit_count, sha256(response), json_path}`.
- Each figure in the UI points to one receipt. The UI shows a `curl` repro with `$CMC_API_KEY` as a placeholder (never the real key).

### 3.3 Engine (`engine/`, pure functions, no I/O)

**Event detector**
- Input: hourly candles for one asset.
- A dump = peak-to-trough drawdown ≥ `X%` within a `W`-hour window (default X = 5%, W = 1h; preset X = 3% for quieter weeks, plus a 4h variant).
- Overlapping triggers merge into one event: `{asset, t_start, t_trough, drawdown_pct}`.

**Features per event**
| Feature | Source | Meaning |
|---|---|---|
| `long_liq_1h`, `long_liq_4h` | liquidations | forced long selling, USD |
| `liq_share` | long liq ÷ hourly traded volume | how much of the selling was forced |
| `long_short_ratio` | long ÷ short liq | which side got flushed |
| `oi_change` | ΔOI between snapshots around the event | leverage removed from the system |
| `funding_before` / `funding_after` | derivatives pairs | crowding before, reset after |
| `basis_change` | index basis | perp vs spot dislocation |
| `wick_ratio` | (close − low) ÷ (open − low) | how much of the drop reversed inside the candle |
| `recovery_Nh` | candles after trough | share of the drop retraced within N hours |

**Adjudicator (deterministic decision rules, not scores)**
```
if required inputs missing or stale            -> INCOMPLETE
elif liq_share >= T1 and oi_change <= -T2       -> LEVERAGE FLUSH
elif wick_ratio >= T3 and recovery_1h >= T4     -> THIN-BOOK WICK
else                                            -> SPOT-LED SELLING
```
- The thresholds are listed in one config file, shown in the UI, and covered by a sensitivity table.
- Output: verdict + the 2–3 evidence rows that decided it + the receipts behind them.

**Base-rate study**
- Replays detector + recovery over all available history.
- Headline: *"X% of ≥5% hourly dumps on the top 20 retraced fully within Y hours (n = …)."*
- Split by verdict where live attribution exists: *"LEVERAGE FLUSH events retraced Z% faster than SPOT-LED."* This is the novel finding.
- Shows sensitivity across X ∈ {3, 5, 8}% and N ∈ {6, 12, 24}h.

### 3.4 Output builder (`build_site_data.py`)
Writes `site/public/data/events.json`, `base_rate.json`, `receipts.json`, `meta.json`. The site is static, so the demo keeps working after 9 Dec with no API key.

### 3.5 Frontend (`site/`, React + Vite + Chart.js)
| Route | Content |
|---|---|
| `/` | Headline base-rate number, latest verdicts feed |
| `/event/:id` | Price candles + long/short liquidation bars + funding line; verdict card; evidence rows; receipt drawer |
| `/judge` | Zero-auth, 60-second tour: one flagship event end-to-end, plus the curl repro |
| `/method` | Rules, thresholds, sensitivity table, limitations |
| `/feedback` | API findings with curl repros (also `FEEDBACK.md`) |

The site never calls CMC directly, so no key is ever in the browser.

---

## 4. Repository layout

```
CASCADE AUTOPSY/
├─ .env / .env.example / .gitignore
├─ probe.py, probe_depth.py        # Day-1 access probes
├─ snapshot.py                     # → moves to collector/
├─ collector/  history.py, snapshot.py, cmc.py (client + receipts)
├─ engine/     detector.py, features.py, adjudicator.py, base_rate.py, config.py
├─ tests/      test_detector.py, test_adjudicator.py, test_base_rate.py, fixtures/
├─ data/       snapshots/, history/
├─ evidence/   probe/, receipts/
├─ site/       React + Vite + Chart.js
├─ .github/workflows/snapshot.yml, tests.yml
├─ docs/       ARCHITECTURE.md
└─ README.md, LIMITATIONS.md, FEEDBACK.md, COMPARISON.md
```

---

## 5. Build plan (3 → 9 Dec)

| Day | Deliverable |
|---|---|
| **Thu 3 Dec** | Probe ✅, first live snapshot ✅, blueprint ✅, GitHub repo + hourly Actions cron |
| **Fri 4 Dec** | `cmc.py` client with receipts, detector + adjudicator + tests on captured snapshots |
| **Sat 5 Dec** | Base-rate study (Startup history, or snapshot-only fallback); first build-in-public X post |
| **Sun 6 Dec** | React site: event page, receipt drawer, `/judge` |
| **Mon 7 Dec** | README, LIMITATIONS, FEEDBACK (incl. the `1006` findings), COMPARISON; deploy |
| **Tue 8 Dec** | Chrome DevTools pass (console, network, Lighthouse); record demo video |
| **Wed 9 Dec** | X post `#BuildwithCMC` and submit on DoraHacks **by 12:00 UTC** |

---

## 6. Risks & mitigations

| Risk | Mitigation |
|---|---|
| Startup upgrade never lands | Base rate comes from collected snapshots plus the recent 24h windows; this is disclosed in LIMITATIONS; follow up on DoraHacks Q&A |
| Quiet market Dec 4–9 | 3% and 4h presets; the 3 Dec flush is already captured |
| Liquidations feed paged (`has_more`) | Top assets come first; page as needed |
| Credit exhaustion on Basic | Hourly × top 10 ≈ 3.7k credits; credit usage logged per run |
| Leaked key | `.gitignore` from commit 1, key only in GitHub Secrets, never in the frontend |
