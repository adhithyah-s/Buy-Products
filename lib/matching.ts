import {availableStock, type Listing, type Material} from './domain.ts'
import {matchPoint, type City, type RoutePoint} from './driving.ts'

export type Requirements = {
  category: Material
  material: string
  city: string
  tonnes: number
  budget: number
}

function terms(value: string) {
  return value.normalize('NFKC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []
}

function normalizedCity(value: string) {
  return value.trim().replace(/\s+/g, ' ').replace(/,?\s+india$/i, '').toLowerCase()
}

function cityDistance(a: RoutePoint, b: RoutePoint) {
  const rad = Math.PI / 180
  const h = Math.sin((a.lat - b.lat) * rad / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((a.lon - b.lon) * rad / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(Math.min(1, h)))
}

export function rankListings(listings: Listing[], need: Requirements, buyer: string, cities: City[], active: Set<string>) {
  const {tonnes, budget} = need
  if (!Number.isFinite(tonnes) || tonnes < 0.01 || !Number.isFinite(budget) ||
      budget < 0 || !normalizedCity(need.city)) return []
  const required = terms(need.material)
  if (need.material.trim() && !required.length) return []
  const points = new Map<string, RoutePoint | null>()
  function location(city: string) {
    if (!points.has(city)) {
      try { points.set(city, matchPoint(city, cities)) }
      catch { points.set(city, null) }
    }
    return points.get(city)
  }
  const city = normalizedCity(need.city)
  const origin = location(city)
  return listings.flatMap(listing => {
    const stock = availableStock(listing)
    if (listing.owner_id === buyer || listing.status !== 'available' ||
        active.has(listing.id) || listing.category !== need.category ||
        !Number.isFinite(stock) || stock < 0.01 || !Number.isFinite(listing.price) || listing.price < 0) return []
    const words = new Set(terms(listing.name + ' ' + (listing.condition ?? '')))
    if (!required.every(word => words.has(word))) return []

    const destination = normalizedCity(listing.city)
    const point = location(destination)
    const km = city === destination ? 0 : origin && point ? cityDistance(origin, point) : null
    const quantityFit = Math.min(1, stock / tonnes)
    const priceFit = listing.price <= budget ? 1 : budget / listing.price
    const locationFit = km === null ? 0 : 100 / (100 + km)
    const score = 35 * quantityFit + 35 * priceFit + 30 * locationFit
    const full = stock >= tonnes && listing.price <= budget && km === 0
    return [{
      listing, stock, km, percent: full ? 100 : Math.min(99, Math.round(score)),
      quantityFit, priceFit, locationFit, orderTonnes: Math.min(stock, tonnes),
    }]
  }).sort((a, b) => b.percent - a.percent || a.listing.price - b.listing.price ||
    (a.km ?? Infinity) - (b.km ?? Infinity) || b.stock - a.stock || a.listing.id.localeCompare(b.listing.id))
}
