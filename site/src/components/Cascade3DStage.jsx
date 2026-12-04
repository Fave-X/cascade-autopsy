import { useEffect, useRef, useState } from 'react'

/**
 * Interactive 3D Isometric Crash & Retracement Terrain (pure HiDPI Canvas, zero WebGL bloat).
 * X = chronological order, Y (height) = Drawdown %, Z (depth) = 24h Recovery %.
 */
export default function Cascade3DStage({ points = [], structureSplit }) {
  const canvasRef = useRef(null)
  const dragRef = useRef({ active: false, startX: 0, startY: 0, baseYaw: -0.62, basePitch: 0.44 })
  const rotRef = useRef({ yaw: -0.62, pitch: 0.44, targetYaw: -0.62, targetPitch: 0.44, auto: true })
  const projectedRef = useRef([])
  const [hovered, setHovered] = useState(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !points.length) return
    let rafId = 0

    function project(x, y, z, yaw, pitch, cx, cy, scale) {
      const cosY = Math.cos(yaw), sinY = Math.sin(yaw)
      const x1 = x * cosY - z * sinY
      const z1 = x * sinY + z * cosY
      const cosP = Math.cos(pitch), sinP = Math.sin(pitch)
      const y2 = y * cosP - z1 * sinP
      const z2 = y * sinP + z1 * cosP
      const persp = 3.4 / (3.4 + z2 * 0.45)
      return { sx: cx + x1 * scale * persp, sy: cy - y2 * scale * persp, depth: z2 }
    }

    function render() {
      const r = rotRef.current
      if (r.auto && !dragRef.current.active) {
        r.targetYaw += 0.0022
      }
      r.yaw += (r.targetYaw - r.yaw) * 0.1
      r.pitch += (r.targetPitch - r.pitch) * 0.1

      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const w = canvas.clientWidth || 560
      const h = canvas.clientHeight || 290
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr)
        canvas.height = Math.round(h * dpr)
      }
      const ctx = canvas.getContext('2d')
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)

      const cx = w * 0.5
      const cy = h * 0.67
      const scale = Math.min(w, h) * 0.44

      // Draw 3D floor grid (-1..1 in X and Z)
      ctx.strokeStyle = 'rgba(17, 19, 23, 0.11)'
      ctx.lineWidth = 1
      for (let i = -4; i <= 4; i++) {
        const t = i / 4
        const a = project(t, 0, -1, r.yaw, r.pitch, cx, cy, scale)
        const b = project(t, 0, 1, r.yaw, r.pitch, cx, cy, scale)
        ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.lineTo(b.sx, b.sy); ctx.stroke()

        const c = project(-1, 0, t, r.yaw, r.pitch, cx, cy, scale)
        const d = project(1, 0, t, r.yaw, r.pitch, cx, cy, scale)
        ctx.beginPath(); ctx.moveTo(c.sx, c.sy); ctx.lineTo(d.sx, d.sy); ctx.stroke()
      }

      // Project & depth-sort crash pillars
      const maxDd = Math.max(12, ...points.map((p) => p.drawdown_pct || 5))
      const items = points.map((p, idx) => {
        const nx = points.length > 1 ? (idx / (points.length - 1)) * 1.8 - 0.9 : 0
        const rec = p.rec_24h != null ? p.rec_24h : p.rec_6h != null ? p.rec_6h : 0.5
        const nz = (rec - 0.5) * 1.7
        const ny = Math.min(1.35, ((p.drawdown_pct || 5) / maxDd) * 1.25)
        const base = project(nx, 0, nz, r.yaw, r.pitch, cx, cy, scale)
        const top = project(nx, ny, nz, r.yaw, r.pitch, cx, cy, scale)
        return { p, base, top, rec, full: rec >= 0.99 }
      })
      items.sort((a, b) => b.base.depth - a.base.depth)

      const hits = []
      for (const it of items) {
        const isCrimson = it.p.verdict === 'LEVERAGE FLUSH' || !it.full
        ctx.strokeStyle = isCrimson ? 'rgba(200, 30, 50, 0.78)' : 'rgba(13, 122, 82, 0.75)'
        ctx.lineWidth = it.p.drawdown_pct >= 8 ? 3.2 : 2
        ctx.beginPath()
        ctx.moveTo(it.base.sx, it.base.sy)
        ctx.lineTo(it.top.sx, it.top.sy)
        ctx.stroke()

        ctx.fillStyle = isCrimson ? '#c81e32' : '#0d7a52'
        ctx.beginPath()
        ctx.arc(it.top.sx, it.top.sy, it.p.drawdown_pct >= 8 ? 4.2 : 3, 0, Math.PI * 2)
        ctx.fill()

        hits.push({ x: it.top.sx, y: it.top.sy, item: it.p })
      }
      projectedRef.current = hits
      rafId = requestAnimationFrame(render)
    }

    rafId = requestAnimationFrame(render)
    return () => cancelAnimationFrame(rafId)
  }, [points])

  function onPointerDown(e) {
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      baseYaw: rotRef.current.targetYaw,
      basePitch: rotRef.current.targetPitch,
    }
    rotRef.current.auto = false
  }

  function onPointerMove(e) {
    const rect = canvasRef.current?.getBoundingClientRect()
    if (dragRef.current.active) {
      const dx = (e.clientX - dragRef.current.startX) * 0.008
      const dy = (e.clientY - dragRef.current.startY) * 0.006
      rotRef.current.targetYaw = dragRef.current.baseYaw + dx
      rotRef.current.targetPitch = Math.max(0.15, Math.min(1.05, dragRef.current.basePitch + dy))
      return
    }
    if (!rect) return
    const mx = e.clientX - rect.left
    const my = e.clientY - rect.top
    let best = null
    let bestD = 18
    for (const h of projectedRef.current) {
      const d = Math.hypot(h.x - mx, h.y - my)
      if (d < bestD) {
        bestD = d
        best = h.item
      }
    }
    setHovered(best)
  }

  function onPointerUp() {
    dragRef.current.active = false
  }

  if (!points.length) return null

  const sp = structureSplit || {}

  return (
    <section className="panel">
      <div className="stage-3d-wrap">
        <div
          className="canvas-3d-frame"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={() => {
            dragRef.current.active = false
            setHovered(null)
          }}
        >
          <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />
          <div className="canvas-3d-hud mono">
            <span><strong>3D CRASH TERRAIN</strong> · DRAG TO ORBIT</span>
            <span>
              <span className="text-flush">● UNRECOVERED / FLUSH</span> ·{' '}
              <span className="text-emerald">● FULL 24H RETRACE</span>
            </span>
          </div>
          {hovered && (
            <div className="canvas-3d-tooltip mono">
              <strong>{hovered.symbol}</strong> -{hovered.drawdown_pct.toFixed(2)}% ·{' '}
              24h retrace: {hovered.rec_24h != null ? `${(hovered.rec_24h * 100).toFixed(0)}%` : 'pending'} ·{' '}
              {hovered.t_trough.slice(0, 16).replace('T', ' ')}Z
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '0.85rem' }}>
          <div>
            <p className="eyebrow">30-DAY EMPIRICAL STRUCTURE SPLIT</p>
            <h2>How Crash Geometry Shapes 24h Recovery</h2>
            <p className="muted small">
              Every vertical spike in the 3D field represents a real &ge;5% hourly crash across our Startup OHLCV
              universe (height = drawdown depth, depth axis = 24h recovery).
            </p>
          </div>

          <div className="mini-card">
            <span className="kpi-label">Wick-Rebound Dumps (Lower Wick &ge;35%)</span>
            <strong className="mono" style={{ fontSize: '1.25rem' }}>
              {sp.wick_full_retrace_24h_pct != null ? `${sp.wick_full_retrace_24h_pct}% full 24h retrace` : 'n/a'}
            </strong>
            <span className="kpi-sub mono">
              Median 24h recovery: {sp.wick_median_recovery_24h_pct != null ? `${sp.wick_median_recovery_24h_pct}%` : 'n/a'} (n={sp.wick_rebound_count || 0})
            </span>
          </div>

          <div className="mini-card">
            <span className="kpi-label">Full-Body Selloffs (Lower Wick &lt;35%)</span>
            <strong className="mono" style={{ fontSize: '1.25rem' }}>
              {sp.sustained_full_retrace_24h_pct != null ? `${sp.sustained_full_retrace_24h_pct}% full 24h retrace` : 'n/a'}
            </strong>
            <span className="kpi-sub mono">
              Median 24h recovery: {sp.sustained_median_recovery_24h_pct != null ? `${sp.sustained_median_recovery_24h_pct}%` : 'n/a'} (n={sp.sustained_body_count || 0})
            </span>
          </div>
        </div>
      </div>
    </section>
  )
}
