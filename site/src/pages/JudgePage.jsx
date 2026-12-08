import { Check, Copy, FileCheck2, Terminal, Zap } from 'lucide-react'
import { useState } from 'react'
import EventChart from '../components/EventChart'
import { LiquidationSplitBar, SpotlightCard } from '../components/MotionPrimitives'
import { confidenceLabel, fmtPct, fmtPrice, fmtUsd, verdictMeta } from '../utils/format'

const LOCAL_VERIFY_CMD = `git clone https://github.com/Fave-X/cascade-autopsy.git
cd cascade-autopsy
python -m unittest discover -s tests -v
python build_site_data.py`

const MAJOR_PRIORITY = [
  'BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'ALGO', 'ADA', 'AVAX',
  'SUI', 'NEAR', 'HYPE', 'DOGE', 'LINK', 'LTC',
]

export default function JudgePage({ events, baseRate, meta, onOpenReceipt }) {
  const [copied, setCopied] = useState(false)

  const flushEvents = events.filter((e) => e.verdict.verdict === 'LEVERAGE FLUSH')
  const flagship =
    MAJOR_PRIORITY.map((sym) => flushEvents.find((e) => e.symbol === sym)).find(Boolean) ||
    flushEvents[0] ||
    events[0]

  const contrast =
    events.find((e) => e.verdict.verdict === 'SPOT-LED SELLING') ||
    events.find((e) => e.event_id !== flagship?.event_id)

  const guardedExample = events.find((e) => e.verdict.confidence === 'LOOKAHEAD_BLOCKED')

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
            <h1>
              60-Second Project <em className="serif-em">Tour</em>
            </h1>
            <p className="muted">
              No login or API key needed. Auditing {(meta?.total_hourly_candles || 0).toLocaleString()} hourly candles
              across {meta?.assets_tracked?.length || 0} coins plus {meta?.snapshot_count || 0} live CoinMarketCap
              updates.
            </p>
          </div>
          <a href="#/method" className="btn">See How It Works</a>
        </div>

        <div className="headline-callout">
          <span className="callout-label">30-DAY RECOVERY FINDING</span>
          <p className="callout-text">{baseRate?.headline}</p>
        </div>
      </section>

      {flagship && (
        <SpotlightCard tiltMax={2.2}>
          <div className="panel-header">
            <div>
              <div className="verdict-title-row">
                <Zap size={18} className="text-flush" />
                <h2 className="mono" style={{ margin: 0 }}>
                  Featured Crash Example: {flagship.symbol} -{fmtPct(flagship.drawdown_pct)}
                </h2>
                <span className={`badge ${verdictMeta(flagship.verdict.verdict).cls}`}>
                  {flagship.verdict.verdict}
                </span>
                <span className="conf-tag">{confidenceLabel(flagship.verdict.confidence)}</span>
              </div>
              <p className="lead">{flagship.verdict.headline}</p>
              <p className="muted small mono">
                Peak {fmtPrice(flagship.peak_price)} &rarr; Low {fmtPrice(flagship.trough_price)} ·
                Forced Long Liquidations {fmtUsd(flagship.features.long_liq_usd)}
              </p>
            </div>
            <div className="row-actions">
              <a href={`#/event/${encodeURIComponent(flagship.event_id)}`} className="btn btn-sm">
                Full Details
              </a>
              {flagship.verdict.receipt_ids?.[0] && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => onOpenReceipt(flagship.verdict.receipt_ids[0])}
                >
                  <FileCheck2 size={14} />
                  <span>View Data Proof</span>
                </button>
              )}
            </div>
          </div>

          <LiquidationSplitBar
            longShare={flagship.features.long_share}
            longUsd={fmtUsd(flagship.features.long_liq_usd)}
            shortUsd={fmtUsd(flagship.features.short_liq_usd)}
            windowLabel={`${flagship.features.liq_window_used || '4h'} data · +${(flagship.features.snapshot_lag_hours || 0).toFixed(2)}h delay`}
          />

          {flagship.verdict.surge_bound_note && (
            <div className="surge-banner mono">
              <strong>Volume Stress Check:</strong> {flagship.verdict.surge_bound_note}
            </div>
          )}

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
        <SpotlightCard tiltMax={2.0}>
          <div className="panel-header">
            <div>
              <div className="verdict-title-row">
                <h2 className="mono" style={{ margin: 0 }}>
                  Spot-Selling Example: {contrast.symbol} -{fmtPct(contrast.drawdown_pct)}
                </h2>
                <span className={`badge ${verdictMeta(contrast.verdict.verdict).cls}`}>
                  {contrast.verdict.verdict}
                </span>
                <span className="conf-tag">{confidenceLabel(contrast.verdict.confidence)}</span>
              </div>
              <p className="muted">{contrast.verdict.headline}</p>
            </div>
            <a href={`#/event/${encodeURIComponent(contrast.event_id)}`} className="btn btn-sm">
              Inspect {contrast.symbol}
            </a>
          </div>
        </SpotlightCard>
      )}

      {guardedExample && (
        <section className="panel">
          <div className="panel-header" style={{ marginBottom: 0 }}>
            <div>
              <h3>
                Why We Skip Old Data: {guardedExample.symbol} -{fmtPct(guardedExample.drawdown_pct)} ({guardedExample.t_trough.slice(0, 16)}Z)
              </h3>
              <p className="muted small">
                This drop happened {guardedExample.features.snapshot_lag_hours} hours before our earliest live capture.
                Reusing later 24h liquidation numbers would contaminate the result, so the engine marks it Incomplete
                instead of guessing.
              </p>
            </div>
            <a href={`#/event/${encodeURIComponent(guardedExample.event_id)}`} className="btn btn-sm">
              Check Details
            </a>
          </div>
        </section>
      )}

      <section className="panel">
        <div className="panel-header">
          <div>
            <h2>Run &amp; Verify Locally</h2>
            <p className="muted small">Uses Python 3.10+ built-in libraries only. Runs every test and rebuilds site data.</p>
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
