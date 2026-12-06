import { describe, it, expect, vi, beforeEach } from 'vitest'

type InsertCall = { kind: 'insert'; table: string; row: Record<string, unknown> }
type UpdateCall = {
  kind: 'update'
  table: string
  patch: Record<string, unknown>
  id: string
}
type Call = InsertCall | UpdateCall

const calls: Call[] = []
let insertError: unknown = null
let updateError: unknown = null

vi.mock('../supabase', () => ({
  supabase: {
    from: (table: string) => ({
      insert: (row: Record<string, unknown>) => {
        calls.push({ kind: 'insert', table, row })
        // kirjaukset insert is chained with .select('id').single();
        // audit_log insert is awaited directly.
        const insertResult = {
          data: insertError ? null : { id: 'new-kirjaus-id' },
          error: insertError,
        }
        const thenable = {
          select: () => ({
            single: () => Promise.resolve(insertResult),
          }),
          then: (resolve: (r: { error: unknown }) => unknown) =>
            Promise.resolve({ error: null }).then(resolve),
        }
        return thenable
      },
      update: (patch: Record<string, unknown>) => ({
        eq: async (_col: string, id: string) => {
          calls.push({ kind: 'update', table, patch, id })
          return { error: updateError }
        },
      }),
    }),
    auth: {
      getUser: async () => ({ data: { user: { id: 'actor-1' } } }),
    },
  },
}))

vi.mock('../pricing', () => ({
  lookupUnitPrice: async () => 42,
}))

import { createKirjaus, kmDriven, setKirjausApproval } from '../kirjaukset'

beforeEach(() => {
  calls.length = 0
  insertError = null
  updateError = null
})

describe('createKirjaus with truck + odometer', () => {
  it('passes truck_id, odometer_start, odometer_end to the insert', async () => {
    await createKirjaus({
      orderId: 'order-1',
      driverId: 'driver-1',
      koodi: 'K1',
      tyyppi: 'keikka',
      paivamaara: '2026-05-17',
      asiakkuusRouteId: 'route-1',
      truckId: 'truck-1',
      odometerStart: 100000,
      odometerEnd: 100500,
    })
    const inserted = calls.find(
      (c): c is InsertCall => c.kind === 'insert' && c.table === 'kirjaukset',
    )
    expect(inserted?.row).toMatchObject({
      order_id: 'order-1',
      driver_id: 'driver-1',
      truck_id: 'truck-1',
      odometer_start: 100000,
      odometer_end: 100500,
    })
  })

  it('writes null for truck_id and odometer fields when not provided', async () => {
    await createKirjaus({
      orderId: 'order-1',
      driverId: 'driver-1',
      koodi: 'K2',
      tyyppi: 'keikka',
      paivamaara: '2026-05-17',
      asiakkuusRouteId: 'route-1',
    })
    const inserted = calls.find(
      (c): c is InsertCall => c.kind === 'insert' && c.table === 'kirjaukset',
    )
    expect(inserted?.row.truck_id).toBeNull()
    expect(inserted?.row.odometer_start).toBeNull()
    expect(inserted?.row.odometer_end).toBeNull()
  })
})

describe('kmDriven', () => {
  it('returns end - start when both present', () => {
    expect(kmDriven({ odometer_start: 100, odometer_end: 250 })).toBe(150)
  })
  it('returns null when either is missing', () => {
    expect(kmDriven({ odometer_start: null, odometer_end: 250 })).toBeNull()
    expect(kmDriven({ odometer_start: 100, odometer_end: null })).toBeNull()
  })
})

describe('setKirjausApproval', () => {
  it('updates approved flag and writes an audit entry on success', async () => {
    const res = await setKirjausApproval('k-1', true)

    expect(res).toEqual({ ok: true })
    expect(calls).toContainEqual({
      kind: 'update',
      table: 'kirjaukset',
      patch: { approved: true },
      id: 'k-1',
    })
    expect(calls).toContainEqual(
      expect.objectContaining({
        kind: 'insert',
        table: 'audit_log',
        row: expect.objectContaining({ action: 'approve', entity_type: 'kirjaus', entity_id: 'k-1' }),
      }),
    )
  })

  it('returns ok:false and skips audit_log when update fails', async () => {
    updateError = { message: 'network error' }
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})

    const res = await setKirjausApproval('k-1', false)

    expect(res.ok).toBe(false)
    expect(calls.some((c) => c.kind === 'insert')).toBe(false)
    spy.mockRestore()
  })
})
