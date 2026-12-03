import { Check, Copy, ShieldCheck, X } from 'lucide-react'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { fmtUtc } from '../utils/format'

let cachedDisplayTransitionSupport

function canTransitionDisplay() {
  if (cachedDisplayTransitionSupport !== undefined) return cachedDisplayTransitionSupport
  if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
    return false
  }
  const probe = document.createElement('div')
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;'
  document.body.appendChild(probe)
  getComputedStyle(probe).display
  probe.style.display = 'none'
  cachedDisplayTransitionSupport = getComputedStyle(probe).display === 'block'
  probe.remove()
  return cachedDisplayTransitionSupport
}

function supportsTopLayerExit() {
  return Boolean(window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay())
}

export default function ReceiptDrawer({ receipt, onClose }) {
  const dialogRef = useRef(null)
  const titleId = useId()
  const [copied, setCopied] = useState(false)

  const closeAnimated = useCallback(async () => {
    const dlg = dialogRef.current
    if (!dlg || !dlg.open) return
    if (!supportsTopLayerExit()) {
      dlg.setAttribute('data-closing', '')
      const animations = dlg.getAnimations({ subtree: true })
      if (animations.length > 0) {
        await Promise.race([
          Promise.allSettled(animations.map((a) => a.finished)),
          new Promise((r) => setTimeout(r, 400)),
        ])
      }
      if (!dlg.hasAttribute('data-closing')) return
      dlg.removeAttribute('data-closing')
    }
    dlg.close()
  }, [])

  useEffect(() => {
    const dlg = dialogRef.current
    if (!dlg) return
    if (receipt && !dlg.open) {
      dlg.removeAttribute('data-closing')
      dlg.showModal()
    } else if (!receipt && dlg.open) {
      closeAnimated()
    }
  }, [receipt, closeAnimated])

  useEffect(() => {
    const dlg = dialogRef.current
    if (!dlg) return
    const onCancel = (e) => {
      e.preventDefault()
      closeAnimated()
    }
    dlg.addEventListener('cancel', onCancel)
    return () => dlg.removeEventListener('cancel', onCancel)
  }, [closeAnimated])

  // Fallback for browsers without <dialog closedby="any"> support
  useEffect(() => {
    const dlg = dialogRef.current
    if (!dlg || 'closedBy' in HTMLDialogElement.prototype) return
    function handleBackdropClick(event) {
      if (event.target !== dlg) return
      const rect = dlg.getBoundingClientRect()
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width
      if (!inside) closeAnimated()
    }
    dlg.addEventListener('click', handleBackdropClick)
    return () => dlg.removeEventListener('click', handleBackdropClick)
  }, [closeAnimated])

  function handleCopyCurl() {
    if (!receipt?.curl) return
    navigator.clipboard.writeText(receipt.curl)
    setCopied(true)
    setTimeout(() => setCopied(false), 1600)
  }

  return (
    <dialog
      ref={dialogRef}
      className="receipt-dialog"
      aria-labelledby={titleId}
      onClose={onClose}
      {...{ closedby: 'any' }}
    >
      {receipt && (
        <div className="receipt-content">
          <div className="receipt-header">
            <div>
              <p className="eyebrow">
                <ShieldCheck size={13} style={{ verticalAlign: 'text-bottom', marginRight: 5 }} />
                VERIFIED COINMARKETCAP API RECEIPT
              </p>
              <h2 id={titleId} className="mono">{receipt.receipt_id}</h2>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={closeAnimated}
              aria-label="Close receipt"
            >
              <X size={16} />
              <span>Close</span>
            </button>
          </div>

          <dl className="receipt-dl">
            <div>
              <dt>Endpoint</dt>
              <dd className="mono">{receipt.endpoint}</dd>
            </div>
            <div>
              <dt>Parameters</dt>
              <dd className="mono">{JSON.stringify(receipt.params || {})}</dd>
            </div>
            <div>
              <dt>Captured At</dt>
              <dd className="mono">{fmtUtc(receipt.captured_at)}</dd>
            </div>
            <div>
              <dt>Credit Cost</dt>
              <dd className="mono">{receipt.credit_count}</dd>
            </div>
            <div>
              <dt>SHA-256 Digest</dt>
              <dd className="mono break-all text-emerald">{receipt.sha256}</dd>
            </div>
            <div>
              <dt>Committed Source File</dt>
              <dd className="mono">{receipt.source_file}</dd>
            </div>
          </dl>

          <div className="receipt-curl">
            <div className="panel-header">
              <span className="kpi-label">Reproduce via curl (uses $CMC_API_KEY env var)</span>
              <button type="button" className="btn btn-sm" onClick={handleCopyCurl}>
                {copied ? <Check size={13} /> : <Copy size={13} />}
                <span>{copied ? 'Copied' : 'Copy curl'}</span>
              </button>
            </div>
            <pre className="code-block"><code>{receipt.curl}</code></pre>
          </div>
        </div>
      )}
    </dialog>
  )
}
