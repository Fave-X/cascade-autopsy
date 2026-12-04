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
| `long_liq_usd` (`1h`/`4h`/`24h`) | liquidations | forced long selling, USD (strictly time-aligned `0 <= lag <= 4.25h`) |
| `liq_share_of_vol` | long liq ÷ normalized window volume | how much of average volume was forced |
| `liq_share_3x_surge` | `liq_share_of_vol ÷ 3.0` | conservative 3x crash-volume surge lower bound (`SURGE-ROBUST` vs `VOLUME-SENSITIVE`) |
| `long_share` | long liq ÷ total liq | directional dominance (`>= 0.65`) |
| `oi_change_pct` / `oi_corroboration` | ΔOI between pre/post snapshots | secondary context (`CONFIRMED_DELEVERAGING` if `<= -0.5%`, `OI_EXPANDED`, `FLAT_OI`, or `NO_PRE_SNAPSHOT`) |
| `funding_rate` / `basis_pct` | derivatives pairs | OI-weighted funding & perp vs spot basis |
| `wick_ratio` | `(close − low) ÷ (high − low)` | bounded intrabar lower-wick snapback (`[0, 1]`) |
| `recovery_Nh` | candles after trough (`6, 12, 24, 48h`) | share of the drop retraced within N hours |

**Adjudicator (deterministic decision rules, not scores — synced with `engine/adjudicator.py` & `engine/config.py`)**
```
if missing inputs or snapshot lag > 4.25h      -> INCOMPLETE (LOOKAHEAD_BLOCKED / UNATTRIBUTED)
elif long_share >= 0.65 and liq_share_of_vol >= 0.015
                                               -> LEVERAGE FLUSH  (+ oi_corroboration & 3x surge note)
elif wick_ratio >= 0.60 and (recovery_1h is None or recovery_1h >= 0.50)
                                               -> THIN-BOOK WICK
else                                           -> SPOT-LED SELLING
```
- The thresholds are listed in `engine/config.py`, surfaced in `/method`, and adjustable live in the sensitivity lab.
- Output: verdict + alignment confidence (`ALIGNED_1H`, `ALIGNED_4H`, `ALIGNED_24H`, `LOOKAHEAD_BLOCKED`) + `oi_corroboration` + `surge_bound_note` + evidence rows + SHA-256 receipts.

**Base-rate study (`engine/base_rate.py`)**
- Replays detector + recovery over all Startup historical hourly OHLCV + snapshot candles (`75,888` candles across `110` assets, `266` detected dumps).
- Headline finding: *"47.9% of >=5% hourly dumps fully retraced within 24h (median 97.5% recovered, n=238 across 110 assets)."*
- Candle-structure split: *"Rebound-wick dumps (`>=35%` lower wick, n=42) fully retraced `81.0%` within 24h vs `40.8%` for sustained-body dumps (n=196)."*
- Exports sensitivity across `X ∈ {3, 5, 8}%` and `N ∈ {6, 12, 24, 48}h`, plus `points_3d` and `dip_profiles` for the Dip-Buyer Stress Check simulator.

### 3.4 Output builder (`build_site_data.py`)
Writes `site/public/data/events.json`, `base_rate.json`, `venues.json` (including cross-checked exchange anomalies such as Bitfinex `FEED ANOMALY`), `receipts.json`, `meta.json`. The site is static, so the demo keeps working after 9 Dec with no API key.

### 3.5 Frontend (`site/`, React + Vite + Chart.js + Interactive 3D Canvas)
| Route | Content |
|---|---|
| `/` | 3D Archival Quant Dossier: Headline base-rate finding, structure split, `Cascade3DStage`, `DipStressSimulator`, latest verdicts feed, venue liquidation panel |
| `/event/:id` | Price candles + long/short liquidation bars + funding line; verdict card with alignment confidence & 3x surge bound; evidence rows; 3D-flipping audit voucher & receipt drawer |
| `/judge` | Zero-auth, 60-second tour: one flagship event end-to-end, plus the curl repro |
| `/method` | Rules, thresholds, interactive sensitivity lab, base-rate grid, limitations |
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
