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
import { fmtPct, fmtPrice, fmtUsd, fmtUtc, verdictMeta } from '../utils/format'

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

  return (
    <div className="page-stack">
      <motion.section
        className="hero-banner"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      >
        <div className="hero-top">
          <div>
            <p className="eyebrow">CRYPTO CRASH FORENSICS · MARKETS &amp; TRADING TOOLS</p>
            <h1>
              Was that dump forced leverage, or <em className="serif-em">voluntary</em> selling?
            </h1>
            <p className="muted" style={{ maxWidth: '62ch', margin: '0.5rem 0 0' }}>
              Cascade Autopsy joins CoinMarketCap hourly OHLCV, rolling 1h/4h liquidations, and perpetual Open
              Interest with strict look-ahead guards and SHA-256 audit vouchers.
            </p>
          </div>
          <a href="#/judge" className="btn btn-primary">
            <Zap size={15} />
            <span>60s Judge Tour</span>
          </a>
        </div>

        <div className="headline-callout">
          <span className="callout-label">EMPIRICAL 30-DAY BASE-RATE FINDING (CMC STARTUP BACKFILL)</span>
          <p className="callout-text">{baseRate?.headline}</p>
        </div>
      </motion.section>

      <section className="intro-grid" aria-label="Project overview">
        <div className="mini-card intro-card">
          <span className="kpi-label">The Problem</span>
          <p className="muted small" style={{ margin: '0.35rem 0 0' }}>
            When crypto dumps 5%+ in an hour, traders can&apos;t tell whether it&apos;s forced perp liquidations
            (often mean-reverting) or voluntary spot selling (often continues lower).
          </p>
        </div>
        <div className="mini-card intro-card">
          <span className="kpi-label">How We Solve It</span>
          <p className="muted small" style={{ margin: '0.35rem 0 0' }}>
            Every crash is deterministically classified (<strong>Flush</strong>, <strong>Spot-Led</strong>,{' '}
            <strong>Thin-Book Wick</strong>, or <strong>Incomplete</strong>) from CoinMarketCap OHLCV, liquidations,
            and OI with SHA-256 receipts.
          </p>
        </div>
        <div className="mini-card intro-card">
          <span className="kpi-label">How to Use It</span>
          <p className="muted small" style={{ margin: '0.35rem 0 0' }}>
            Test your dip strategy in the <strong>Stress Check</strong> below, click <strong>Open</strong> on any crash
            in the ledger for receipts, or open <strong>Judge 60s Tour</strong>.
          </p>
        </div>
      </section>

      <section className="kpi-grid">
        <SpotlightCard className="kpi-card" delay={0.03}>
          <span className="kpi-label">Hourly Candles Audited</span>
          <strong className="kpi-value">
            <AnimatedCounter value={meta?.total_hourly_candles || 0} />
          </strong>
          <span className="kpi-sub">Across {meta?.assets_tracked?.length || 0} non-stablecoin assets</span>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" delay={0.07}>
          <span className="kpi-label">Time-Aligned Verdicts</span>
          <strong className="kpi-value text-flush">
            <AnimatedCounter value={meta?.aligned_event_count || 0} />
          </strong>
          <span className="kpi-sub">
            {counts['LEVERAGE FLUSH']} Flush · {counts['SPOT-LED SELLING']} Spot-Led · {counts['THIN-BOOK WICK']} Wick
            (&le;4.25h lag)
          </span>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" delay={0.11}>
          <span className="kpi-label">Look-Ahead / Unattributed</span>
          <strong className="kpi-value mono">{counts.INCOMPLETE}</strong>
          <span className="kpi-sub">Blocked when snapshot lag &gt;4.25h</span>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" delay={0.15}>
          <span className="kpi-label">Live Snapshots + Credits</span>
          <strong className="kpi-value text-emerald">
            <AnimatedCounter value={meta?.snapshot_count || 0} />
          </strong>
          <span className="kpi-sub">
            <AnimatedCounter value={meta?.total_credits_used || 0} /> CMC credits receipted
          </span>
        </SpotlightCard>
      </section>

      <Cascade3DStage
        points={baseRate?.points_3d || []}
        structureSplit={baseRate?.structure_split}
      />

      <DipStressSimulator dipProfiles={baseRate?.dip_profiles} />

      <section className="panel">
        <div className="panel-header">
          <div>
            <p className="eyebrow">LIVE DERIVATIVES ADJUDICATION LEDGER</p>
            <h2>Adjudicated Crash Feed</h2>
            <p className="muted small">
              Showing {filtered.length} events across {meta?.active_event_assets?.length || 0} of{' '}
              {meta?.assets_tracked?.length || 0} tracked assets. Pre-collector events (&gt;4.25h lag) are held in{' '}
              <strong>INCOMPLETE</strong> to prevent 24h rolling look-ahead bias.
            </p>
          </div>
          <div className="filters">
            <div className="pill-group" role="group" aria-label="Alignment scope">
              <button
                type="button"
                className={`pill-btn ${scopeMode === 'aligned' ? 'is-active' : ''}`}
                onClick={() => setScopeMode('aligned')}
              >
                Time-Aligned Only
              </button>
              <button
                type="button"
                className={`pill-btn ${scopeMode === 'all' ? 'is-active' : ''}`}
                onClick={() => setScopeMode('all')}
              >
                All (+Unattributed)
              </button>
            </div>
            <div className="pill-group" role="group" aria-label="Drawdown threshold">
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
              aria-label="Filter verdict"
              value={verdictFilter}
              onChange={(e) => {
                const val = e.target.value
                setVerdictFilter(val)
                if (val === 'INCOMPLETE') setScopeMode('all')
              }}
            >
              <option value="all">All Verdicts</option>
              <option value="LEVERAGE FLUSH">LEVERAGE FLUSH</option>
              <option value="SPOT-LED SELLING">SPOT-LED SELLING</option>
              <option value="THIN-BOOK WICK">THIN-BOOK WICK</option>
              <option value="INCOMPLETE">INCOMPLETE</option>
            </select>
            <select
              aria-label="Filter asset"
              value={assetFilter}
              onChange={(e) => setAssetFilter(e.target.value)}
            >
              <option value="all">All Assets</option>
              {assets.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
          </div>
        </div>

        <div tabIndex={0} role="region" aria-label="Adjudicated crash events" className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Asset</th>
                <th>Trough (UTC)</th>
                <th>Drawdown</th>
                <th>Verdict &amp; Alignment</th>
                <th>Long Liq Split</th>
                <th>Liq / Vol (3x Bound)</th>
                <th>24h Recovery</th>
                <th>Dossier</th>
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
                        <div className="muted small">+{f.snapshot_lag_hours.toFixed(2)}h lag</div>
                      )}
                    </td>
                    <td className="mono text-flush">-{fmtPct(ev.drawdown_pct)}</td>
                    <td>
                      <span className={`badge ${vm.cls}`}>{vm.label}</span>
                      <span className="conf-tag">{ev.verdict.confidence}</span>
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
                            3x: {((f.liq_share_3x_surge || 0) * 100).toFixed(2)}%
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
                            title="Open 3D Receipt Voucher"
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
                    No events match the selected filters.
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
