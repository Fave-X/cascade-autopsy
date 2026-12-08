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
          <h2>Dip-Buying Simulator</h2>
          <p className="muted small">
            See how buying the dip on <strong>{result.activeSym}</strong> would have performed across{' '}
            <strong>{result.total}</strong> real 3%+ hourly drops from the past 30 days.
          </p>
        </div>
      </div>

      <div className="sim-controls">
        <label className="sim-field">
          <span className="kpi-label">Coin</span>
          <select value={result.activeSym} onChange={(e) => setSymbol(e.target.value)}>
            {symbols.map((s) => (
              <option key={s} value={s}>
                {s} ({dipProfiles[s].length} drops)
              </option>
            ))}
          </select>
        </label>

        <label className="sim-field">
          <span className="kpi-label">Amount Invested ($)</span>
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
            <option value={1}>No Leverage (1x)</option>
            <option value={2}>2x Leverage (wiped at -45%)</option>
            <option value={3}>3x Leverage (wiped at -30%)</option>
            <option value={5}>5x Leverage (wiped at -18%)</option>
            <option value={10}>10x Leverage (wiped at -9%)</option>
          </select>
        </label>

        <label className="sim-field">
          <span className="kpi-label">When You Buy</span>
          <select value={entryMode} onChange={(e) => setEntryMode(e.target.value)}>
            <option value="close">After Hour Closes</option>
            <option value="mid">Halfway Through Drop</option>
          </select>
        </label>
      </div>

      <div className="sim-results">
        <div className="mini-card">
          <span className="kpi-label">Survived 24h</span>
          <strong className={`kpi-value mono ${result.liquidated > 0 ? 'text-flush' : 'text-emerald'}`}>
            {result.survived} / {result.total}
          </strong>
          <span className="kpi-sub">
            {result.liquidated === 0
              ? 'No wipeouts at this leverage'
              : `Wiped out in ${result.liquidated} further drops`}
          </span>
        </div>

        <div className="mini-card">
          <span className="kpi-label">Typical 24h Outcome</span>
          <strong className={`kpi-value mono ${result.medPnl >= 0 ? 'text-emerald' : 'text-flush'}`}>
            {result.medPnl >= 0 ? '+' : '-'}${Math.abs(Math.round(result.medPnl)).toLocaleString()}
          </strong>
          <span className="kpi-sub mono">
            {((result.medPnl / capital) * 100).toFixed(1)}% return on ${capital.toLocaleString()}
          </span>
        </div>

        <div className="mini-card">
          <span className="kpi-label">Worst 24h Outcome</span>
          <strong className={`kpi-value mono ${result.worstPnl >= 0 ? 'text-emerald' : 'text-flush'}`}>
            {result.worstPnl >= 0 ? '+' : '-'}${Math.abs(Math.round(result.worstPnl)).toLocaleString()}
          </strong>
          <span className="kpi-sub mono">
            {leverage === 1 ? 'Spot drop only (never wiped out)' : `Wiped out if price drops ${result.liqDropPct.toFixed(1)}% more`}
          </span>
        </div>
      </div>
    </section>
  )
}
