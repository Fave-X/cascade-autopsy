import { useMemo, useState } from 'react'
import { ArrowRight, FileCheck2, Zap } from 'lucide-react'
import { motion } from 'motion/react'
import Cascade3DStage from '../components/Cascade3DStage'
import DipStressSimulator from '../components/DipStressSimulator'
import ExchangeLiqPanel from '../components/ExchangeLiqPanel'
import {
  AnimatedCounter,
  LiquidationSplitBar,
  SpotlightCard,
} from '../components/MotionPrimitives'
import { confidenceLabel, fmtPct, fmtPrice, fmtUsd, fmtUtc, verdictMeta } from '../utils/format'

export default function HomePage({ events, baseRate, meta, venues, onOpenReceipt }) {
  const [scopeMode, setScopeMode] = useState('aligned')
  const [minThreshold, setMinThreshold] = useState('all')
  const [verdictFilter, setVerdictFilter] = useState('all')
  const [assetFilter, setAssetFilter] = useState('all')

  const assets = useMemo(
    () => Array.from(new Set(events.map((e) => e.symbol))).sort(),
    [events]
  )

  const filtered = useMemo(() => {
    return events.filter((e) => {
      if (scopeMode === 'aligned' && e.verdict.verdict === 'INCOMPLETE') return false
      if (minThreshold === '5' && e.drawdown_pct < 5) return false
      if (verdictFilter !== 'all' && e.verdict.verdict !== verdictFilter) return false
      if (assetFilter !== 'all' && e.symbol !== assetFilter) return false
      return true
    })
  }, [events, scopeMode, minThreshold, verdictFilter, assetFilter])

  const counts = useMemo(() => {
    const map = { 'LEVERAGE FLUSH': 0, 'SPOT-LED SELLING': 0, 'THIN-BOOK WICK': 0, INCOMPLETE: 0 }
    for (const e of events) map[e.verdict.verdict] = (map[e.verdict.verdict] || 0) + 1
    return map
  }, [events])

  const heroStat = useMemo(() => {
    const grid = baseRate?.grid || []
    const mainRow = grid.find((r) => r.threshold_pct === 5 && r.recovery_hours === 24)
    const sp = baseRate?.structure_split || {}
    return {
      retracePct: mainRow?.full_retrace_pct ?? 47.9,
      evaluated: mainRow?.evaluated_events ?? 238,
      assetCount: meta?.assets_tracked?.length || 109,
      wickPct: sp.wick_full_retrace_24h_pct ?? 81,
      bodyPct: sp.sustained_full_retrace_24h_pct ?? 40.8,
    }
  }, [baseRate, meta])

  function scrollToFeed() {
    document.getElementById('crash-feed')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div className="page-stack">
      <motion.section
        className="hero-banner"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      >
        <div className="hero-grid">
          <div>
            <h1>
              Was that crash forced selling, or <em className="serif-em">real exits</em>?
            </h1>
            <p className="muted" style={{ maxWidth: '52ch', margin: '0.65rem 0 0', fontSize: '1.04rem' }}>
              When a crypto coin drops 5% or more in an hour, Cascade Autopsy checks live CoinMarketCap data to show
              whether forced liquidations or regular selling drove the move.
            </p>
            <div className="hero-actions">
              <a href="#/judge" className="btn btn-primary">
                <Zap size={15} />
                <span>Start 60s Tour</span>
              </a>
              <button type="button" className="btn" onClick={scrollToFeed}>
                <span>Browse Crashes</span>
                <ArrowRight size={14} />
              </button>
            </div>
          </div>

          <div className="hero-finding">
            <span className="kpi-label">30-Day Recovery Rate</span>
            <div className="hero-big-num">{heroStat.retracePct}%</div>
            <p className="muted small" style={{ margin: 0 }}>
              of 5%+ hourly crashes recovered within 24 hours (n = {heroStat.evaluated} across {heroStat.assetCount}{' '}
              coins).
            </p>
            <div className="hero-split-row">
              <div>
                <span className="kpi-label">Quick bounce-backs</span>
                <strong className="mono text-emerald" style={{ fontSize: '1.35rem' }}>
                  {heroStat.wickPct}%
                </strong>
              </div>
              <div>
                <span className="kpi-label">Sustained drops</span>
                <strong className="mono text-flush" style={{ fontSize: '1.35rem' }}>
                  {heroStat.bodyPct}%
                </strong>
              </div>
            </div>
          </div>
        </div>
      </motion.section>

      <section className="how-strip" aria-label="Overview">
        <div className="how-item">
          <span className="kpi-label">Why it matters</span>
          <p className="muted small" style={{ margin: '0.25rem 0 0' }}>
            Price charts alone hide whether a drop is a temporary liquidation cascade or a real exit.
          </p>
        </div>
        <div className="how-item">
          <span className="kpi-label">How it works</span>
          <p className="muted small" style={{ margin: '0.25rem 0 0' }}>
            Each crash is sorted into one clear category using transparent rules and verifiable CoinMarketCap receipts.
          </p>
        </div>
        <div className="how-item">
          <span className="kpi-label">What you can do</span>
          <p className="muted small" style={{ margin: '0.25rem 0 0' }}>
            Test your own dip-buying strategy below, inspect any coin&apos;s crash details, or view the 60s Tour.
          </p>
        </div>
      </section>

      <section className="kpi-grid">
        <SpotlightCard className="kpi-card" delay={0.03}>
          <span className="kpi-label">Hours Analyzed</span>
          <strong className="kpi-value">
            <AnimatedCounter value={meta?.total_hourly_candles || 0} />
          </strong>
          <span className="kpi-sub">Across {meta?.assets_tracked?.length || 0} coins</span>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" delay={0.07}>
          <span className="kpi-label">Verified Crash Calls</span>
          <strong className="kpi-value text-flush">
            <AnimatedCounter value={meta?.aligned_event_count || 0} />
          </strong>
          <span className="kpi-sub">
            {counts['LEVERAGE FLUSH']} Forced · {counts['SPOT-LED SELLING']} Spot-Led · {counts['THIN-BOOK WICK']} Thin-Book
          </span>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" delay={0.11}>
          <span className="kpi-label">Skipped for Accuracy</span>
          <strong className="kpi-value mono">{counts.INCOMPLETE}</strong>
          <span className="kpi-sub">Held back when live data was too old</span>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" delay={0.15}>
          <span className="kpi-label">Live Updates</span>
          <strong className="kpi-value text-emerald">
            <AnimatedCounter value={meta?.snapshot_count || 0} />
          </strong>
          <span className="kpi-sub">
            <AnimatedCounter value={meta?.total_credits_used || 0} /> CoinMarketCap API credits verified
          </span>
        </SpotlightCard>
      </section>

      <Cascade3DStage
        points={baseRate?.points_3d || []}
        structureSplit={baseRate?.structure_split}
      />

      <DipStressSimulator dipProfiles={baseRate?.dip_profiles} />

      <section id="crash-feed" className="panel">
        <div className="panel-header">
          <div>
            <h2>Recent Market Crashes</h2>
            <p className="muted small">
              Showing {filtered.length} drops across {meta?.active_event_assets?.length || 0} of{' '}
              {meta?.assets_tracked?.length || 0} tracked coins. Older events without timely live data are skipped in
              Verified Only mode to keep results accurate.
            </p>
          </div>
          <div className="filters">
            <div className="pill-group" role="group" aria-label="Data filter">
              <button
                type="button"
                className={`pill-btn ${scopeMode === 'aligned' ? 'is-active' : ''}`}
                onClick={() => setScopeMode('aligned')}
              >
                Verified Only
              </button>
              <button
                type="button"
                className={`pill-btn ${scopeMode === 'all' ? 'is-active' : ''}`}
                onClick={() => setScopeMode('all')}
              >
                Show All
              </button>
            </div>
            <div className="pill-group" role="group" aria-label="Drop size">
              <button
                type="button"
                className={`pill-btn ${minThreshold === 'all' ? 'is-active' : ''}`}
                onClick={() => setMinThreshold('all')}
              >
                &ge;3%
              </button>
              <button
                type="button"
                className={`pill-btn ${minThreshold === '5' ? 'is-active' : ''}`}
                onClick={() => setMinThreshold('5')}
              >
                &ge;5%
              </button>
            </div>
            <select
              aria-label="Filter cause"
              value={verdictFilter}
              onChange={(e) => {
                const val = e.target.value
                setVerdictFilter(val)
                if (val === 'INCOMPLETE') setScopeMode('all')
              }}
            >
              <option value="all">All Causes</option>
              <option value="LEVERAGE FLUSH">LEVERAGE FLUSH</option>
              <option value="SPOT-LED SELLING">SPOT-LED SELLING</option>
              <option value="THIN-BOOK WICK">THIN-BOOK WICK</option>
              <option value="INCOMPLETE">INCOMPLETE</option>
            </select>
            <select
              aria-label="Filter coin"
              value={assetFilter}
              onChange={(e) => setAssetFilter(e.target.value)}
            >
              <option value="all">All Coins</option>
              {assets.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
          </div>
        </div>

        <div tabIndex={0} role="region" aria-label="Recent market crashes" className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Coin</th>
                <th>Crash Time</th>
                <th>Drop</th>
                <th>Cause</th>
                <th>Forced Liquidations</th>
                <th>Share of Volume</th>
                <th>24h Recovery</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((ev) => {
                const vm = verdictMeta(ev.verdict.verdict)
                const f = ev.features
                const rec24 = ev.recovery_by_window?.['24']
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
                    <td className="mono small">
                      {fmtUtc(ev.t_trough)}
                      {f.snapshot_lag_hours != null && (
                        <div className="muted small">+{f.snapshot_lag_hours.toFixed(2)}h delay</div>
                      )}
                    </td>
                    <td className="mono text-flush">-{fmtPct(ev.drawdown_pct)}</td>
                    <td>
                      <span className={`badge ${vm.cls}`}>{vm.label}</span>
                      <span className="conf-tag">{confidenceLabel(ev.verdict.confidence)}</span>
                    </td>
                    <td>
                      <div className="mono">
                        {fmtUsd(f.long_liq_usd)}{' '}
                        {f.liq_window_used && <span className="muted small">({f.liq_window_used})</span>}
                      </div>
                      <LiquidationSplitBar longShare={f.long_share} compact />
                    </td>
                    <td className="mono">
                      {f.liq_share_of_vol != null ? (
                        <>
                          {(f.liq_share_of_vol * 100).toFixed(2)}%
                          <div className="muted small">
                            Stress: {((f.liq_share_3x_surge || 0) * 100).toFixed(2)}%
                          </div>
                        </>
                      ) : (
                        'n/a'
                      )}
                    </td>
                    <td className="mono">
                      {rec24 != null
                        ? `${(rec24 * 100).toFixed(1)}%`
                        : rec6 != null
                          ? `${(rec6 * 100).toFixed(1)}% (6h)`
                          : 'Pending'}
                    </td>
                    <td>
                      <div className="row-actions">
                        <a href={`#/event/${encodeURIComponent(ev.event_id)}`} className="btn btn-sm">
                          <span>Open</span>
                          <ArrowRight size={13} />
                        </a>
                        {firstRid && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => onOpenReceipt(firstRid)}
                            title="View Data Proof"
                          >
                            <FileCheck2 size={13} />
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
                    No crashes match the selected filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <ExchangeLiqPanel venues={venues} onOpenReceipt={onOpenReceipt} />
    </div>
  )
}
