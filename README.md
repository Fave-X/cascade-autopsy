# Cascade Autopsy

> Every big dump gets one verdict — **LEVERAGE FLUSH**, **SPOT-LED SELLING**, or **THIN-BOOK WICK** — with the CoinMarketCap rows that prove it.

Built for **Build with CMC: API Hackathon, Round 2** · Track: Markets & Trading Tools · `#BuildwithCMC`

🚧 Work in progress (build window 3–9 Dec 2026). See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full design.

## What's here so far
| Path | Purpose |
|---|---|
| `probe.py`, `probe_depth.py` | Day-1 access probes: which CMC endpoints the key can reach and how much history comes back |
| `evidence/probe/` | Raw probe responses (no keys), cited in FEEDBACK.md |
| `snapshot.py` | Hourly collector for liquidations (1h/4h/24h, long vs short), funding, OI, basis and recent hourly candles |
| `data/snapshots/` | Timestamped raw snapshots, committed hourly by GitHub Actions |
| `.github/workflows/snapshot.yml` | Hourly snapshot job |

## Setup
```bash
cp .env.example .env      # add your CMC_API_KEY
python probe.py           # check endpoint access for your key
python snapshot.py        # capture one snapshot
```
Python 3.10+, standard library only (so far).

## License
MIT
