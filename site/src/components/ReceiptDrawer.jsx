import { Check, Copy, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { fmtUtc } from '../utils/format'

export default function ReceiptDrawer({ receipt, onClose }) {
  const dialogRef = useRef(null)
  const titleId = useId()
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    const dlg = dialogRef.current
    if (!dlg) return
    if (receipt && !dlg.open) {
      dlg.showModal()
    } else if (!receipt && dlg.open) {
      dlg.close()
    }
  }, [receipt])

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
      if (!inside) dlg.close()
    }
    dlg.addEventListener('click', handleBackdropClick)
    return () => dlg.removeEventListener('click', handleBackdropClick)
  }, [])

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
              <p className="eyebrow">COINMARKETCAP API RECEIPT</p>
              <h2 id={titleId} className="mono">{receipt.receipt_id}</h2>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => dialogRef.current?.close()}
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
              <dd className="mono break-all">{receipt.sha256}</dd>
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
