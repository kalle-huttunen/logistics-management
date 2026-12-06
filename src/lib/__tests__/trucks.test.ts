import { describe, it, expect, vi, beforeEach } from 'vitest'

type SelectCall = {
  kind: 'select'
  table: string
  cols: string
  filters: Record<string, unknown>
}
type InsertCall = { kind: 'insert'; table: string; row: Record<string, unknown> }
type UpdateCall = {
  kind: 'update'
  table: string
  patch: Record<string, unknown>
  id: string
}

type Call = SelectCall | InsertCall | UpdateCall

const calls: Call[] = []
let selectData: unknown[] = []
let singleData: unknown = null
let selectError: unknown = null
let insertError: unknown = null
let updateError: unknown = null

vi.mock('../supabase', () => ({
  supabase: {
    from: (table: string) => ({
      select: (cols = '*') => {
        const filters: Record<string, unknown> = {}
        calls.push({ kind: 'select', table, cols, filters })
        const chain = {
          eq: (col: string, val: unknown) => {
            filters[col] = val
            return chain
          },
          neq: (col: string, val: unknown) => {
            filters[`${col}!=`] = val
            return chain
          },
          is: (col: string, val: unknown) => {
            filters[`${col} is`] = val
            return chain
          },
          limit: () => chain,
          order: () => chain,
          single: () =>
            Promise.resolve({ data: singleData, error: selectError }),
          then: (resolve: (r: { data: unknown[]; error: unknown }) => unknown) =>
            Promise.resolve({ data: selectData, error: selectError }).then(resolve),
        }
        return chain
      },
      insert: (row: Record<string, unknown>) => {
        calls.push({ kind: 'insert', table, row })
        return {
          select: () => ({
            single: () =>
              Promise.resolve({
                data: insertError ? null : { id: 'new-truck-id' },
                error: insertError,
              }),
          }),
        }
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

import {
  listTrucks,
  listActiveTrucks,
  getTruck,
  createTruck,
  updateTruck,
  findTruckConflicts,
} from '../trucks'

beforeEach(() => {
  calls.length = 0
  selectData = []
  singleData = null
  selectError = null
  insertError = null
  updateError = null
})

describe('listTrucks', () => {
  it('queries the trucks table ordered by rekisterinumero', async () => {
    selectData = [
      { id: 't-1', rekisterinumero: 'ABC-001', merkki: 'Volvo' },
    ]
    const result = await listTrucks()

    const selects = calls.filter((c): c is SelectCall => c.kind === 'select')
    expect(selects).toHaveLength(1)
    expect(selects[0].table).toBe('trucks')
    expect(selects[0].filters).toEqual({})
    expect(result).toEqual(selectData)
  })

  it('throws when supabase returns an error', async () => {
    selectError = { message: 'rls denied' }
    await expect(listTrucks()).rejects.toMatchObject({ message: 'rls denied' })
  })
})

describe('listActiveTrucks', () => {
  it('filters by status=kaytossa', async () => {
    selectData = []
    await listActiveTrucks()

    const sel = calls.find((c): c is SelectCall => c.kind === 'select')
    expect(sel?.table).toBe('trucks')
    expect(sel?.filters.status).toBe('kaytossa')
  })
})

describe('getTruck', () => {
  it('queries by id and returns the single row', async () => {
    singleData = { id: 't-9', rekisterinumero: 'XYZ-9', merkki: 'Scania' }
    const result = await getTruck('t-9')

    const sel = calls.find((c): c is SelectCall => c.kind === 'select')
    expect(sel?.table).toBe('trucks')
    expect(sel?.filters.id).toBe('t-9')
    expect(result).toEqual(singleData)
  })

  it('returns null when the row is missing', async () => {
    selectError = { message: 'No rows' }
    const result = await getTruck('missing')
    expect(result).toBeNull()
  })
})

describe('createTruck', () => {
  it('inserts the given fields and returns the new id', async () => {
    const result = await createTruck({
      rekisterinumero: 'ABC-001',
      merkki: 'Volvo',
      malli: 'FH16',
      vuosi: 2019,
      hyotykuorma_kg: 18000,
      status: 'kaytossa',
      notes: null,
    })

    const inserts = calls.filter((c): c is InsertCall => c.kind === 'insert')
    expect(inserts).toHaveLength(1)
    expect(inserts[0].table).toBe('trucks')
    expect(inserts[0].row).toMatchObject({
      rekisterinumero: 'ABC-001',
      merkki: 'Volvo',
      malli: 'FH16',
      vuosi: 2019,
      hyotykuorma_kg: 18000,
      status: 'kaytossa',
      notes: null,
    })
    expect(result).toEqual({ ok: true, id: 'new-truck-id' })
  })

  it('returns { ok: false, message } on supabase error', async () => {
    insertError = { message: 'duplicate key value' }
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const result = await createTruck({
      rekisterinumero: 'ABC-001',
      merkki: 'Volvo',
      malli: null,
      vuosi: null,
      hyotykuorma_kg: null,
      status: 'kaytossa',
      notes: null,
    })
    expect(result).toEqual({ ok: false, message: 'duplicate key value' })
    spy.mockRestore()
  })
})

describe('updateTruck', () => {
  it('updates only the given fields', async () => {
    const result = await updateTruck('truck-1', { status: 'huollossa' })

    const updates = calls.filter((c): c is UpdateCall => c.kind === 'update')
    expect(updates).toHaveLength(1)
    expect(updates[0]).toMatchObject({
      table: 'trucks',
      id: 'truck-1',
      patch: { status: 'huollossa' },
    })
    expect(result).toEqual({ ok: true })
  })

  it('returns { ok: false, message } on supabase error', async () => {
    updateError = { message: 'rls denied' }
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const result = await updateTruck('truck-1', { status: 'poistettu' })
    expect(result).toEqual({ ok: false, message: 'rls denied' })
    spy.mockRestore()
  })
})

describe('findTruckConflicts', () => {
  it('queries orders with same truck and date, excluding kirjattu and given order', async () => {
    selectData = []
    await findTruckConflicts({
      truckId: 'truck-1',
      requestedDate: '2026-05-20',
      excludeOrderId: 'order-1',
    })

    const sel = calls.find((c): c is SelectCall => c.kind === 'select')
    expect(sel?.table).toBe('orders')
    expect(sel?.filters.truck_id).toBe('truck-1')
    expect(sel?.filters.requested_date).toBe('2026-05-20')
    expect(sel?.filters['status!=']).toBe('kirjattu')
    expect(sel?.filters['id!=']).toBe('order-1')
    expect(sel?.filters['deleted_at is']).toBeNull()
  })

  it('omits the id!= filter when excludeOrderId is not provided', async () => {
    selectData = []
    await findTruckConflicts({
      truckId: 'truck-1',
      requestedDate: '2026-05-20',
    })

    const sel = calls.find((c): c is SelectCall => c.kind === 'select')
    expect(sel?.filters['id!=']).toBeUndefined()
  })

  it('returns the conflict rows from supabase', async () => {
    selectData = [
      {
        id: 'o-2',
        code: 'K-0002',
        asiakkuus_route: { name: 'A-B', pickup_address: 'A', delivery_address: 'B' },
      },
    ]
    const result = await findTruckConflicts({
      truckId: 'truck-1',
      requestedDate: '2026-05-20',
    })
    expect(result).toEqual(selectData)
  })
})
