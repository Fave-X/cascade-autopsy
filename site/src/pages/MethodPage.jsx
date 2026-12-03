export default function MethodPage({ baseRate, meta }) {
  const cfg = meta?.config || {}
  const grid = baseRate?.grid || []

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
          <div className="mini-card">
            <span className="badge badge-incomplete">1. INCOMPLETE</span>
            <p className="muted small">
              Triggered if no liquidation snapshot exists within {cfg.max_snapshot_staleness_hours ?? 24}h of the
              trough or if volume/liquidation fields are absent (e.g., spot-only assets like LEO).
            </p>
          </div>
          <div className="mini-card">
            <span className="badge badge-flush">2. LEVERAGE FLUSH</span>
            <p className="muted small">
              Long liquidations &ge; <strong>{((cfg.long_liq_dominance ?? 0.65) * 100).toFixed(0)}%</strong> of total
              liquidations AND forced-long share &ge;{' '}
              <strong>{((cfg.liq_share_leverage_flush ?? 0.015) * 100).toFixed(2)}%</strong> of window volume.
            </p>
          </div>
          <div className="mini-card">
            <span className="badge badge-wick">3. THIN-BOOK WICK</span>
            <p className="muted small">
              Low liquidation intensity paired with bounded rebound ratio{' '}
              <code>(close - low) / (high - low)</code> &ge;{' '}
              <strong>{((cfg.wick_ratio_thin_book ?? 0.6) * 100).toFixed(0)}%</strong>.
            </p>
          </div>
          <div className="mini-card">
            <span className="badge badge-spot">4. SPOT-LED SELLING</span>
            <p className="muted small">
              Sustained selloff without heavy forced-long liquidations or immediate thin-book snapback.
            </p>
          </div>
        </div>
      </section>

      <section className="panel">
        <h2>Base-Rate Sensitivity Grid</h2>
        <p className="muted small">{baseRate?.scope_note}</p>
        <div className="table-wrap">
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
            <strong>Hourly candle volume normalization:</strong> CMC v5 1h OHLCV rows return rolling 24h volume in index 4;
            window volume is normalized as <code>(volume_24h / 24) * window_hours</code>.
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
