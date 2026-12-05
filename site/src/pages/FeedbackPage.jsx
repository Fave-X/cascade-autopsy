import { Check, Copy } from 'lucide-react'
import { useState } from 'react'

const FINDINGS = [
  {
    title: '1. Exchange liquidation feed anomaly: Bitfinex reports 24h liquidations exceeding 100% of its reported Open Interest',
    detail:
      'On Dec 3, 2026, cross-checking /v5/derivatives/liquidations/exchange/list/latest against /v5/exchange/derivatives/list revealed Bitfinex reporting $1.28B in 24h liquidations (99.998% longs, $22k shorts — 61% higher than Binance\'s $793M), and $119M–$496M across Dec 4 snapshots while exceeding 100% of its reported OI or absent from CMC\'s top-100 derivatives exchanges by OI. Cascade Autopsy automatically flags this venue as FEED ANOMALY.',
    curl: 'curl -sS -H "X-CMC_PRO_API_KEY: $CMC_API_KEY" "https://pro-api.coinmarketcap.com/v5/derivatives/liquidations/exchange/list/latest"',
  },
  {
    title: '2. Startup tier supports 1-year daily OHLCV on /v2 while /v5 daily count=365 returns misleading 1006 plan error',
    detail:
      'On our upgraded Startup key (450,000 credits/mo, 600 rpm), /v2/cryptocurrency/ohlcv/historical?id=1&time_period=daily&count=365 returns HTTP 200 (363 daily candles, 4 credits), whereas /v5/cryptocurrency/ohlcv/historical?id=1&interval=1d&count=365 returns HTTP 403 / 1006 ("subscription plan doesn\'t support this endpoint") instead of indicating a 1-month lookback cap.',
    curl: 'curl -sS -H "X-CMC_PRO_API_KEY: $CMC_API_KEY" "https://pro-api.coinmarketcap.com/v5/cryptocurrency/ohlcv/historical?id=1&interval=1d&count=365"',
  },
  {
    title: '3. /v5/cryptocurrency/ohlcv/historical array elements are unlabeled and index 4 is rolling 24h volume (not 1h volume)',
    detail:
      'Rows return 10-element arrays [open, high, low, close, volume_24h, market_cap, t_open, t_high, t_low, t_close]. Including t_high and t_low is invaluable for separating true crashes from green rally candles, while documenting that index 4 is rolling 24h volume prevents 24x denominator errors.',
    curl: 'curl -sS -H "X-CMC_PRO_API_KEY: $CMC_API_KEY" "https://pro-api.coinmarketcap.com/v5/cryptocurrency/ohlcv/historical?id=1&interval=1h&count=5"',
  },
  {
    title: '4. Parameter naming inconsistency (id vs crypto_id) across v5 endpoints',
    detail:
      'Passing ?id=1 to /v5/cryptocurrency/derivatives/market-pairs/list/latest returns HTTP 400 ("value must contain at least one of [crypto_id, crypto_symbol, crypto_slug]"), whereas /v5/cryptocurrency/ohlcv/historical requires id=1 and rejects crypto_id.',
    curl: 'curl -sS -H "X-CMC_PRO_API_KEY: $CMC_API_KEY" "https://pro-api.coinmarketcap.com/v5/cryptocurrency/derivatives/market-pairs/list/latest?crypto_id=1"',
  },
  {
    title: '5. Basic tier allows latest 24 hourly candles on /v5 OHLCV while blocking /v2 OHLCV completely with 1006',
    detail:
      'On Basic (15k credits/mo), /v5/cryptocurrency/ohlcv/historical?id=1&interval=1h&count=24 returned 200 OK (1 credit), enabling Day-1 prototyping before our Startup upgrade landed.',
    curl: 'curl -sS -H "X-CMC_PRO_API_KEY: $CMC_API_KEY" "https://pro-api.coinmarketcap.com/v5/cryptocurrency/ohlcv/historical?id=1&interval=1h&count=24"',
  },
]

export default function FeedbackPage() {
  const [copiedIdx, setCopiedIdx] = useState(null)

  function copyCurl(cmd, idx) {
    navigator.clipboard.writeText(cmd)
    setCopiedIdx(idx)
    setTimeout(() => setCopiedIdx(null), 1500)
  }

  return (
    <div className="page-stack">
      <section className="panel">
        <p className="eyebrow">DEVELOPER FEEDBACK · REPRODUCIBLE CURL LOGS</p>
        <h1>What the CoinMarketCap API Made Possible &amp; Where It Got in the Way</h1>
        <p className="muted">
          Observed directly from our Basic &amp; Startup tier probes (<code>evidence/probe/</code>) and cross-endpoint
          audits. All <code>curl</code> commands use <code>$CMC_API_KEY</code>.
        </p>

        <div className="feedback-list">
          {FINDINGS.map((f, i) => (
            <article key={i} className="mini-card">
              <div className="panel-header">
                <h3>{f.title}</h3>
                <button type="button" className="btn btn-sm" onClick={() => copyCurl(f.curl, i)}>
                  {copiedIdx === i ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copiedIdx === i ? 'Copied' : 'Copy curl'}</span>
                </button>
              </div>
              <p className="muted">{f.detail}</p>
              <pre className="code-block"><code>{f.curl}</code></pre>
            </article>
          ))}
        </div>
      </section>
    </div>
  )
}
