import { describe, it, expect, vi, beforeEach } from 'vitest'
import { lookupUnitPrice } from '../pricing'

vi.mock('../supabase', () => {
  const maybeSingle = vi.fn()
  const eq3 = vi.fn(() => ({ maybeSingle }))
  const eq2 = vi.fn(() => ({ eq: eq3 }))
  const eq1 = vi.fn(() => ({ eq: eq2 }))
  const select = vi.fn(() => ({ eq: eq1 }))
  const from = vi.fn(() => ({ select }))
  return {
    supabase: { from },
    __mocks: { from, select, eq1, eq2, eq3, maybeSingle },
  }
})

import * as supabaseMod from '../supabase'
const mocks = (supabaseMod as unknown as {
  __mocks: Record<string, ReturnType<typeof vi.fn>>
}).__mocks

describe('lookupUnitPrice', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((m) => m.mockClear())
  })

  it('returns unit_price when a row exists', async () => {
    mocks.maybeSingle.mockResolvedValueOnce({ data: { unit_price: 45 }, error: null })
    const price = await lookupUnitPrice('route-1', 'tonni')
    expect(price).toBe(45)
    expect(mocks.from).toHaveBeenCalledWith('asiakkuus_route_prices')
    expect(mocks.eq1).toHaveBeenCalledWith('asiakkuus_route_id', 'route-1')
    expect(mocks.eq2).toHaveBeenCalledWith('tyyppi', 'tonni')
    expect(mocks.eq3).toHaveBeenCalledWith('active', true)
  })

  it('returns null when no row exists', async () => {
    mocks.maybeSingle.mockResolvedValueOnce({ data: null, error: null })
    const price = await lookupUnitPrice('route-1', 'kuutio')
    expect(price).toBeNull()
  })
})
