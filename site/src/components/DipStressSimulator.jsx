import { ShieldAlert } from 'lucide-react'
import { useMemo, useState } from 'react'

function median(arr) {
  if (!arr.length) return 0
  const s = [...arr].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

/**
 * Interactive Dip-Buyer Stress Check: replays user's capital, leverage, and entry timing
 * across all real historical >=3% hourly dumps for the selected asset.
 */
export default function DipStressSimulator({ dipProfiles = {} }) {
  const symbols = useMemo(() => {
    const keys = Object.keys(dipProfiles)
    const priority = ['BTC', 'ETH', 'SOL', 'HYPE', 'DOGE', 'XRP', 'ZEC', 'BNB', 'SUI', 'AVAX']
    return keys.sort((a, b) => {
      const ia = priority.indexOf(a), ib = priority.indexOf(b)
      if (ia !== -1 && ib !== -1) return ia - ib
      if (ia !== -1) return -1
      if (ib !== -1) return 1
      return a.localeCompare(b)
    })
  }, [dipProfiles])

  const [symbol, setSymbol] = useState(() => (symbols.includes('BTC') ? 'BTC' : symbols[0] || 'BTC'))
  const [capital, setCapital] = useState(10000)
  const [leverage, setLeverage] = useState(3)
  const [entryMode, setEntryMode] = useState('close')

  const result = useMemo(() => {
    const activeSym = dipProfiles[symbol] ? symbol : symbols[0]
    const rows = dipProfiles[activeSym] || []
    if (!rows.length) return null

    // Approximate isolated-margin liquidation threshold (~90% of initial margin = 90/leverage %)
    const liqDropPct = -(90 / leverage)
    let survived = 0
    const pnls = []

    for (const r of rows) {
      const mae = entryMode === 'mid' ? r.mid_entry_mae_pct : r.close_entry_mae_pct
      const ret24 = entryMode === 'mid' ? r.mid_entry_24h_ret_pct : r.close_entry_24h_ret_pct
      if (leverage > 1 && mae <= liqDropPct) {
        pnls.push(-capital)
      } else {
        survived += 1
        pnls.push(capital * (ret24 / 100) * leverage)
      }
    }

    return {
      activeSym,
      total: rows.length,
      survived,
      liquidated: rows.length - survived,
      medPnl: median(pnls),
      worstPnl: Math.min(...pnls),
      liqDropPct,
    }
  }, [dipProfiles, symbol, symbols, capital, leverage, entryMode])

  if (!result) return null

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <p className="eyebrow">
            <ShieldAlert size={13} style={{ verticalAlign: 'text-bottom', marginRight: 5 }} />
            INTERACTIVE DIP-BUYER STRESS CHECK
          </p>
          <h2>Would Your Dip Entry Have Survived?</h2>
          <p className="muted small">
            Replays your position size &amp; leverage against all <strong>{result.total}</strong> real &ge;3% hourly
            drops recorded on <strong>{result.activeSym}</strong> in CMC v5 history.
          </p>
        </div>
      </div>

      <div className="sim-controls">
        <label className="sim-field">
          <span className="kpi-label">Asset</span>
          <select value={result.activeSym} onChange={(e) => setSymbol(e.target.value)}>
            {symbols.map((s) => (
              <option key={s} value={s}>
                {s} ({dipProfiles[s].length} drops)
              </option>
            ))}
          </select>
        </label>

        <label className="sim-field">
          <span className="kpi-label">Margin / Spot Capital ($)</span>
          <input
            type="number"
            min="100"
            max="10000000"
            step="500"
            value={capital}
            onChange={(e) => setCapital(Math.max(100, Number(e.target.value) || 1000))}
          />
        </label>

        <label className="sim-field">
          <span className="kpi-label">Leverage</span>
          <select value={leverage} onChange={(e) => setLeverage(Number(e.target.value))}>
            <option value={1}>Spot (1x — no liq)</option>
            <option value={2}>2x Isolated (liq ~-45%)</option>
            <option value={3}>3x Isolated (liq ~-30%)</option>
            <option value={5}>5x Isolated (liq ~-18%)</option>
            <option value={10}>10x Isolated (liq ~-9%)</option>
          </select>
        </label>

        <label className="sim-field">
          <span className="kpi-label">Dip Entry Timing</span>
          <select value={entryMode} onChange={(e) => setEntryMode(e.target.value)}>
            <option value="close">Candle-Close Confirmation</option>
            <option value="mid">Mid-Dump Knife Catch</option>
          </select>
        </label>
      </div>

      <div className="sim-results">
        <div className="mini-card">
          <span className="kpi-label">24h Survival Rate</span>
          <strong className={`kpi-value mono ${result.liquidated > 0 ? 'text-flush' : 'text-emerald'}`}>
            {result.survived} / {result.total}
          </strong>
          <span className="kpi-sub">
            {result.liquidated === 0
              ? 'Zero historical wipeouts at this leverage'
              : `Liquidated in ${result.liquidated} tail follow-throughs`}
          </span>
        </div>

        <div className="mini-card">
          <span className="kpi-label">Median 24h Outcome</span>
          <strong className={`kpi-value mono ${result.medPnl >= 0 ? 'text-emerald' : 'text-flush'}`}>
            {result.medPnl >= 0 ? '+' : '-'}${Math.abs(Math.round(result.medPnl)).toLocaleString()}
          </strong>
          <span className="kpi-sub mono">
            {((result.medPnl / capital) * 100).toFixed(1)}% return on ${capital.toLocaleString()}
          </span>
        </div>

        <div className="mini-card">
          <span className="kpi-label">Worst 24h Tail Outcome</span>
          <strong className={`kpi-value mono ${result.worstPnl >= 0 ? 'text-emerald' : 'text-flush'}`}>
            {result.worstPnl >= 0 ? '+' : '-'}${Math.abs(Math.round(result.worstPnl)).toLocaleString()}
          </strong>
          <span className="kpi-sub mono">
            {leverage === 1 ? 'Spot drawdown (unliquidated)' : `Liq trigger at ${result.liqDropPct.toFixed(1)}% adverse move`}
          </span>
        </div>
      </div>
    </section>
  )
}
