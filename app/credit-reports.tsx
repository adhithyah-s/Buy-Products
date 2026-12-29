'use client'
import {useEffect, useRef, useState, type FormEvent} from 'react'
import type {SupabaseClient} from '@supabase/supabase-js'
import {FileText, Printer, Upload, Trash2} from 'lucide-react'
import {Modal} from './components'
import {creditSummary, checkNewCredit, duplicateMessage, validateCredit, today, type CreditRecord} from '../lib/carbon-credits'
import {readCreditPdf} from '../lib/credit-pdf'

type Source = 'account' | 'browser' | 'demo'
type Ledger = {source: Source, rows: CreditRecord[], local: CreditRecord[]}
const byDate = (a: CreditRecord, b: CreditRecord) => b.issued_on.localeCompare(a.issued_on)
const format = (n: number) => n.toLocaleString('en-IN', {maximumFractionDigits: 2})
const failed = 'Could not load credit reports. Try again before exporting.'

function browserRows(key: string): CreditRecord[] {
  const entries = JSON.parse(localStorage.getItem(key) || '[]')
  if (!Array.isArray(entries)) throw new Error(failed)
  entries.forEach(validateCredit)
  return entries
}

async function loadLedger(client: SupabaseClient | null, user: string, key: string): Promise<Ledger> {
  const local = browserRows(key)
  const rows: CreditRecord[] = []
  let source: Source = 'demo'
  if (client) {
    source = 'account'
    for (let start = 0; ; start += 500) {
      const {data, error} = await client.from('credit_reports')
        .select('issuer,reference,issued_on,quantity,document_hash')
        .eq('owner_id', user).order('document_hash').range(start, start + 499)
      if (start === 0 && ['PGRST205','42P01'].includes(error?.code || '')) {
        source = 'browser'
        break
      }
      if (error || !data) throw new Error(failed)
      data.forEach(validateCredit)
      rows.push(...data)
      if (data.length < 500) break
    }
  }
  // Keep local records visible after the database upgrade without silently uploading them.
  const visibleLocal = local.filter(r => {
    try { checkNewCredit(rows, r); return true } catch { return false }
  })
  return {source, local: visibleLocal, rows: [...rows, ...visibleLocal].sort(byDate)}
}

export function useCredits(enabled: boolean, client: SupabaseClient | null, user: string) {
  const key = 'bp-credits-v1:' + (client ? 'business:' : 'demo:') + user
  const [state, setState] = useState<{key: string, ledger?: Ledger, error?: string}>()
  const [version, setVersion] = useState(0)
  const reload = () => setVersion(n => n + 1)
  useEffect(() => {
    if (!enabled) return
    let active = true
    const update = (event?: StorageEvent) => {
      if (event?.key && event.key !== key) return
      loadLedger(client, user, key).then(ledger => {
        if (active) setState({key, ledger})
      }).catch(() => { if (active) setState({key, error: failed}) })
    }
    update()
    window.addEventListener('storage', update)
    return () => { active = false; window.removeEventListener('storage', update) }
  }, [enabled, key, user, client, version])
  const current = enabled && state?.key === key ? state : undefined
  const ledger = current?.ledger

  async function change(row: CreditRecord, remove = false) {
    if (!ledger) throw new Error(failed)
    if (!remove) checkNewCredit(ledger.rows, row)
    const localOnly = ledger.source !== 'account' || ledger.local.includes(row)
    if (localOnly) {
      try {
        const existing = browserRows(key)
        if (!remove) checkNewCredit(existing, row)
        const next = remove ? existing.filter(r => r.document_hash !== row.document_hash) : [...existing, row]
        localStorage.setItem(key, JSON.stringify(next))
      } catch (err) {
        if (err instanceof Error && err.message === duplicateMessage) throw err
        throw new Error('Browser storage is unavailable. No change was saved.')
      }
    } else if (client) {
      const table = client.from('credit_reports')
      const {error} = remove
        ? await table.delete().eq('owner_id', user).eq('document_hash', row.document_hash)
        : await table.insert({...row, owner_id: user})
      if (error) throw new Error(error.code === '23505' ? duplicateMessage : 'Could not save changes to your account. Try again.')
    }
    const next = (list: CreditRecord[]) => remove ? list.filter(r => r !== row) : [row, ...list].sort(byDate)
    setState(old => old?.key === key && old.ledger ? {key, ledger: {...old.ledger,
      rows: next(old.ledger.rows), local: localOnly ? next(old.ledger.local) : old.ledger.local}} : old)
    reload()
  }
  return {ledger, error: current?.error, change, reload}
}

type CreditProps = {
  credits: ReturnType<typeof useCredits>
  company: string
  kg: number
  co2: number
  demo: boolean
}

export function CreditPanel({credits, company, kg, co2, demo}: CreditProps) {
  const {ledger, change, error, reload} = credits
  const [dialog, setDialog] = useState<'upload' | 'report' | null>(null)
  const [removing, setRemoving] = useState(false)
  const [message, setMessage] = useState('')
  const close = () => {setDialog(null); setMessage('')}
  const total = creditSummary(ledger?.rows ?? []).reported_carbon_credits
  async function remove(row: CreditRecord) {
    if (!confirm('Remove this entry from your reports? This does not affect the registry.')) return
    setRemoving(true)
    setMessage('')
    try { await change(row, true) }
    catch { setMessage('Could not remove this record. Try again.') }
    finally { setRemoving(false) }
  }
  return <section className="panel credit-panel">
    <div className="panel-heading"><h2>Carbon credits</h2><span className="badge">Self-reported</span></div>
    {error ? <div role="alert"><p>{error}</p><button className="under-link" onClick={reload}>Retry</button></div> :
      !ledger ? <p role="status">Loading credit reports…</p> : <>
      <strong className="credit-number" aria-live="polite">{format(total)} <small>reported credits</small></strong>
      <p>Record credits issued to {company}. Estimated emissions savings are tracked separately. Buy-Products cannot verify ownership or issue credits.</p>
      <div className="credit-actions">
        <button className="button dark" onClick={() => setDialog('upload')}><Upload size={16}/>Upload report</button>
        <button className="button outline" onClick={() => setDialog('report')}><FileText size={16}/>Generate report</button>
      </div>
      <p className="fine-print">{ledger.source === 'account' ? 'New entries are saved to your business account.' :
        demo ? 'Demo entries are saved in this browser only.' : 'Cloud sync is unavailable. Entries stay in this browser only.'} PDFs stay on your device.</p>
      {dialog === 'upload' && <UploadForm save={change} close={close} source={ledger.source}/>}
      {dialog === 'report' && <Modal title="Impact report" onClose={close}>
        <div className="credit-report">
          <p className="section-kicker">Buy-Products impact report · {demo ? 'Demo · ' : ''}{today()}</p>
          <h3>{company}</h3>
          <p>{format(kg)} kg estimated diversion · {format(co2)} tCO₂e estimated avoided emissions</p>
          <p className="fine-print">Completed orders assume full reuse. Estimates use material-specific factors and exclude transport and processing.</p>
          <h3>{format(total)} self-reported credits</h3>
          <p>Historical issuance reported by the business. This summary does not establish ownership, a tradable balance or registry verification.</p>
          {!ledger.rows.length && <p className="fine-print">No issuance documents recorded yet.</p>}
          {!!ledger.rows.length && <div className="credit-row credit-labels"><div>Registry · Reference · Issue date</div><span>Credits</span></div>}
          {ledger.rows.map(r => <div className="credit-row" key={r.document_hash}>
            <div><strong>{r.issuer}</strong><small>{r.reference} · {r.issued_on}{ledger.local.includes(r) && ' · Browser only'}</small></div>
            <strong>{format(r.quantity)}</strong>
            <button className="icon-button" aria-label={'Remove ' + r.reference} disabled={removing} onClick={() => remove(r)}><Trash2 size={16}/></button>
          </div>)}
          {message && <p className="error" role="alert">{message}</p>}
          <button className="button dark" onClick={() => window.print()}><Printer size={16}/>Print / Save PDF</button>
        </div>
      </Modal>}
    </>}
  </section>
}

function UploadForm({save, close, source}: {
  save: (row: CreditRecord) => Promise<void>
  close: () => void
  source: Source
}) {
  const [document, setDocument] = useState<Awaited<ReturnType<typeof readCreditPdf>>>()
  const [busy, setBusy] = useState(false)
  const [reading, setReading] = useState(false)
  const [error, setError] = useState('')
  const request = useRef(0)
  async function select(file?: File) {
    const id = ++request.current
    setDocument(undefined)
    setError('')
    setReading(!!file)
    if (!file) return
    try {
      const result = await readCreditPdf(file)
      if (id === request.current) setDocument(result)
    } catch (e) {
      if (id === request.current) setError(e instanceof Error ? e.message : 'Unable to read PDF.')
    } finally { if (id === request.current) setReading(false) }
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!document || busy) return
    const data = new FormData(e.currentTarget)
    const get = (name: string) => String(data.get(name) || '').trim()
    setBusy(true)
    setError('')
    try {
      await save({issuer: get('issuer'), reference: get('reference'), issued_on: get('issued_on'),
        quantity: Number(get('quantity')), document_hash: document.hash})
      close()
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not save this entry.') }
    finally { setBusy(false) }
  }
  return <Modal title="Upload report" onClose={close}>
    <form onSubmit={submit}>
      <p>Choose the registry’s issuance PDF for one batch. Exclude retirement certificates, projections and material quality reports.</p>
      <label>Issuance report (PDF, up to 10 MB and 50 pages)<input required type="file" accept=".pdf,application/pdf" disabled={busy}
        onChange={e => select(e.target.files?.[0])}/></label>
      {reading && <p role="status">Reading document on this device…</p>}
      {document && <div key={document.hash}>
        <p role="status">{document.quantity ? 'Check the suggested quantity against your report.' :
          'No single quantity found. Enter the number of credits shown on your document.'}</p>
        <label>Registry or issuer<input name="issuer" minLength={2} maxLength={120} required/></label>
        <label>Issuance ID or serial range<input name="reference" minLength={2} maxLength={120} required/></label>
        <div className="form-grid">
          <label>Issue date<input name="issued_on" type="date" required max={today()}/></label>
          <label>Credits issued<input name="quantity" type="number" required min="1" max="999999999" step="1" defaultValue={document.quantity ?? ''}/></label>
        </div>
        <label className="credit-confirm"><input type="checkbox" required/>I confirm this document records credits issued to my business and the quantity is correct.</label>
      </div>}
      <p className="fine-print">The PDF stays on this device. Only the details above and a file fingerprint are saved {source === 'account' ? 'to your business account.' : 'in this browser.'}</p>
      {error && <p role="alert" className="error">{error}</p>}
      <button type="submit" className="button dark" disabled={!document || busy}>{busy ? 'Saving…' : 'Save reported credits'}</button>
    </form>
  </Modal>
}
