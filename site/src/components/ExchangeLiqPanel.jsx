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
import { FileCheck2 } from 'lucide-react'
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

  if (!venues || !venues.latest_exchange_liquidations?.length) return null

  const exchanges = [...venues.latest_exchange_liquidations].sort((a, b) =>
    windowMode === '4h' ? b.total_4h - a.total_4h : b.total_24h - a.total_24h
  )
  const grandTotal = windowMode === '4h' ? venues.total_4h_usd : venues.total_24h_usd
  const series = venues.snapshot_series || []

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <p className="eyebrow">VENUE CONCENTRATION · /v5/derivatives/liquidations/exchange/list/latest</p>
          <h2>Where the Cascade Hit Across Exchanges</h2>
          <p className="muted small">
            Top venue ({venues.top_venue_name}) absorbed{' '}
            <strong className="mono">{venues.top_venue_share_24h_pct}%</strong> of tracked 24h exchange
            liquidations ({fmtUsd(venues.total_24h_usd)} total).
          </p>
        </div>
        <div className="filters">
          <div className="pill-group" role="group" aria-label="Exchange liquidation window">
            <button
              type="button"
              className={`pill-btn ${windowMode === '4h' ? 'is-active' : ''}`}
              onClick={() => setWindowMode('4h')}
            >
              4h Window
            </button>
            <button
              type="button"
              className={`pill-btn ${windowMode === '24h' ? 'is-active' : ''}`}
              onClick={() => setWindowMode('24h')}
            >
              24h Window
            </button>
          </div>
          {venues.exchange_receipt_id && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onOpenReceipt(venues.exchange_receipt_id)}
            >
              <FileCheck2 size={13} />
              <span>Exchange Receipt</span>
            </button>
          )}
        </div>
      </div>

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
                <strong className="mono">{ex.name}</strong>
                <span className="muted small mono">{shareOfAll.toFixed(1)}%</span>
              </div>
              <div className="venue-track" title={`${ex.name}: ${fmtUsd(total)} (${longRatio.toFixed(1)}% longs)`}>
                <motion.div
                  className="venue-fill-long"
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.max(longBarWidth, total > 0 ? 0.6 : 0)}%` }}
                  transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                />
                <motion.div
                  className="venue-fill-short"
                  initial={{ width: 0 }}
                  animate={{ width: `${shortBarWidth}%` }}
                  transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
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
                    borderColor: '#38bdf8',
                    backgroundColor: 'rgba(56, 189, 248, 0.15)',
                    yAxisID: 'y',
                    tension: 0.2,
                  },
                  {
                    label: 'BTC 4h Long Liqs ($M)',
                    data: series.map((s) => (s.btc_long_liq_4h != null ? Number((s.btc_long_liq_4h / 1e6).toFixed(1)) : null)),
                    borderColor: '#ff3b5c',
                    backgroundColor: 'rgba(255, 59, 92, 0.15)',
                    yAxisID: 'y1',
                    tension: 0.2,
                  },
                ],
              }}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { labels: { color: '#cbd5e1', boxWidth: 12 } } },
                scales: {
                  x: { ticks: { color: '#94a3b8' }, grid: { color: 'rgba(255,255,255,0.06)' } },
                  y: {
                    position: 'left',
                    ticks: { color: '#38bdf8', callback: (v) => `$${v}B` },
                    grid: { color: 'rgba(255,255,255,0.06)' },
                  },
                  y1: {
                    position: 'right',
                    ticks: { color: '#ff3b5c', callback: (v) => `$${v}M` },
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
