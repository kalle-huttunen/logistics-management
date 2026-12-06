import { describe, it, expect } from 'vitest'
import { formatDate, formatEuro, formatKm, formatNumber, formatRoute, routeTitle } from '../format'

describe('formatDate', () => {
  it('formats yyyy-MM-dd ISO dates into Finnish d.M.yyyy', () => {
    expect(formatDate('2026-04-17')).toBe('17.4.2026')
    expect(formatDate('2026-01-05')).toBe('5.1.2026')
    expect(formatDate('2026-12-31')).toBe('31.12.2026')
  })

  it('strips leading zeros from day and month', () => {
    expect(formatDate('2026-09-03')).toBe('3.9.2026')
  })

  it('returns empty string for null/undefined', () => {
    expect(formatDate(null)).toBe('')
    expect(formatDate(undefined)).toBe('')
  })

  it('returns the input when it is not three hyphen-separated parts', () => {
    expect(formatDate('2026/04/17')).toBe('2026/04/17')
    expect(formatDate('nodate')).toBe('nodate')
    expect(formatDate('2026-04')).toBe('2026-04')
  })
})

describe('formatRoute', () => {
  it('returns em-dash for null/undefined route', () => {
    expect(formatRoute(null)).toBe('—')
    expect(formatRoute(undefined)).toBe('—')
  })

  it('returns "pickup → delivery"', () => {
    expect(
      formatRoute({
        name: 'Kpo-Jns-Kpo',
        pickup_address: 'Kuopio',
        delivery_address: 'Joensuu',
      }),
    ).toBe('Kuopio → Joensuu')
  })
})

describe('routeTitle', () => {
  it('returns em-dash for null/undefined', () => {
    expect(routeTitle(null)).toBe('—')
    expect(routeTitle(undefined)).toBe('—')
  })

  it('returns route name', () => {
    expect(
      routeTitle({
        name: 'Kpo-Jns-Kpo',
        pickup_address: 'Kuopio',
        delivery_address: 'Joensuu',
      }),
    ).toBe('Kpo-Jns-Kpo')
  })
})

// Finnish readers parse "1.268" as one thousand two hundred and sixty-eight;
// money and distances must use the decimal comma and space grouping, and the
// unit must never wrap onto its own line (no-break space).
const NBSP = '\u00a0'

describe('formatEuro', () => {
  it('uses a decimal comma, two decimals and a no-break space before €', () => {
    expect(formatEuro(42)).toBe(`42,00${NBSP}€`)
    expect(formatEuro(3.85)).toBe(`3,85${NBSP}€`)
  })

  it('groups thousands with a no-break space', () => {
    expect(formatEuro(1268.4)).toBe(`1${NBSP}268,40${NBSP}€`)
  })
})

describe('formatKm', () => {
  it('keeps at most one decimal and drops a trailing zero', () => {
    expect(formatKm(268.3)).toBe(`268,3${NBSP}km`)
    expect(formatKm(412350)).toBe(`412${NBSP}350${NBSP}km`)
    expect(formatKm(2120.54)).toBe(`2${NBSP}120,5${NBSP}km`)
  })
})

describe('formatNumber', () => {
  it('formats with a fixed number of decimals', () => {
    expect(formatNumber(55, 1)).toBe('55,0')
    expect(formatNumber(18000)).toBe(`18${NBSP}000`)
  })
})
