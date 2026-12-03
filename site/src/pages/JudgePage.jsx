import { Check, Copy, FileCheck2, Terminal, Zap } from 'lucide-react'
import { useState } from 'react'
import EventChart from '../components/EventChart'
import { LiquidationSplitBar, SpotlightCard } from '../components/MotionPrimitives'
import { fmtPct, fmtPrice, fmtUsd, verdictMeta } from '../utils/format'

const LOCAL_VERIFY_CMD = `git clone https://github.com/Fave-X/cascade-autopsy.git
cd cascade-autopsy
python -m unittest discover -s tests -v
python build_site_data.py`

export default function JudgePage({ events, baseRate, meta, onOpenReceipt }) {
  const [copied, setCopied] = useState(false)

  const flagship =
    events.find((e) => e.symbol === 'BTC' && e.drawdown_pct >= 5) ||
    events.find((e) => e.verdict.verdict === 'LEVERAGE FLUSH') ||
    events[0]

  const contrast =
    events.find((e) => e.verdict.verdict === 'SPOT-LED SELLING') ||
    events.find((e) => e.event_id !== flagship?.event_id)

  function copyVerify() {
    navigator.clipboard.writeText(LOCAL_VERIFY_CMD)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  return (
    <div className="page-stack">
      <section className="hero-banner">
        <div className="hero-top">
          <div>
            <p className="eyebrow">ZERO-AUTH JUDGE ROUTE · 60-SECOND VERIFICATION</p>
            <h1>Live BTC Leverage Flush vs. Spot-Led Selling</h1>
            <p className="muted">
              No login, no API key needed. Backed by {meta?.snapshot_count || 0} committed CMC JSON snapshots
              and verified by deterministic Python unit tests.
            </p>
          </div>
          <a href="#/method" className="btn">See Rules &amp; Limitations</a>
        </div>

        <div className="headline-callout">
          <span className="callout-label">MEASURED HEADLINE</span>
          <p className="callout-text">{baseRate?.headline}</p>
        </div>
      </section>

      {flagship && (
        <SpotlightCard>
          <div className="panel-header">
            <div>
              <div className="verdict-title-row">
                <Zap size={18} className="text-flush" />
                <h2 className="mono">Flagship Case: {flagship.symbol} -{fmtPct(flagship.drawdown_pct)}</h2>
                <span className={`badge ${verdictMeta(flagship.verdict.verdict).cls}`}>
                  {flagship.verdict.verdict}
                </span>
              </div>
              <p className="lead">{flagship.verdict.headline}</p>
              <p className="muted small mono">
                Peak {fmtPrice(flagship.peak_price)} &rarr; Trough {fmtPrice(flagship.trough_price)} ·
                Long Liqs {fmtUsd(flagship.features.long_liq_usd)}
              </p>
            </div>
            <div className="row-actions">
              <a href={`#/event/${encodeURIComponent(flagship.event_id)}`} className="btn btn-sm">
                Full Event Autopsy
              </a>
              {flagship.verdict.receipt_ids?.[0] && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => onOpenReceipt(flagship.verdict.receipt_ids[0])}
                >
                  <FileCheck2 size={14} />
                  <span>Open CMC Receipt + curl</span>
                </button>
              )}
            </div>
          </div>

          <LiquidationSplitBar
            longShare={flagship.features.long_share}
            longUsd={fmtUsd(flagship.features.long_liq_usd)}
            shortUsd={fmtUsd(flagship.features.short_liq_usd)}
            windowLabel={`${flagship.features.liq_window_used || '24h'} window`}
          />

          <div style={{ marginTop: '1rem' }}>
            <EventChart event={flagship} />
          </div>

          <div className="evidence-mini-grid">
            {flagship.verdict.evidence_rows.map((row, idx) => (
              <div key={idx} className="mini-card">
                <span className="kpi-label">{row.metric}</span>
                <strong className="mono">{row.value}</strong>
                <p className="muted small">{row.interpretation}</p>
              </div>
            ))}
          </div>
        </SpotlightCard>
      )}

      {contrast && (
        <SpotlightCard>
          <div className="panel-header">
            <div>
              <div className="verdict-title-row">
                <h2 className="mono">Contrast Case: {contrast.symbol} -{fmtPct(contrast.drawdown_pct)}</h2>
                <span className={`badge ${verdictMeta(contrast.verdict.verdict).cls}`}>
                  {contrast.verdict.verdict}
                </span>
              </div>
              <p className="muted">{contrast.verdict.headline}</p>
            </div>
            <a href={`#/event/${encodeURIComponent(contrast.event_id)}`} className="btn btn-sm">
              Inspect {contrast.symbol}
            </a>
          </div>
        </SpotlightCard>
      )}

      <section className="panel">
        <div className="panel-header">
          <div>
            <h2>1-Command Local Verification (Zero pip installs)</h2>
            <p className="muted small">Python 3.10+ standard library only. Runs all 10 unit/integration tests and rebuilds site JSONs.</p>
          </div>
          <button type="button" className="btn btn-sm" onClick={copyVerify}>
            {copied ? <Check size={14} /> : <Copy size={14} />}
            <span>{copied ? 'Copied' : 'Copy Commands'}</span>
          </button>
        </div>
        <pre className="code-block">
          <Terminal size={14} className="code-icon" />
          <code>{LOCAL_VERIFY_CMD}</code>
        </pre>
      </section>
    </div>
  )
}
