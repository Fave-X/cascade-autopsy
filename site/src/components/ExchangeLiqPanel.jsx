import {
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
} from 'chart.js'
import { AlertTriangle, FileCheck2 } from 'lucide-react'
import { motion } from 'motion/react'
import { useState } from 'react'
import { Line } from 'react-chartjs-2'
import { fmtHourLabel, fmtUsd } from '../utils/format'

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  LineController,
  Tooltip,
  Legend
)

export default function ExchangeLiqPanel({ venues, onOpenReceipt }) {
  const [windowMode, setWindowMode] = useState('24h')
  const [hideAnomalies, setHideAnomalies] = useState(true)

  if (!venues || !venues.latest_exchange_liquidations?.length) return null

  const anomalies = venues.anomalies || []
  const filtered = venues.latest_exchange_liquidations.filter(
    (ex) => !hideAnomalies || !ex.anomaly_flag
  )
  const exchanges = [...filtered].sort((a, b) =>
    windowMode === '4h' ? b.total_4h - a.total_4h : b.total_24h - a.total_24h
  )
  const grandTotal = exchanges.reduce(
    (acc, ex) => acc + (windowMode === '4h' ? ex.total_4h : ex.total_24h),
    0
  )
  const series = venues.snapshot_series || []

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <p className="eyebrow">CROSS-ENDPOINT VENUE AUDIT · LIQUIDATIONS vs. REPORTED OI</p>
          <h2>Where the Cascade Hit Across Exchanges</h2>
          <p className="muted small">
            {hideAnomalies && venues.top_verified_venue_name ? (
              <>
                Top OI-verified venue (<strong>{venues.top_verified_venue_name}</strong>) absorbed{' '}
                <strong className="mono">{venues.top_verified_share_24h_pct}%</strong> of verified 24h exchange
                liquidations ({fmtUsd(venues.verified_24h_usd)}).
              </>
            ) : (
              <>
                Raw feed total: {fmtUsd(venues.total_24h_usd)} across {exchanges.length} exchanges.
              </>
            )}
          </p>
        </div>
        <div className="filters">
          {anomalies.length > 0 && (
            <div className="pill-group" role="group" aria-label="Anomaly filter">
              <button
                type="button"
                className={`pill-btn ${hideAnomalies ? 'is-active' : ''}`}
                onClick={() => setHideAnomalies(true)}
              >
                Verified OI Only
              </button>
              <button
                type="button"
                className={`pill-btn ${!hideAnomalies ? 'is-active' : ''}`}
                onClick={() => setHideAnomalies(false)}
              >
                Raw Feed (+{anomalies.length} Flagged)
              </button>
            </div>
          )}
          <div className="pill-group" role="group" aria-label="Exchange liquidation window">
            <button
              type="button"
              className={`pill-btn ${windowMode === '4h' ? 'is-active' : ''}`}
              onClick={() => setWindowMode('4h')}
            >
              4h
            </button>
            <button
              type="button"
              className={`pill-btn ${windowMode === '24h' ? 'is-active' : ''}`}
              onClick={() => setWindowMode('24h')}
            >
              24h
            </button>
          </div>
          {venues.exchange_receipt_id && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onOpenReceipt(venues.exchange_receipt_id)}
            >
              <FileCheck2 size={13} />
              <span>Receipt</span>
            </button>
          )}
        </div>
      </div>

      {anomalies.map((a, idx) => (
        <div key={idx} className="anomaly-callout">
          <strong className="mono text-flush">
            <AlertTriangle size={14} style={{ verticalAlign: 'text-bottom', marginRight: 5 }} />
            {a.name}: {a.flag}
          </strong>
          <div className="muted small mono" style={{ marginTop: 3 }}>
            Reported 24h liquidations: {fmtUsd(a.total_24h)} ({a.long_share_24h != null ? `${(a.long_share_24h * 100).toFixed(2)}% longs` : 'n/a'}) ·
            CMC reported OI: {a.reported_oi_usd != null ? fmtUsd(a.reported_oi_usd) : 'absent from top-100 derivs'} ·
            Cross-checked against /v5/exchange/derivatives/list (documented in FEEDBACK.md).
          </div>
        </div>
      ))}

      <div className="venue-bars">
        {exchanges.map((ex) => {
          const total = windowMode === '4h' ? ex.total_4h : ex.total_24h
          const longVal = windowMode === '4h' ? ex.long_4h : ex.long_24h
          const shareOfAll = grandTotal > 0 ? (total / grandTotal) * 100 : 0
          const longRatio = total > 0 ? (longVal / total) * 100 : 0
          const longBarWidth = (shareOfAll * longRatio) / 100
          const shortBarWidth = Math.max(0, shareOfAll - longBarWidth)

          return (
            <div key={ex.exchange_id} className="venue-bar-row">
              <div className="venue-meta">
                <span>
                  <strong className="mono">{ex.name}</strong>
                  {ex.anomaly_flag && <span className="badge badge-flush" style={{ marginLeft: 6 }}>FLAG</span>}
                </span>
                <span className="muted small mono">{shareOfAll.toFixed(1)}%</span>
              </div>
              <div className="venue-track" title={`${ex.name}: ${fmtUsd(total)} (${longRatio.toFixed(1)}% longs)`}>
                <motion.div
                  className="venue-fill-long"
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.max(longBarWidth, total > 0 ? 0.6 : 0)}%` }}
                  transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                />
                <motion.div
                  className="venue-fill-short"
                  initial={{ width: 0 }}
                  animate={{ width: `${shortBarWidth}%` }}
                  transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                />
              </div>
              <div className="venue-amount mono small">
                {fmtUsd(total)} <span className="muted">({longRatio.toFixed(0)}%L)</span>
              </div>
            </div>
          )
        })}
      </div>

      {series.length >= 2 && (
        <div className="trajectory-box">
          <div className="panel-header" style={{ marginBottom: '0.5rem' }}>
            <div>
              <h3>Live Snapshot Trajectory ({series.length} Hourly Captures)</h3>
              <p className="muted small">Tracks BTC Open Interest vs. rolling 4h long liquidations across CI runs.</p>
            </div>
          </div>
          <div className="trajectory-chart">
            <Line
              data={{
                labels: series.map((s) => fmtHourLabel(s.captured_at)),
                datasets: [
                  {
                    label: 'BTC Perp OI ($B)',
                    data: series.map((s) => (s.btc_oi_usd != null ? Number((s.btc_oi_usd / 1e9).toFixed(2)) : null)),
                    borderColor: '#111317',
                    backgroundColor: 'rgba(17, 19, 23, 0.08)',
                    yAxisID: 'y',
                    tension: 0.2,
                  },
                  {
                    label: 'BTC 4h Long Liqs ($M)',
                    data: series.map((s) => (s.btc_long_liq_4h != null ? Number((s.btc_long_liq_4h / 1e6).toFixed(1)) : null)),
                    borderColor: '#c81e32',
                    backgroundColor: 'rgba(200, 30, 50, 0.12)',
                    yAxisID: 'y1',
                    tension: 0.2,
                  },
                ],
              }}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { labels: { color: '#2b303b', boxWidth: 12 } } },
                scales: {
                  x: { ticks: { color: '#5d6472' }, grid: { color: 'rgba(17,19,23,0.06)' } },
                  y: {
                    position: 'left',
                    ticks: { color: '#111317', callback: (v) => `$${v}B` },
                    grid: { color: 'rgba(17,19,23,0.06)' },
                  },
                  y1: {
                    position: 'right',
                    ticks: { color: '#c81e32', callback: (v) => `$${v}M` },
                    grid: { drawOnChartArea: false },
                  },
                },
              }}
            />
          </div>
        </div>
      )}
    </section>
  )
}
