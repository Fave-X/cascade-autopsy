import { animate, motion, useMotionValue, useSpring } from 'motion/react'
import { useEffect, useRef, useState } from 'react'

export function AnimatedCounter({ value, formatter = (v) => Math.round(v).toLocaleString(), duration = 0.75 }) {
  const mv = useMotionValue(0)
  const [display, setDisplay] = useState(() => formatter(0))

  useEffect(() => {
    const target = Number(value) || 0
    const controls = animate(mv, target, {
      duration,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (latest) => setDisplay(formatter(latest)),
    })
    return () => controls.stop()
  }, [value, duration])

  return <span className="mono">{display}</span>
}

/**
 * Tactile 3D perspective dossier sheet with pointer-tracked pitch/roll & specular paper sheen.
 */
export function SpotlightCard({ children, className = '', delay = 0, tiltMax = 3.6 }) {
  const ref = useRef(null)
  const rx = useMotionValue(0)
  const ry = useMotionValue(0)
  const springRx = useSpring(rx, { stiffness: 260, damping: 24 })
  const springRy = useSpring(ry, { stiffness: 260, damping: 24 })

  function handleMove(e) {
    const el = ref.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const px = (e.clientX - rect.left) / Math.max(1, rect.width)
    const py = (e.clientY - rect.top) / Math.max(1, rect.height)
    el.style.setProperty('--mx', `${e.clientX - rect.left}px`)
    el.style.setProperty('--my', `${e.clientY - rect.top}px`)
    rx.set((0.5 - py) * tiltMax * 2)
    ry.set((px - 0.5) * tiltMax * 2)
  }

  function handleLeave() {
    rx.set(0)
    ry.set(0)
  }

  return (
    <div className="tilt-perspective">
      <motion.div
        ref={ref}
        onMouseMove={handleMove}
        onMouseLeave={handleLeave}
        style={{ rotateX: springRx, rotateY: springRy }}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.32, delay, ease: [0.16, 1, 0.3, 1] }}
        className={`tilt-sheet ${className}`}
      >
        <span className="tilt-sheen" aria-hidden="true" />
        {children}
      </motion.div>
    </div>
  )
}

export function LiquidationSplitBar({ longShare, longUsd, shortUsd, windowLabel = '4h', compact = false }) {
  if (longShare == null) {
    return <span className="muted small mono">Unattributed (price-only)</span>
  }
  const longPct = Math.max(0, Math.min(100, longShare * 100))
  const shortPct = 100 - longPct

  if (compact) {
    return (
      <div className="split-bar-compact" title={`Longs ${longPct.toFixed(1)}% vs Shorts ${shortPct.toFixed(1)}%`}>
        <div className="split-track-sm">
          <motion.div
            className="split-fill-long"
            initial={{ width: 0 }}
            animate={{ width: `${longPct}%` }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
          />
        </div>
        <span className="muted small mono">{longPct.toFixed(0)}%L</span>
      </div>
    )
  }

  return (
    <div className="split-bar-wrap">
      <div className="split-labels mono small">
        <span className="text-flush">
          <strong>LONGS {longPct.toFixed(1)}%</strong> {longUsd ? `(${longUsd})` : ''}
        </span>
        <span className="text-emerald">
          SHORTS {shortPct.toFixed(1)}% {shortUsd ? `(${shortUsd})` : ''} · {windowLabel}
        </span>
      </div>
      <div className="split-track">
        <motion.div
          className="split-fill-long"
          initial={{ width: 0 }}
          animate={{ width: `${longPct}%` }}
          transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
        />
      </div>
    </div>
  )
}
