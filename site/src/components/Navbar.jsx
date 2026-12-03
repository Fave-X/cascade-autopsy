import { Activity, ExternalLink, ShieldCheck } from 'lucide-react'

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
          {LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className={`nav-link ${item.match(hash) ? 'is-active' : ''}`}
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="nav-right">
          {meta && (
            <span className="status-pill" title="Backed by committed CMC JSON snapshots">
              <ShieldCheck size={14} />
              <span>
                {meta.snapshot_count} snapshot{meta.snapshot_count === 1 ? '' : 's'} · {meta.total_credits_used} credits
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
