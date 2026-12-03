import { Activity, ExternalLink } from 'lucide-react'
import { motion } from 'motion/react'

const LINKS = [
  { href: '#/', label: 'Crash Feed', match: (h) => h === '#/' || h === '' || h.startsWith('#/event/') },
  { href: '#/judge', label: 'Judge 60s Tour', match: (h) => h === '#/judge' },
  { href: '#/method', label: 'Method & Base Rate', match: (h) => h === '#/method' },
  { href: '#/feedback', label: 'API Feedback', match: (h) => h === '#/feedback' },
]

export default function Navbar({ hash, meta }) {
  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <a href="#/" className="brand">
          <Activity size={18} className="brand-icon" />
          <span>CASCADE AUTOPSY</span>
          <span className="brand-tag">#BuildwithCMC</span>
        </a>

        <nav className="nav-links" aria-label="Main navigation">
          {LINKS.map((item) => {
            const active = item.match(hash)
            return (
              <a
                key={item.href}
                href={item.href}
                className={`nav-link ${active ? 'is-active' : ''}`}
              >
                {active && (
                  <motion.span
                    layoutId="nav-active-pill"
                    className="nav-pill-bg"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  />
                )}
                <span className="nav-link-label">{item.label}</span>
              </a>
            )
          })}
        </nav>

        <div className="nav-right">
          {meta && (
            <span className="status-pill" title="Backed by hourly committed CMC JSON snapshots">
              <span className="live-dot" aria-hidden="true" />
              <span className="mono">
                {meta.snapshot_count} snapshot{meta.snapshot_count === 1 ? '' : 's'} · {meta.total_credits_used} cr
              </span>
            </span>
          )}
          <a
            href="https://github.com/Fave-X/cascade-autopsy"
            target="_blank"
            rel="noreferrer"
            className="gh-link"
          >
            <span>GitHub</span>
            <ExternalLink size={13} />
          </a>
        </div>
      </div>
    </header>
  )
}
