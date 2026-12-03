import { ArrowLeft, FileCheck2 } from 'lucide-react'
import { motion } from 'motion/react'
import EventChart from '../components/EventChart'
import { LiquidationSplitBar, SpotlightCard } from '../components/MotionPrimitives'
import { fmtPct, fmtPrice, fmtUsd, fmtUtc, verdictMeta } from '../utils/format'

export default function EventPage({ eventId, events, onOpenReceipt }) {
  const ev = events.find((e) => e.event_id === eventId) || events[0]
  if (!ev) {
    return (
      <div className="panel">
        <p className="muted">No event found.</p>
        <a href="#/" className="btn btn-sm">Back to feed</a>
      </div>
    )
  }

  const vm = verdictMeta(ev.verdict.verdict)
  const f = ev.features

  return (
    <div className="page-stack">
      <div className="breadcrumb">
        <a href="#/" className="btn btn-ghost btn-sm">
          <ArrowLeft size={14} />
          <span>All Events</span>
        </a>
        <span className="mono muted small">{ev.event_id}</span>
      </div>

      <SpotlightCard className="verdict-panel">
        <div className="verdict-header">
          <div>
            <div className="verdict-title-row">
              <h1 className="mono">{ev.symbol}</h1>
              <motion.span
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 0.22 }}
                className={`badge badge-lg ${vm.cls}`}
              >
                {vm.label}
              </motion.span>
              <span className="mono text-flush">-{fmtPct(ev.drawdown_pct)}</span>
            </div>
            <p className="lead">{ev.verdict.headline}</p>
            <p className="muted small mono">Rule triggered: {ev.verdict.rule_triggered}</p>
          </div>
        </div>

        <LiquidationSplitBar
          longShare={f.long_share}
          longUsd={fmtUsd(f.long_liq_usd)}
          shortUsd={fmtUsd(f.short_liq_usd)}
          windowLabel={`${f.liq_window_used || '24h'} window`}
        />

        <div className="stat-strip">
          <div>
            <span className="kpi-label">Peak Price</span>
            <strong className="mono">{fmtPrice(ev.peak_price)}</strong>
          </div>
          <div>
            <span className="kpi-label">Trough Price</span>
            <strong className="mono text-flush">{fmtPrice(ev.trough_price)}</strong>
          </div>
          <div>
            <span className="kpi-label">Trough Time</span>
            <strong className="mono small">{fmtUtc(ev.t_trough)}</strong>
          </div>
          <div>
            <span className="kpi-label">Perps Open Interest</span>
            <strong className="mono">{fmtUsd(f.total_open_interest)}</strong>
          </div>
          <div>
            <span className="kpi-label">VW Funding Rate</span>
            <strong className="mono">
              {f.funding_rate != null ? `${(f.funding_rate * 100).toFixed(4)}%` : 'n/a'}
            </strong>
          </div>
        </div>
      </SpotlightCard>

      <section className="panel">
        <div className="panel-header">
          <div>
            <h2>Hourly Price &amp; Volume Context</h2>
            <p className="muted small">Red markers highlight the crash trough hour from CMC v5 hourly OHLCV.</p>
          </div>
        </div>
        <EventChart event={ev} />
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <h2>Deterministic Evidence Rows</h2>
            <p className="muted small">Every figure links directly to the raw CoinMarketCap response receipt.</p>
          </div>
        </div>
        <div tabIndex={0} role="region" aria-label="Evidence rows" className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Metric</th>
                <th>Measured Value</th>
                <th>Interpretation</th>
                <th>Receipt</th>
              </tr>
            </thead>
            <tbody>
              {ev.verdict.evidence_rows.map((row, i) => (
                <tr key={i}>
                  <td><strong>{row.metric}</strong></td>
                  <td className="mono">{row.value}</td>
                  <td className="muted">{row.interpretation}</td>
                  <td>
                    {row.receipt_id ? (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onOpenReceipt(row.receipt_id)}
                      >
                        <FileCheck2 size={13} />
                        <span className="mono">{row.receipt_id.split(':').pop()}</span>
                      </button>
                    ) : (
                      <span className="muted small">n/a</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel">
        <h2>Post-Trough Recovery Division</h2>
        <div className="recovery-grid">
          {Object.entries(ev.recovery_fraction_detail || {}).map(([hrs, detail]) => (
            <div key={hrs} className="recovery-card">
              <span className="kpi-label">{hrs}h Window</span>
              <p className="mono small">{detail}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
