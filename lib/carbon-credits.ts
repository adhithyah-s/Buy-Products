// These rows describe what the business reported. They never authorize a trade.
export type CreditRecord = {
  issuer: string
  reference: string
  issued_on: string
  quantity: number
  document_hash: string
}

export function today() {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}

export function validateCredit(row: CreditRecord) {
  if (!row || typeof row.issuer !== 'string' || typeof row.reference !== 'string' ||
    ![row.issuer, row.reference].every(s => /[\p{L}\p{N}]/u.test(s) && s.trim().length >= 2 && s.length <= 120)) {
    throw new Error('Enter the registry and the unique issuance reference from the document.')
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(row.issued_on) || !Number.isFinite(Date.parse(row.issued_on)) ||
    new Date(row.issued_on).toISOString().slice(0, 10) !== row.issued_on || row.issued_on > today() || row.issued_on < '0001-01-01') {
    throw new Error('Enter a valid issue date up to today.')
  }
  if (!Number.isInteger(row.quantity) || row.quantity < 1 || row.quantity > 999999999) {
    throw new Error('Enter the whole number of credits issued, from 1 to 999,999,999.')
  }
  if (typeof row.document_hash !== 'string' || !/^[a-f0-9]{64}$/.test(row.document_hash)) {
    throw new Error('Choose an issuance PDF first.')
  }
}

const key = (value: string) => value.toLowerCase().replace(/\s/g, '')
export const duplicateMessage = 'This PDF or issuance reference is already recorded.'
export function checkNewCredit(rows: CreditRecord[], row: CreditRecord) {
  validateCredit(row)
  if (rows.some(r => r.document_hash === row.document_hash ||
      (key(r.issuer) === key(row.issuer) && key(r.reference) === key(row.reference)))) {
    throw new Error(duplicateMessage)
  }
}

export function creditSummary(rows: CreditRecord[]) {
  return {
    issued_carbon_credits: null,
    reported_carbon_credits: rows.reduce((sum, r) => sum + r.quantity, 0),
    credit_status: 'Self-reported issuance. Registry verification and current ownership are unknown.',
    credit_reports: rows.map(({issuer, reference, quantity, issued_on}) => ({issuer, reference, issued_on, quantity})),
  }
}

export function suggestedCredits(text: string) {
  // Require an explicit issuance label. Never use an arbitrary number or tonnes avoided.
  const values = new Set<number>()
  const labels = /\b(?:(?:carbon credits?|credits?|vcus?|cccs?|carbon credit certificates?|verified carbon units?)\s+issued|issued\s+(?:carbon credits?|credits?|vcus?|cccs?|carbon credit certificates?)|issuance quantity)\s*[:=]?\s*([\d,]+)(?![\w,]|[./-]\d|\s*(?:%|tCO|kg|tonnes?\b))/gi
  for (const match of text.matchAll(labels)) {
    if (!/^(?:[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)$/.test(match[1])) return null
    const n = Number(match[1].replaceAll(',', ''))
    if (n > 999999999) return null
    values.add(n)
  }
  return values.size === 1 ? [...values][0] : null
}

export function checkDocument(text: string) {
  if (/\b(?:certificate of retirement|retirement (?:certificate|statement|confirmation|receipt|report)|(?:credits?|vcus?|cccs?) retired|retired (?:carbon credits?|vcus?)|buy-products impact report)\b/i.test(text)) {
    throw new Error('Use the original issuance document. Retirement certificates and impact summaries cannot be counted.')
  }
  return suggestedCredits(text)
}
