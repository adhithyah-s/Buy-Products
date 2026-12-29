import {checkDocument} from './carbon-credits'

export async function readCreditPdf(file: File) {
  if (!/\.pdf$/i.test(file.name) || (file.type && file.type !== 'application/pdf') ||
      file.size < 5 || file.size > 10 * 1024 * 1024) {
    throw new Error('Choose a PDF no larger than 10 MB.')
  }
  const bytes = await file.arrayBuffer()
  if (new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') throw new Error('Choose a valid PDF document.')
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  const hash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')
  const [pdf, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
  pdf.GlobalWorkerOptions.workerSrc = worker.default
  const task = pdf.getDocument({data: bytes, disableFontFace: true, useWasm: false, useWorkerFetch: false})
  const timeout = setTimeout(() => { void task.destroy() }, 30000)
  let text = ''
  try {
    const doc = await task.promise
    if (doc.numPages > 50) throw new RangeError()
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i)
      const {items} = await page.getTextContent()
      text += ' ' + items.map(item => 'str' in item ? item.str : '').join(' ')
      page.cleanup()
      if (text.length > 500000) throw new RangeError()
    }
  } catch (err) {
    throw new Error(err instanceof RangeError ? 'Choose a shorter issuance report of up to 50 pages.' :
      'Could not read this PDF. Choose a valid, unlocked issuance report.')
  } finally {
    clearTimeout(timeout)
    await task.destroy()
  }
  return {hash, quantity: checkDocument(text.replace(/\s+/g, ' '))}
}
