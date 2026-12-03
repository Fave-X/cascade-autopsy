import { Check, Copy } from 'lucide-react'
import { useState } from 'react'

const FINDINGS = [
  {
    title: '1. /v5/cryptocurrency/ohlcv/historical works on Basic for latest 24 candles while /v2/cryptocurrency/ohlcv/historical returns 1006',
    detail:
      'On our Basic tier probe (15k credits/month), all /v2 OHLCV calls failed with 1006 ("subscription plan doesn\'t support this endpoint"), whereas /v5/cryptocurrency/ohlcv/historical?id=1&interval=1h&count=24 succeeded (200 OK, 1 credit) — though adding time_start or count=1000 returned 1006.',
    curl: 'curl -sS -H "X-CMC_PRO_API_KEY: $CMC_API_KEY" "https://pro-api.coinmarketcap.com/v5/cryptocurrency/ohlcv/historical?id=1&interval=1h&count=24"',
  },
  {
    title: '2. /v5/cryptocurrency/ohlcv/historical array elements are unlabeled and include rolling 24h volume + t_high/t_low',
    detail:
      'Rows return 10-element arrays [open, high, low, close, volume_24h, market_cap, t_open, t_high, t_low, t_close]. Including t_high and t_low is super helpful for separating dumps from green rally candles, though documenting that index 4 is rolling 24h volume (not 1h candle volume) prevents silent denominator bugs.',
    curl: 'curl -sS -H "X-CMC_PRO_API_KEY: $CMC_API_KEY" "https://pro-api.coinmarketcap.com/v5/cryptocurrency/ohlcv/historical?id=1&interval=1h&count=5"',
  },
  {
    title: '3. /v5/cryptocurrency/derivatives/market-pairs/list/latest expects crypto_id rather than id',
    detail:
      'Passing ?id=1 returns HTTP 400 ("value must contain at least one of [crypto_id, crypto_symbol, crypto_slug]"), whereas ?crypto_id=1 returns full funding_rate, open_interest, index_price, and index_basis across 100 perpetual pairs.',
    curl: 'curl -sS -H "X-CMC_PRO_API_KEY: $CMC_API_KEY" "https://pro-api.coinmarketcap.com/v5/cryptocurrency/derivatives/market-pairs/list/latest?crypto_id=1"',
  },
  {
    title: '4. /v5/derivatives/liquidations/cryptocurrency/list/latest exposes 1h, 4h, and 24h long/short splits cleanly',
    detail:
      'Having 1h and 4h rolling windows alongside 24h (split long vs short) enabled hour-aligned crash attribution without needing fragile manual 24h subtraction.',
    curl: 'curl -sS -H "X-CMC_PRO_API_KEY: $CMC_API_KEY" "https://pro-api.coinmarketcap.com/v5/derivatives/liquidations/cryptocurrency/list/latest"',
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
          Observed directly from our Day-1 probes (<code>evidence/probe/</code>). All <code>curl</code> commands
          use <code>$CMC_API_KEY</code> so nothing sensitive is exposed.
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
