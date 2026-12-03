import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import Navbar from './components/Navbar'
import ReceiptDrawer from './components/ReceiptDrawer'
import EventPage from './pages/EventPage'
import FeedbackPage from './pages/FeedbackPage'
import HomePage from './pages/HomePage'
import JudgePage from './pages/JudgePage'
import MethodPage from './pages/MethodPage'

export default function App() {
  const [hash, setHash] = useState(() => window.location.hash || '#/')
  const [data, setData] = useState({
    events: [],
    baseRate: null,
    receipts: {},
    meta: null,
    venues: null,
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [activeReceiptId, setActiveReceiptId] = useState(null)

  useEffect(() => {
    const onHash = () => setHash(window.location.hash || '#/')
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const [evRes, brRes, rcRes, mtRes, vnRes] = await Promise.all([
          fetch('./data/events.json'),
          fetch('./data/base_rate.json'),
          fetch('./data/receipts.json'),
          fetch('./data/meta.json'),
          fetch('./data/venues.json'),
        ])
        if (!evRes.ok || !brRes.ok || !rcRes.ok || !mtRes.ok || !vnRes.ok) {
          throw new Error('Failed to load static forensic snapshot data')
        }
        const [events, baseRate, receipts, meta, venues] = await Promise.all([
          evRes.json(),
          brRes.json(),
          rcRes.json(),
          mtRes.json(),
          vnRes.json(),
        ])
        if (!cancelled) {
          setData({ events, baseRate, receipts, meta, venues })
          setLoading(false)
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.message)
          setLoading(false)
        }
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [])

  const activeReceipt = activeReceiptId ? data.receipts[activeReceiptId] : null

  function renderRoute() {
    if (loading) return <div className="panel muted">Loading forensic snapshots...</div>
    if (error) return <div className="panel text-flush">Error: {error}</div>

    if (hash.startsWith('#/event/')) {
      const eventId = decodeURIComponent(hash.slice('#/event/'.length))
      return (
        <EventPage
          eventId={eventId}
          events={data.events}
          venues={data.venues}
          onOpenReceipt={setActiveReceiptId}
        />
      )
    }
    if (hash === '#/judge') {
      return (
        <JudgePage
          events={data.events}
          baseRate={data.baseRate}
          meta={data.meta}
          onOpenReceipt={setActiveReceiptId}
        />
      )
    }
    if (hash === '#/method') {
      return <MethodPage baseRate={data.baseRate} meta={data.meta} events={data.events} />
    }
    if (hash === '#/feedback') {
      return <FeedbackPage />
    }
    return (
      <HomePage
        events={data.events}
        baseRate={data.baseRate}
        meta={data.meta}
        venues={data.venues}
        onOpenReceipt={setActiveReceiptId}
      />
    )
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="app-shell">
        <Navbar hash={hash} meta={data.meta} />
        <main className="container main-content">
          <AnimatePresence mode="wait">
            <motion.div
              key={hash || '#/'}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            >
              {renderRoute()}
            </motion.div>
          </AnimatePresence>
        </main>
        <footer className="footer">
          <div className="container footer-inner muted small">
            <span>Cascade Autopsy · Built for CoinMarketCap API Hackathon Round 2 (#BuildwithCMC)</span>
            <span>Powered by CoinMarketCap Pro API · Static snapshot demo (zero keys in browser)</span>
          </div>
        </footer>
        <ReceiptDrawer receipt={activeReceipt} onClose={() => setActiveReceiptId(null)} />
      </div>
    </MotionConfig>
  )
}
