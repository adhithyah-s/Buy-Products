import test from 'node:test'
import assert from 'node:assert/strict'
import {creditSummary, checkNewCredit, checkDocument, validateCredit} from '../lib/carbon-credits.ts'

const row = {issuer: 'Test Registry', reference: 'R-23', quantity: 100, issued_on: '2024-05-03', document_hash: 'a'.repeat(64)}
test('only clearly labeled issued quantities are suggested', () => {
  assert.equal(checkDocument('Annual Report 2024. Total Carbon Credits Issued: 1,500'), 1500)
  assert.equal(checkDocument('VCUs issued 55'), 55)
  assert.equal(checkDocument('Estimated avoided emissions 180 tCO2e'), null)
  assert.equal(checkDocument('Credits issued 21; Credits issued 32'), null)
  assert.equal(checkDocument('Credits issued: 9.8'), null)
  assert.equal(checkDocument('Credits issued: -5'), null)
  assert.equal(checkDocument('Credits issued: 0'), null)
  assert.equal(checkDocument('Credits issued -5'), null)
  assert.equal(checkDocument('Credits issued 2025-01-31'), null)
  assert.equal(checkDocument('Issuance quantity: 30 tCO2e'), null)
  assert.equal(checkDocument(''), null)
})
test('retirement documents and re-imports of generated summaries are rejected', () => {
  assert.throws(() => checkDocument('Certificate of Retirement. VCUs issued: 14'))
  assert.throws(() => checkDocument('Buy-Products Impact Report'))
})
test('duplicate files and repeated references at the same registry are blocked', () => {
  assert.throws(() => checkNewCredit([row], {...row, reference: 'R-24'}))
  assert.throws(() => checkNewCredit([row], {...row, issuer:'test registry', reference:'R- 23', document_hash:'b'.repeat(64)}))
  assert.doesNotThrow(() => checkNewCredit([row], {...row, reference:'R-24', document_hash:'b'.repeat(64)}))
})
test('reject invalid quantities, future dates, blank metadata and missing PDF fingerprints', () => {
  for (const data of [{quantity:0}, {quantity:-1}, {quantity:1.1}, {quantity:NaN}, {quantity:1e10}, {issued_on:'2024-02-30'}, {issued_on:'9999-10-10'}, {issuer:'  '}, {reference:''}, {document_hash:''}]) {
    assert.throws(() => validateCredit({...row, ...data}))
  }
})
test('reports total declared credits only and never certify or publish document fingerprints', () => {
  assert.equal(creditSummary([]).reported_carbon_credits, 0)
  const result = creditSummary([row, {...row, quantity:12, reference:'R-24', document_hash:'b'.repeat(64)}])
  assert.equal(result.reported_carbon_credits,112)
  assert.equal(result.issued_carbon_credits,null)
  assert.equal('document_hash' in result.credit_reports[0],false)
})
