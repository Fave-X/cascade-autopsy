import { Check, Copy, FileCheck2, Terminal, Zap } from 'lucide-react'
import { useState } from 'react'
import EventChart from '../components/EventChart'
import { LiquidationSplitBar, SpotlightCard } from '../components/MotionPrimitives'
import { fmtPct, fmtPrice, fmtUsd, verdictMeta } from '../utils/format'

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
            <p className="eyebrow">ZERO-AUTH JUDGE DOSSIER · 60-SECOND TOUR</p>
            <h1>
              Empirical Base Rate + <em className="serif-em">Aligned</em> Crash Proof
            </h1>
            <p className="muted">
              No login or API key needed. Auditing {(meta?.total_hourly_candles || 0).toLocaleString()} CMC v5 hourly
              candles across {meta?.assets_tracked?.length || 0} assets plus {meta?.snapshot_count || 0} live
              derivatives snapshots.
            </p>
          </div>
          <a href="#/method" className="btn">Rules &amp; Sensitivity Lab</a>
        </div>

        <div className="headline-callout">
          <span className="callout-label">HEADLINE EMPIRICAL BASE RATE</span>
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
                  Flagship Aligned Flush: {flagship.symbol} -{fmtPct(flagship.drawdown_pct)}
                </h2>
                <span className={`badge ${verdictMeta(flagship.verdict.verdict).cls}`}>
                  {flagship.verdict.verdict}
                </span>
                <span className="conf-tag">{flagship.verdict.confidence}</span>
              </div>
              <p className="lead">{flagship.verdict.headline}</p>
              <p className="muted small mono">
                Peak {fmtPrice(flagship.peak_price)} &rarr; Trough {fmtPrice(flagship.trough_price)} ·
                Long Liqs {fmtUsd(flagship.features.long_liq_usd)}
              </p>
            </div>
            <div className="row-actions">
              <a href={`#/event/${encodeURIComponent(flagship.event_id)}`} className="btn btn-sm">
                Full Dossier
              </a>
              {flagship.verdict.receipt_ids?.[0] && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => onOpenReceipt(flagship.verdict.receipt_ids[0])}
                >
                  <FileCheck2 size={14} />
                  <span>Open 3D Receipt Voucher</span>
                </button>
              )}
            </div>
          </div>

          <LiquidationSplitBar
            longShare={flagship.features.long_share}
            longUsd={fmtUsd(flagship.features.long_liq_usd)}
            shortUsd={fmtUsd(flagship.features.short_liq_usd)}
            windowLabel={`${flagship.features.liq_window_used || '4h'} window · +${(flagship.features.snapshot_lag_hours || 0).toFixed(2)}h lag`}
          />

          {flagship.verdict.surge_bound_note && (
            <div className="surge-banner mono">
              <strong>3x Crash-Volume Surge Check:</strong> {flagship.verdict.surge_bound_note}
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
                  Contrast Case: {contrast.symbol} -{fmtPct(contrast.drawdown_pct)}
                </h2>
                <span className={`badge ${verdictMeta(contrast.verdict.verdict).cls}`}>
                  {contrast.verdict.verdict}
                </span>
                <span className="conf-tag">{contrast.verdict.confidence}</span>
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
              <p className="eyebrow">TEMPORAL INTEGRITY PROOF · ZERO LOOK-AHEAD BIAS</p>
              <h3>
                Why {guardedExample.symbol} -{fmtPct(guardedExample.drawdown_pct)} ({guardedExample.t_trough.slice(0, 16)}Z) Is Held in INCOMPLETE
              </h3>
              <p className="muted small">
                That crash occurred +{guardedExample.features.snapshot_lag_hours}h before our earliest live snapshot.
                Applying a later 24h liquidation window would leak subsequent crashes into the numerator — so the
                engine blocks attribution rather than fabricating certainty.
              </p>
            </div>
            <a href={`#/event/${encodeURIComponent(guardedExample.event_id)}`} className="btn btn-sm">
              Verify Guard
            </a>
          </div>
        </section>
      )}

      <section className="panel">
        <div className="panel-header">
          <div>
            <h2>1-Command Local Verification (Zero pip installs)</h2>
            <p className="muted small">Python 3.10+ standard library only. Runs all unit/integration tests and rebuilds site JSONs.</p>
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
