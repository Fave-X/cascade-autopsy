import { RotateCcw, SlidersHorizontal } from 'lucide-react'
import { useMemo, useState } from 'react'
import { SpotlightCard } from '../components/MotionPrimitives'
import { verdictMeta } from '../utils/format'

export default function MethodPage({ baseRate, meta, events = [] }) {
  const cfg = meta?.config || {}
  const grid = baseRate?.grid || []

  const defaultDom = Math.round((cfg.long_liq_dominance ?? 0.65) * 100)
  const defaultLiqShare = Number(((cfg.liq_share_leverage_flush ?? 0.015) * 100).toFixed(1))

  const [domPct, setDomPct] = useState(defaultDom)
  const [liqSharePct, setLiqSharePct] = useState(defaultLiqShare)
  const [showAllChips, setShowAllChips] = useState(false)

  const simulated = useMemo(() => {
    const counts = { 'LEVERAGE FLUSH': 0, 'SPOT-LED SELLING': 0, 'THIN-BOOK WICK': 0, INCOMPLETE: 0 }
    const wickThr = cfg.wick_ratio_thin_book ?? 0.6
    const rec1Thr = cfg.recovery_1h_thin_book ?? 0.5
    const domThr = domPct / 100
    const volThr = liqSharePct / 100

    const rows = events.map((ev) => {
      const f = ev.features || {}
      let verdict = 'SPOT-LED SELLING'
      if (f.long_liq_usd == null || f.long_share == null || f.liq_share_of_vol == null) {
        verdict = 'INCOMPLETE'
      } else if (f.long_share >= domThr && f.liq_share_of_vol >= volThr) {
        verdict = 'LEVERAGE FLUSH'
      } else if (
        f.wick_ratio != null &&
        f.wick_ratio >= wickThr &&
        (f.recovery_1h == null || f.recovery_1h >= rec1Thr)
      ) {
        verdict = 'THIN-BOOK WICK'
      }
      counts[verdict] = (counts[verdict] || 0) + 1
      return { event_id: ev.event_id, symbol: ev.symbol, drawdown: ev.drawdown_pct, verdict, orig: ev.verdict.verdict }
    })

    return { counts, rows }
  }, [events, domPct, liqSharePct, cfg])

  return (
    <div className="page-stack">
      <section className="panel">
        <h1>How Every Crash Is Classified</h1>
        <p className="muted">
          Every crash goes through four clear, transparent rules with no hidden scores. If live data is missing or too
          old, Cascade Autopsy marks it <strong>Incomplete</strong> instead of guessing.
        </p>

        <div className="rules-grid">
          <SpotlightCard className="mini-card">
            <span className="badge badge-incomplete">1. INCOMPLETE</span>
            <p className="muted small">
              Used when no live update exists within {cfg.max_snapshot_staleness_hours ?? 4.25}h of the crash, or when
              a coin has no futures trading data (such as spot-only coins).
            </p>
          </SpotlightCard>
          <SpotlightCard className="mini-card">
            <span className="badge badge-flush">2. LEVERAGE FLUSH</span>
            <p className="muted small">
              Long liquidations are at least <strong>{defaultDom}%</strong> of all liquidations AND forced-long selling
              is at least <strong>{defaultLiqShare.toFixed(2)}%</strong> of trading volume.
            </p>
          </SpotlightCard>
          <SpotlightCard className="mini-card">
            <span className="badge badge-wick">3. THIN-BOOK WICK</span>
            <p className="muted small">
              Low forced liquidations combined with an immediate price bounce inside the same hour of at least{' '}
              <strong>{((cfg.wick_ratio_thin_book ?? 0.6) * 100).toFixed(0)}%</strong>.
            </p>
          </SpotlightCard>
          <SpotlightCard className="mini-card">
            <span className="badge badge-spot">4. SPOT-LED SELLING</span>
            <p className="muted small">
              Steady selling across the hour without heavy forced liquidations or an immediate bounce back.
            </p>
          </SpotlightCard>
        </div>
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <h2>
              <SlidersHorizontal size={16} style={{ verticalAlign: 'middle', marginRight: 7 }} />
              Test the Rules Yourself
            </h2>
            <p className="muted small">
              Adjust the rule thresholds below to see how stable our classifications are across live market crashes.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setDomPct(defaultDom)
              setLiqSharePct(defaultLiqShare)
            }}
          >
            <RotateCcw size={13} />
            <span>Reset Defaults</span>
          </button>
        </div>

        <div className="lab-sliders">
          <label className="lab-control">
            <span className="kpi-label">
              Long Liquidation Share &ge; <strong className="mono">{domPct}%</strong>
            </span>
            <input
              type="range"
              min="50"
              max="90"
              step="1"
              value={domPct}
              onChange={(e) => setDomPct(Number(e.target.value))}
            />
          </label>
          <label className="lab-control">
            <span className="kpi-label">
              Liquidations vs Volume &ge; <strong className="mono">{liqSharePct.toFixed(1)}%</strong>
            </span>
            <input
              type="range"
              min="0.5"
              max="5.0"
              step="0.1"
              value={liqSharePct}
              onChange={(e) => setLiqSharePct(Number(e.target.value))}
            />
          </label>
        </div>

        <div className="lab-summary">
          <span className="badge badge-flush">FLUSH: {simulated.counts['LEVERAGE FLUSH']}</span>
          <span className="badge badge-spot">SPOT-LED: {simulated.counts['SPOT-LED SELLING']}</span>
          <span className="badge badge-wick">THIN-BOOK: {simulated.counts['THIN-BOOK WICK']}</span>
          <span className="badge badge-incomplete">INCOMPLETE: {simulated.counts.INCOMPLETE}</span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShowAllChips((v) => !v)}
          >
            {showAllChips
              ? 'Verified Only'
              : `Show All (+${simulated.counts.INCOMPLETE} Incomplete)`}
          </button>
        </div>

        <div className="lab-chips">
          {(showAllChips ? simulated.rows : simulated.rows.filter((r) => r.orig !== 'INCOMPLETE')).map((r) => (
            <a
              key={r.event_id}
              href={`#/event/${encodeURIComponent(r.event_id)}`}
              className={`lab-chip ${r.verdict !== r.orig ? 'is-flipped' : ''}`}
              title={r.verdict !== r.orig ? `Changed from ${r.orig}` : 'Unchanged from default'}
            >
              <strong className="mono">{r.symbol} -{r.drawdown.toFixed(1)}%</strong>
              <span className={`badge ${verdictMeta(r.verdict).cls}`}>{r.verdict}</span>
            </a>
          ))}
        </div>
      </section>

      <section className="panel">
        <h2>30-Day Recovery Table</h2>
        <p className="muted small">Full recovery rates tested across different drop sizes and holding windows.</p>
        <div tabIndex={0} role="region" aria-label="30-day recovery table" className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Drop Size</th>
                <th>Time Window</th>
                <th>Total Drops</th>
                <th>Completed</th>
                <th>Fully Recovered</th>
                <th>Median Recovery</th>
              </tr>
            </thead>
            <tbody>
              {grid.map((row, i) => (
                <tr key={i}>
                  <td className="mono">&ge;{row.threshold_pct}%</td>
                  <td className="mono">{row.recovery_hours}h</td>
                  <td className="mono">{row.total_events}</td>
                  <td className="mono">{row.evaluated_events}</td>
                  <td className="mono">
                    {row.full_retrace_pct != null ? `${row.full_retrace_pct}% (${row.full_retrace_count})` : 'Pending'}
                  </td>
                  <td className="mono">
                    {row.median_recovery_pct != null ? `${row.median_recovery_pct}%` : 'Pending'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel">
        <h2>Important Notes &amp; Limits</h2>
        <ol className="limitations-list">
          <li>
            <strong>Live-only liquidation data:</strong> CoinMarketCap liquidation feeds do not provide historical
            lookbacks, so our automated tracker records fresh live snapshots every hour going forward.
          </li>
          <li>
            <strong>Volume stress check:</strong> CoinMarketCap hourly candles report rolling 24h volume; each verdict
            also checks a conservative <code>3x</code> crash-volume surge stress test so sensitivity stays transparent.
          </li>
          <li>
            <strong>Rally filtering:</strong> Green upward candles where the low came before the high are excluded from
            crash detection so strong rallies are never misread as drops.
          </li>
          <li>
            <strong>Informational only:</strong> Cascade Autopsy reports verifiable market measurements and is not
            financial advice.
          </li>
        </ol>
      </section>
    </div>
  )
}
