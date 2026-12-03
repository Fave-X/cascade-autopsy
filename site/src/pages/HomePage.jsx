import { useMemo, useState } from 'react'
import { ArrowRight, FileCheck2, Zap } from 'lucide-react'
import { fmtPct, fmtPrice, fmtUsd, fmtUtc, verdictMeta } from '../utils/format'

export default function HomePage({ events, baseRate, meta, onOpenReceipt }) {
  const [minThreshold, setMinThreshold] = useState('all')
  const [verdictFilter, setVerdictFilter] = useState('all')
  const [assetFilter, setAssetFilter] = useState('all')

  const assets = useMemo(
    () => Array.from(new Set(events.map((e) => e.symbol))).sort(),
    [events]
  )

  const filtered = useMemo(() => {
    return events.filter((e) => {
      if (minThreshold === '5' && e.drawdown_pct < 5) return false
      if (verdictFilter !== 'all' && e.verdict.verdict !== verdictFilter) return false
      if (assetFilter !== 'all' && e.symbol !== assetFilter) return false
      return true
    })
  }, [events, minThreshold, verdictFilter, assetFilter])

  const counts = useMemo(() => {
    const map = { 'LEVERAGE FLUSH': 0, 'SPOT-LED SELLING': 0, 'THIN-BOOK WICK': 0, INCOMPLETE: 0 }
    for (const e of events) map[e.verdict.verdict] = (map[e.verdict.verdict] || 0) + 1
    return map
  }, [events])

  return (
    <div className="page-stack">
      <section className="hero-banner">
        <div className="hero-top">
          <div>
            <p className="eyebrow">DETERMINISTIC CRASH ADJUDICATOR · MARKETS &amp; TRADING TOOLS</p>
            <h1>Every big dump gets one verdict — with the CoinMarketCap rows that prove it.</h1>
          </div>
          <a href="#/judge" className="btn btn-primary">
            <Zap size={16} />
            <span>60s Judge Tour</span>
          </a>
        </div>

        <div className="headline-callout">
          <span className="callout-label">HEADLINE BASE RATE</span>
          <p className="callout-text">{baseRate?.headline}</p>
        </div>
      </section>

      <section className="kpi-grid">
        <div className="kpi-card">
          <span className="kpi-label">Events Adjudicated</span>
          <strong className="kpi-value mono">{events.length}</strong>
          <span className="kpi-sub">Across {meta?.assets_tracked?.length || 0} top assets</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Leverage Flushes</span>
          <strong className="kpi-value mono text-flush">{counts['LEVERAGE FLUSH']}</strong>
          <span className="kpi-sub">Forced liquidation cascades</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Spot-Led / Wick / Incomplete</span>
          <strong className="kpi-value mono">
            {counts['SPOT-LED SELLING']} / {counts['THIN-BOOK WICK']} / {counts.INCOMPLETE}
          </strong>
          <span className="kpi-sub">Never guessed when data is missing</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Committed Snapshots</span>
          <strong className="kpi-value mono">{meta?.snapshot_count || 0}</strong>
          <span className="kpi-sub">{meta?.total_credits_used || 0} CMC credits logged</span>
        </div>
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <h2>Adjudicated Crash Feed</h2>
            <p className="muted">Click any event for price + liquidation breakdown, or inspect the SHA-256 CMC receipt directly.</p>
          </div>
          <div className="filters">
            <select aria-label="Filter drawdown threshold" value={minThreshold} onChange={(e) => setMinThreshold(e.target.value)}>
              <option value="all">All Drops (&ge;3%)</option>
              <option value="5">Major Crashes (&ge;5%)</option>
            </select>
            <select aria-label="Filter verdict" value={verdictFilter} onChange={(e) => setVerdictFilter(e.target.value)}>
              <option value="all">All Verdicts</option>
              <option value="LEVERAGE FLUSH">LEVERAGE FLUSH</option>
              <option value="SPOT-LED SELLING">SPOT-LED SELLING</option>
              <option value="THIN-BOOK WICK">THIN-BOOK WICK</option>
              <option value="INCOMPLETE">INCOMPLETE</option>
            </select>
            <select aria-label="Filter asset" value={assetFilter} onChange={(e) => setAssetFilter(e.target.value)}>
              <option value="all">All Assets</option>
              {assets.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Asset</th>
                <th>Trough (UTC)</th>
                <th>Drawdown</th>
                <th>Verdict</th>
                <th>Long Liq (Window)</th>
                <th>Liq / Vol</th>
                <th>6h Recovery</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((ev) => {
                const vm = verdictMeta(ev.verdict.verdict)
                const f = ev.features
                const rec6 = ev.recovery_by_window?.['6']
                const firstRid = ev.verdict.receipt_ids?.[0]
                return (
                  <tr key={ev.event_id}>
                    <td>
                      <strong className="mono">{ev.symbol}</strong>
                      <div className="muted small mono">
                        {fmtPrice(ev.peak_price)} &rarr; {fmtPrice(ev.trough_price)}
                      </div>
                    </td>
                    <td className="mono small">{fmtUtc(ev.t_trough)}</td>
                    <td className="mono text-flush">-{fmtPct(ev.drawdown_pct)}</td>
                    <td>
                      <span className={`badge ${vm.cls}`}>{vm.label}</span>
                    </td>
                    <td className="mono">
                      {fmtUsd(f.long_liq_usd)}
                      <div className="muted small">{f.liq_window_used || 'n/a'} · {f.long_share != null ? `${(f.long_share * 100).toFixed(0)}% longs` : 'n/a'}</div>
                    </td>
                    <td className="mono">
                      {f.liq_share_of_vol != null ? `${(f.liq_share_of_vol * 100).toFixed(2)}%` : 'n/a'}
                    </td>
                    <td className="mono">
                      {rec6 != null ? `${(rec6 * 100).toFixed(1)}%` : 'Pending'}
                    </td>
                    <td>
                      <div className="row-actions">
                        <a href={`#/event/${encodeURIComponent(ev.event_id)}`} className="btn btn-sm">
                          <span>Autopsy</span>
                          <ArrowRight size={13} />
                        </a>
                        {firstRid && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => onOpenReceipt(firstRid)}
                            title="Inspect CMC API Receipt"
                          >
                            <FileCheck2 size={13} />
                            <span>Receipt</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="muted center">
                    No events match the selected filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
