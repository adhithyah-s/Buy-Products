'use client'
import {useEffect, useMemo, useState, type FormEvent} from 'react'
import {ArrowUpRight, ChevronDown, MapPin, Search} from 'lucide-react'
import {categories, type Exchange, type Listing, type Material} from '../lib/domain'
import {citySuggestions, loadCities, type City} from '../lib/driving'
import {rankListings, type Requirements} from '../lib/matching'
import {MaterialArt} from './components'

const example: Requirements = {category: 'Organic', material: '', city: 'Pune', tonnes: 0.5, budget: 2500}
const number = new Intl.NumberFormat('en-IN', {maximumFractionDigits: 2})
const money = (n: number) => '₹' + number.format(n)
type Props = {
  listings: Listing[]
  orders: Exchange[]
  buyer: string
  demo: boolean
  open: (listing: Listing, tonnes: number) => void
}

export function SmartMatching({listings, orders, buyer, demo, open}: Props) {
  const [cities, setCities] = useState<City[]>()
  const [need, setNeed] = useState<Requirements | null>(demo ? example : null)
  const [city, setCity] = useState(need?.city ?? '')
  const [strict, setStrict] = useState(false)
  const [limit, setLimit] = useState(10)
  const [error, setError] = useState('')
  const [isExample, setExample] = useState(demo)
  useEffect(() => {
    let mounted = true
    loadCities().then(data => { if (mounted) setCities(data) })
      .catch(() => { if (mounted) setCities([]) })
    return () => { mounted = false }
  }, [])
  const matches = useMemo(() => {
    if (!need || !cities) return []
    const active = new Set(orders.filter(o => o.buyer_id === buyer &&
      (o.status === 'pending' || o.status === 'accepted')).map(o => o.listing_id))
    const results = rankListings(listings, need, buyer, cities, active)
    return strict ? results.filter(m => m.quantityFit === 1 && m.priceFit === 1) : results
  }, [cities, need, listings, orders, buyer, strict])
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const material = String(data.get('material')).trim()
    if (city.trim().length < 2 || !/[\p{L}]/u.test(city) || (material && !/[\p{L}\p{N}]/u.test(material))) {
      setError('Enter a city name and use letters or numbers for material keywords.')
      return
    }
    setError('')
    setExample(false)
    setNeed({category: data.get('category') as Material, material, city: city.trim(),
      tonnes: Number(data.get('tonnes')), budget: Number(data.get('budget'))})
    setLimit(10)
  }
  return <div className="matching">
    <form className="panel buyer-needs" onSubmit={submit} onChange={() => {
      setNeed(null)
      setError('')
      setExample(false)
    }}>
      <div className="panel-heading"><h2>What do you need?</h2>
        {isExample && <span className="badge">Example search</span>}
      </div>
      <div className="match-fields">
        <label>Material category<select name="category" defaultValue={demo ? example.category : 'Metal'}>
          {categories.map(c => <option key={c}>{c}</option>)}
        </select></label>
        <label>Material or condition (optional)<input name="material" maxLength={100} placeholder="e.g. dry sawdust"/></label>
        <label>Delivery city<input name="city" required minLength={2} maxLength={120} autoComplete="off"
          value={city} onChange={e => setCity(e.target.value)} list="match-cities" placeholder="e.g. Pune"/></label>
        <datalist id="match-cities">{citySuggestions(city.trim(), cities ?? []).map(s => <option key={s} value={s}/>)}</datalist>
        <label>Quantity (tonnes)<input type="number" name="tonnes" required min="0.01" step="0.01"
          max="1000000" defaultValue={demo ? example.tonnes : undefined} placeholder="e.g. 5"/></label>
        <label>Budget (₹ per tonne)<input type="number" name="budget" required min="0" step="0.01"
          max="10000000" defaultValue={demo ? example.budget : undefined} placeholder="e.g. 2500"/></label>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="match-controls">
        <details><summary>How matching works <ChevronDown size={15}/></summary>
          <p>Only available offers from other sellers in your category qualify. Every keyword must appear in the name or condition. Listings with your pending or accepted orders are excluded.</p>
          <p>Price and stock each count for 35%. Over budget, the price score uses your budget divided by the asking price. Short on stock, the quantity score uses the available share of your request.</p>
          <p>Proximity counts for 30%. The same city earns full credit. At 100 km it earns half, using 100 / (100 + km). Unknown distances earn zero. Distances are straight lines between city centres, using GeoNames data. Freight is excluded.</p>
        </details>
        <button type="submit" className="button dark"><Search size={17}/>Find matches</button>
      </div>
    </form>
    {!need ? <p className="match-prompt">Select Find matches to compare seller offers against your requirements.</p> :
      !cities ? <p className="match-prompt" role="status">Loading city locations…</p> : <>
        <div className="match-results">
          <h2 aria-live="polite">{matches.length} {matches.length === 1 ? 'matching offer' : 'matching offers'}</h2>
          <label><input type="checkbox" checked={strict} onChange={e => {setStrict(e.target.checked);setLimit(10)}}/>Within budget and fully stocked only</label>
        </div>
        {!cities.length && <p role="status">City directory unavailable. Only identical city names receive proximity credit.</p>}
        {!matches.length && <div className="panel match-empty"><h3>No eligible offers found</h3>
          <p>{strict ? 'Turn off the budget and stock filter to include partial or higher-priced offers.' :
            'Try a different category or fewer keywords. Your own listings and active orders are excluded.'}</p>
        </div>}
        {matches.slice(0,limit).map(m => {
          const {listing: l} = m
          return <article className="panel match-offer" key={l.id}>
            <MaterialArt category={l.category} photo={l.photo_url} timber={l.id === 'demo-sawdust'}/>
            <div className="match-info">
              <div className="match-top">
                <div><span className="match-seller">{l.company}</span><h3>{l.name}</h3></div>
                <div className="match-score"><strong>{m.percent}%</strong><span>match</span></div>
              </div>
              <p className="lot-condition">{l.condition || 'Ask the seller about the material condition.'}</p>
              <div className="match-facts">
                <div><strong>{money(l.price)} / t</strong><span>{m.priceFit === 1 ? 'Within budget' : money(l.price - need.budget) + ' over per tonne'}</span></div>
                <div><strong>{number.format(m.stock)} t available</strong><span>{m.quantityFit === 1 ? 'Full quantity' : number.format(need.tonnes - m.stock) + ' t short'}</span></div>
                <div><strong><MapPin size={14}/> {l.city}</strong><span>{m.km === 0 ? 'Same city' : m.km === null ? 'Distance unknown' : '≈ ' + Math.max(1, Math.round(m.km)) + ' km straight-line'}</span></div>
              </div>
              <div className="match-bottom">
                <details><summary>Why {m.percent}%? <ChevronDown size={15}/></summary>
                  <p>Material criteria met. Price {number.format(35*m.priceFit)}/35 · Stock {number.format(35*m.quantityFit)}/35 · Proximity {number.format(30*m.locationFit)}/30. Only full matches reach 100%.</p>
                  <p>{money(l.price*m.orderTonnes)} for {number.format(m.orderTonnes)} t before transport.</p>
                </details>
                <button className="button outline" aria-label={'View offer for ' + l.name + ' from ' + l.company} onClick={() => open(l,m.orderTonnes)}>View offer <ArrowUpRight size={16}/></button>
              </div>
            </div>
          </article>
        })}
        {matches.length > limit && <button className="button outline" onClick={() => setLimit(limit+10)}>Show more offers</button>}
        {!!matches.length && <p className="fine-print">Scores compare seller listings with your search. Review the quality report and inspect the material before use.</p>}
      </>}
  </div>
}
