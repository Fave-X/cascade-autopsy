import { ArrowLeft, Check, Copy, FileCheck2 } from 'lucide-react'
import { motion } from 'motion/react'
import { useState } from 'react'
import EventChart from '../components/EventChart'
import { LiquidationSplitBar, SpotlightCard } from '../components/MotionPrimitives'
import { fmtPct, fmtPrice, fmtUsd, fmtUtc, verdictMeta } from '../utils/format'

export default function EventPage({ eventId, events, venues, onOpenReceipt }) {
  const [copiedPost, setCopiedPost] = useState(false)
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
  const topVenues = ev.top_venues?.length
    ? ev.top_venues
    : venues?.asset_top_venues?.[ev.symbol]?.venues || []
  const venueReceiptId = ev.venue_receipt_id || venues?.asset_top_venues?.[ev.symbol]?.receipt_id

  function copyXSummary() {
    const share = f.long_share != null ? `${(f.long_share * 100).toFixed(1)}% longs` : 'price-only'
    const text = `${ev.symbol} -${fmtPct(ev.drawdown_pct)} (${fmtPrice(ev.peak_price)} -> ${fmtPrice(ev.trough_price)}) -> ${ev.verdict.verdict} [${ev.verdict.confidence}]: ${fmtUsd(f.long_liq_usd)} long liqs (${share}). Verified via @CoinMarketCap API SHA-256 receipts. #BuildwithCMC`
    navigator.clipboard.writeText(text)
    setCopiedPost(true)
    setTimeout(() => setCopiedPost(false), 1800)
  }

  return (
    <div className="page-stack">
      <div className="breadcrumb">
        <a href="#/" className="btn btn-sm">
          <ArrowLeft size={14} />
          <span>Back to Ledger</span>
        </a>
        <div className="row-actions">
          <button type="button" className="btn btn-sm" onClick={copyXSummary}>
            {copiedPost ? <Check size={13} /> : <Copy size={13} />}
            <span>{copiedPost ? 'Copied X Summary' : 'Copy X Summary'}</span>
          </button>
          <span className="mono muted small">{ev.event_id}</span>
        </div>
      </div>

      <SpotlightCard className="verdict-panel" tiltMax={2.5}>
        <div className="verdict-header">
          <div>
            <div className="verdict-title-row">
              <h1 className="mono" style={{ margin: 0 }}>{ev.symbol}</h1>
              <motion.span
                initial={{ scale: 1.2, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                className={`badge badge-lg ${vm.cls}`}
              >
                {vm.label}
              </motion.span>
              <span className="conf-tag">{ev.verdict.confidence}</span>
              <span className="mono text-flush" style={{ fontWeight: 700, fontSize: '1.25rem' }}>
                -{fmtPct(ev.drawdown_pct)}
              </span>
            </div>
            <p className="lead">{ev.verdict.headline}</p>
            <p className="muted small mono">Rule triggered: {ev.verdict.rule_triggered}</p>
          </div>
        </div>

        <LiquidationSplitBar
          longShare={f.long_share}
          longUsd={fmtUsd(f.long_liq_usd)}
          shortUsd={fmtUsd(f.short_liq_usd)}
          windowLabel={`${f.liq_window_used || 'n/a'} window · ${f.snapshot_lag_hours != null ? `+${f.snapshot_lag_hours.toFixed(2)}h capture lag` : 'unattributed'}`}
        />

        {ev.verdict.surge_bound_note && (
          <div className="surge-banner mono">
            <strong>Denominator Stress Bound:</strong> {ev.verdict.surge_bound_note}
          </div>
        )}

        <div className="stat-strip">
          <div>
            <span className="kpi-label">Peak Price</span>
            <strong className="mono">{fmtPrice(ev.peak_price)}</strong>
          </div>
          <div>
            <span className="kpi-label">Trough Price (t_low)</span>
            <strong className="mono text-flush">{fmtPrice(ev.trough_price)}</strong>
          </div>
          <div>
            <span className="kpi-label">Trough Timestamp</span>
            <strong className="mono small">{fmtUtc(ev.t_trough)}</strong>
          </div>
          <div>
            <span className="kpi-label">Perps OI ({ev.verdict.oi_corroboration})</span>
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
            <p className="eyebrow">CMC v5 HOURLY OHLCV · INTRABAR t_high / t_low VERIFIED</p>
            <h2>Hourly Price &amp; Volume Context</h2>
            <p className="muted small">
              Crimson markers denote the exact crash trough hour. Hover any candle to inspect intrabar{' '}
              <code>t_high</code> and <code>t_low</code> timestamps.
            </p>
          </div>
        </div>
        <EventChart event={ev} />
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <h2>Deterministic Evidence Rows</h2>
            <p className="muted small">Click any voucher button to open the 3D-flipping CoinMarketCap audit receipt.</p>
          </div>
        </div>
        <div tabIndex={0} role="region" aria-label="Evidence rows" className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Metric</th>
                <th>Measured Value</th>
                <th>Interpretation</th>
                <th>Audit Voucher</th>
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

      {topVenues.length > 0 && (
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2>Top {ev.symbol} Perpetual Venues by Open Interest</h2>
              <p className="muted small">
                Extracted from CMC derivatives market pairs (funding rate, OI, and index basis per venue).
              </p>
            </div>
            {venueReceiptId && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onOpenReceipt(venueReceiptId)}
              >
                <FileCheck2 size={13} />
                <span>Perp Pairs Voucher</span>
              </button>
            )}
          </div>
          <div tabIndex={0} role="region" aria-label="Top perpetual venues" className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Exchange</th>
                  <th>Pair</th>
                  <th>Open Interest</th>
                  <th>24h Volume</th>
                  <th>Funding Rate</th>
                  <th>Index Basis</th>
                </tr>
              </thead>
              <tbody>
                {topVenues.map((v, idx) => (
                  <tr key={`${v.exchange_name}-${v.market_pair_symbol}-${idx}`}>
                    <td><strong>{v.exchange_name}</strong></td>
                    <td className="mono">{v.market_pair_symbol}</td>
                    <td className="mono">{fmtUsd(v.open_interest)}</td>
                    <td className="mono">{fmtUsd(v.volume_24h)}</td>
                    <td className="mono">
                      {v.funding_rate != null ? `${(v.funding_rate * 100).toFixed(4)}%` : 'n/a'}
                    </td>
                    <td className="mono">
                      {v.index_basis != null ? `${(v.index_basis * 100).toFixed(4)}%` : 'n/a'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="panel">
        <h2>Post-Trough Recovery Division</h2>
        <div className="recovery-grid">
          {Object.entries(ev.recovery_fraction_detail || {}).map(([hrs, detail]) => (
            <div key={hrs} className="recovery-card">
              <span className="kpi-label">{hrs}h Horizon</span>
              <p className="mono small">{detail}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
