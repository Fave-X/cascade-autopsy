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
        <p className="eyebrow">METHODOLOGY · DETERMINISTIC RULES (NO BLACK-BOX SCORES)</p>
        <h1>How Cascade Autopsy Adjudicates Every Crash</h1>
        <p className="muted">
          Every dump goes through four ordered, inspectable gates. When CoinMarketCap data is missing or stale,
          the engine explicitly emits <strong>INCOMPLETE</strong> instead of guessing.
        </p>

        <div className="rules-grid">
          <SpotlightCard className="mini-card">
            <span className="badge badge-incomplete">1. INCOMPLETE</span>
            <p className="muted small">
              Triggered if no liquidation snapshot exists within {cfg.max_snapshot_staleness_hours ?? 24}h of the
              trough or if volume/liquidation fields are absent (e.g., spot-only assets like LEO).
            </p>
          </SpotlightCard>
          <SpotlightCard className="mini-card">
            <span className="badge badge-flush">2. LEVERAGE FLUSH</span>
            <p className="muted small">
              Long liquidations &ge; <strong>{defaultDom}%</strong> of total liquidations AND forced-long share &ge;{' '}
              <strong>{defaultLiqShare.toFixed(2)}%</strong> of window volume.
            </p>
          </SpotlightCard>
          <SpotlightCard className="mini-card">
            <span className="badge badge-wick">3. THIN-BOOK WICK</span>
            <p className="muted small">
              Low liquidation intensity paired with bounded rebound ratio{' '}
              <code>(close - low) / (high - low)</code> &ge;{' '}
              <strong>{((cfg.wick_ratio_thin_book ?? 0.6) * 100).toFixed(0)}%</strong>.
            </p>
          </SpotlightCard>
          <SpotlightCard className="mini-card">
            <span className="badge badge-spot">4. SPOT-LED SELLING</span>
            <p className="muted small">
              Sustained selloff without heavy forced-long liquidations or immediate thin-book snapback.
            </p>
          </SpotlightCard>
        </div>
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <p className="eyebrow">
              <SlidersHorizontal size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />
              INTERACTIVE THRESHOLD SENSITIVITY LAB
            </p>
            <h2>Stress-Test the Adjudicator Live</h2>
            <p className="muted small">
              Adjust the deterministic thresholds below to verify our classifications are robust—not cherry-picked.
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
              Long Liquidation Dominance &ge; <strong className="mono">{domPct}%</strong>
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
              Long Liq / Window Volume &ge; <strong className="mono">{liqSharePct.toFixed(1)}%</strong>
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
          <span className="badge badge-wick">WICK: {simulated.counts['THIN-BOOK WICK']}</span>
          <span className="badge badge-incomplete">INCOMPLETE: {simulated.counts.INCOMPLETE}</span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShowAllChips((v) => !v)}
          >
            {showAllChips
              ? 'Time-Aligned Only'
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
        <h2>Base-Rate Sensitivity Grid</h2>
        <p className="muted small">{baseRate?.scope_note}</p>
        <div tabIndex={0} role="region" aria-label="Sensitivity grid" className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Drawdown &ge; X%</th>
                <th>Recovery Horizon</th>
                <th>Detected Dumps</th>
                <th>Evaluated (Elapsed)</th>
                <th>Full Retrace (&ge;99%)</th>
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
        <h2>Explicit Limitations</h2>
        <ol className="limitations-list">
          <li>
            <strong>Latest-only derivatives feeds:</strong> CMC liquidations and derivatives market pairs cannot be
            backfilled historically. We run an hourly GitHub Actions snapshotter so live attribution accrues forward.
          </li>
          <li>
            <strong>Hourly candle volume normalization &amp; 3x surge bound:</strong> CMC v5 1h OHLCV rows return rolling
            24h volume in index 4; baseline window volume is normalized as <code>(volume_24h / 24) * window_hours</code>.
            Because real panic candles trade above average volume, each verdict also checks a conservative{' '}
            <code>3x</code> crash-volume surge lower bound (<code>liq_share_3x_surge</code>) and tags events{' '}
            <code>SURGE-ROBUST</code> or <code>VOLUME-SENSITIVE</code>.
          </li>
          <li>
            <strong>Rally-candle exclusion:</strong> Using CMC v5 <code>t_high</code> and <code>t_low</code>, green
            candles where the low preceded the high are evaluated from <code>open -&gt; low</code> so upward rallies are
            never misflagged as crashes.
          </li>
          <li>
            <strong>Measurement tool only:</strong> Cascade Autopsy reports verifiable market mechanics and is not
            financial advice.
          </li>
        </ol>
      </section>
    </div>
  )
}
