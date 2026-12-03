import { animate, motion, useMotionValue } from 'motion/react'
import { useEffect, useRef, useState } from 'react'

/**
 * Spring-interpolated numeric counter (inspired by React Bits CountUp / Animate UI SlidingNumber).
 */
export function AnimatedCounter({ value, formatter = (v) => Math.round(v).toString(), duration = 0.75 }) {
  const mv = useMotionValue(0)
  const [display, setDisplay] = useState(() => formatter(0))

  useEffect(() => {
    const target = Number(value) || 0
    const controls = animate(mv, target, {
      duration,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => setDisplay(formatter(latest)),
    })
    return () => controls.stop()
  }, [value, duration])

  return <span className="mono">{display}</span>
}

/**
 * Elevated Bento card with pointer-tracked hairline spotlight (inspired by React Bits SpotlightCard).
 */
export function SpotlightCard({ children, className = '', delay = 0 }) {
  const ref = useRef(null)

  function handleMove(e) {
    const el = ref.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    el.style.setProperty('--mx', `${e.clientX - rect.left}px`)
    el.style.setProperty('--my', `${e.clientY - rect.top}px`)
  }

  return (
    <motion.div
      ref={ref}
      onMouseMove={handleMove}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, delay, ease: [0.22, 1, 0.36, 1] }}
      className={`spotlight-card ${className}`}
    >
      {children}
    </motion.div>
  )
}

/**
 * Animated proportion bar visualizing Long vs Short Liquidation share.
 */
export function LiquidationSplitBar({ longShare, longUsd, shortUsd, windowLabel = '24h', compact = false }) {
  if (longShare == null) {
    return <span className="muted small mono">No liquidation split</span>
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
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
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
          LONGS {longPct.toFixed(1)}% {longUsd ? `(${longUsd})` : ''}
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
          transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
        />
      </div>
    </div>
  )
}

export function FadeInStagger({ children, className = '' }) {
  return (
    <motion.div
      className={className}
      initial="hidden"
      animate="show"
      variants={{
        hidden: {},
        show: { transition: { staggerChildren: 0.04 } },
      }}
    >
      {children}
    </motion.div>
  )
}

export function FadeInItem({ children, className = '' }) {
  return (
    <motion.div
      className={className}
      variants={{
        hidden: { opacity: 0, y: 6 },
        show: { opacity: 1, y: 0, transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] } },
      }}
    >
      {children}
    </motion.div>
  )
}
