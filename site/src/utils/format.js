export function fmtUsd(val) {
  if (val === null || val === undefined || Number.isNaN(val)) return 'n/a'
  const abs = Math.abs(val)
  if (abs >= 1e9) return `$${(val / 1e9).toFixed(2)}B`
  if (abs >= 1e6) return `$${(val / 1e6).toFixed(2)}M`
  if (abs >= 1e3) return `$${(val / 1e3).toFixed(1)}K`
  return `$${val.toFixed(2)}`
}

export function fmtPrice(val) {
  if (val === null || val === undefined || Number.isNaN(val)) return 'n/a'
  if (val >= 1000) return `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  if (val >= 1) return `$${val.toFixed(2)}`
  if (val >= 0.01) return `$${val.toFixed(4)}`
  if (val > 0) return `$${val.toPrecision(4)}`
  return '$0.00'
}

export function fmtPct(val, digits = 2) {
  if (val === null || val === undefined || Number.isNaN(val)) return 'n/a'
  return `${val.toFixed(digits)}%`
}

export function fmtUtc(iso) {
  if (!iso) return 'n/a'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toISOString().replace('T', ' ').slice(0, 16) + ' UTC'
}

export function fmtHourLabel(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toISOString().slice(11, 16)
}

export function confidenceLabel(code) {
  switch (code) {
    case 'ALIGNED_1H':
      return '1h live data'
    case 'ALIGNED_4H':
      return '4h live data'
    case 'ALIGNED_24H':
      return '24h live data'
    case 'LOOKAHEAD_BLOCKED':
      return 'Data too old'
    case 'UNATTRIBUTED':
      return 'No live data'
    default:
      return code || ''
  }
}

export function verdictMeta(verdict) {
  switch (verdict) {
    case 'LEVERAGE FLUSH':
      return { cls: 'badge-flush', label: 'LEVERAGE FLUSH' }
    case 'SPOT-LED SELLING':
      return { cls: 'badge-spot', label: 'SPOT-LED SELLING' }
    case 'THIN-BOOK WICK':
      return { cls: 'badge-wick', label: 'THIN-BOOK WICK' }
    default:
      return { cls: 'badge-incomplete', label: 'INCOMPLETE' }
  }
}
