import { describe, it, expect, vi, beforeEach } from 'vitest'

type Filter = [op: 'eq' | 'is' | 'not', col: string, value: unknown]
type Call =
  | { kind: 'update'; table: string; patch: Record<string, unknown>; id: string; filters: Filter[] }
  | { kind: 'insert'; table: string; row: Record<string, unknown> }

const calls: Call[] = []
let updateError: unknown = null
let storedAssignment: { driver_id: string | null; truck_id: string | null } | null = null
const notified: [orderId: string, driverId: string, type: string][] = []

vi.mock('../supabase', () => ({
  supabase: {
    from: (table: string) => ({
      update: (patch: Record<string, unknown>) => {
        const filters: Filter[] = []
        const chain = {
          eq: (col: string, value: unknown) => (filters.push(['eq', col, value]), chain),
          is: (col: string, value: unknown) => (filters.push(['is', col, value]), chain),
          not: (col: string, _op: string, value: unknown) => (filters.push(['not', col, value]), chain),
          then: (resolve: (r: { error: unknown }) => unknown) => {
            const id = filters.find(([op, col]) => op === 'eq' && col === 'id')?.[2] as string
            calls.push({ kind: 'update', table, patch, id, filters })
            return Promise.resolve({ error: updateError }).then(resolve)
          },
        }
        return chain
      },
      select: (cols: string) => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: cols === 'driver_id, truck_id' ? storedAssignment : { full_name: 'Dave Driver' },
            error: null,
          }),
        }),
      }),
      insert: async (row: Record<string, unknown>) => {
        calls.push({ kind: 'insert', table, row })
        return { error: null }
      },
    }),
    auth: {
      getUser: async () => ({ data: { user: { id: 'actor-1' } } }),
    },
  },
}))

vi.mock('../notifications', () => ({
  notifyDriverAssigned: (orderId: string, driverId: string, type: string) => {
    notified.push([orderId, driverId, type])
    return Promise.resolve()
  },
}))

import {
  softDeleteOrder,
  restoreOrder,
  assignDriver,
  clearDriver,
  archiveOrder,
  unarchiveOrder,
} from '../orders'

beforeEach(() => {
  calls.length = 0
  notified.length = 0
  updateError = null
  storedAssignment = { driver_id: 'driver-1', truck_id: null }
})

describe('softDeleteOrder', () => {
  it('stamps deleted_at and deleted_by and writes an audit entry', async () => {
    const before = Date.now()
    const result = await softDeleteOrder('o-1', 'user-7')
    const after = Date.now()

    expect(result).toEqual({ ok: true })

    const updates = calls.filter((c) => c.kind === 'update')
    const inserts = calls.filter((c) => c.kind === 'insert')

    expect(updates).toHaveLength(1)
    expect(updates[0]).toMatchObject({ table: 'orders', id: 'o-1' })
    expect(updates[0].kind === 'update' && updates[0].patch.deleted_by).toBe('user-7')

    const deletedAt = new Date(
      (updates[0].kind === 'update' ? updates[0].patch.deleted_at : '') as string,
    ).getTime()
    expect(deletedAt).toBeGreaterThanOrEqual(before)
    expect(deletedAt).toBeLessThanOrEqual(after)

    expect(inserts).toHaveLength(1)
    expect(inserts[0]).toMatchObject({
      table: 'audit_log',
      row: { actor_id: 'actor-1', action: 'delete', entity_type: 'order', entity_id: 'o-1' },
    })
  })

  it('surfaces supabase errors without logging', async () => {
    updateError = { message: 'rls denied' }
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})

    const result = await softDeleteOrder('o-2', 'user-7')

    expect(result.ok).toBe(false)
    // No audit_log insert when the update failed.
    expect(calls.some((c) => c.kind === 'insert')).toBe(false)
    spy.mockRestore()
  })
})

describe('restoreOrder', () => {
  it('clears deleted_at and deleted_by and writes an audit entry', async () => {
    const result = await restoreOrder('o-1')

    expect(result).toEqual({ ok: true })

    const updates = calls.filter((c) => c.kind === 'update')
    expect(updates[0]).toMatchObject({
      table: 'orders',
      id: 'o-1',
      patch: { deleted_at: null, deleted_by: null },
    })

    const inserts = calls.filter((c) => c.kind === 'insert')
    expect(inserts[0]).toMatchObject({
      table: 'audit_log',
      row: { action: 'restore', entity_type: 'order', entity_id: 'o-1' },
    })
  })
})

// The status step between 'tilattu' and 'kuski_maaritetty' is the database's
// (migration 008). The helpers never send a status computed from the
// caller's copy of the order; the only status write is conditional on the
// row as stored, for a database the migration has not reached yet.
const orderUpdates = () =>
  calls.filter((c): c is Extract<Call, { kind: 'update' }> => c.kind === 'update' && c.table === 'orders')

describe('assignDriver', () => {
  it('writes only the driver, then moves the order on only if it is still tilattu with a driver', async () => {
    storedAssignment = { driver_id: null, truck_id: null }
    const result = await assignDriver('o-1', 'driver-1')

    expect(result).toEqual({ ok: true })
    const [driverWrite, statusSync] = orderUpdates()
    expect(driverWrite.patch).toEqual({ driver_id: 'driver-1' })
    expect(statusSync.patch).toEqual({ status: 'kuski_maaritetty' })
    expect(statusSync.filters).toEqual([
      ['eq', 'id', 'o-1'],
      ['eq', 'status', 'tilattu'],
      ['not', 'driver_id', null],
    ])
  })

  it('sends no status write when the driver write fails', async () => {
    updateError = { message: 'rls denied' }
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})

    const result = await assignDriver('o-1', 'driver-1')

    expect(result.ok).toBe(false)
    expect(orderUpdates()).toHaveLength(1)
    spy.mockRestore()
  })
})

describe('assignDriver replacing a driver', () => {
  // The caller's copy may predate another dispatcher's pick; the stored
  // driver is the one who loses the job and must be told.
  it('notifies and audits the stored previous driver', async () => {
    storedAssignment = { driver_id: 'driver-2', truck_id: null }

    await assignDriver('o-1', 'driver-1')

    expect(notified).toContainEqual(['o-1', 'driver-2', 'unassigned'])
    expect(notified).toContainEqual(['o-1', 'driver-1', 'assigned'])
    expect(calls).toContainEqual(
      expect.objectContaining({
        kind: 'insert',
        row: expect.objectContaining({
          action: 'assign_driver',
          metadata: expect.objectContaining({ previous_driver_id: 'driver-2' }),
        }),
      }),
    )
  })
})

describe('clearDriver', () => {
  it('writes only the driver, then returns the order to tilattu only if it is kuski_maaritetty without one', async () => {
    const result = await clearDriver('o-1')

    expect(result).toEqual({ ok: true })
    const [driverWrite, statusSync] = orderUpdates()
    expect(driverWrite.patch).toEqual({ driver_id: null })
    expect(statusSync.patch).toEqual({ status: 'tilattu' })
    expect(statusSync.filters).toEqual([
      ['eq', 'id', 'o-1'],
      ['eq', 'status', 'kuski_maaritetty'],
      ['is', 'driver_id', null],
    ])
    expect(calls.some((c) => c.kind === 'insert' && c.row.action === 'clear_driver')).toBe(true)
  })

  // A board loaded before another dispatcher swapped the driver still shows
  // the old one; the stored driver is the one who loses the job.
  it('audits and notifies the stored driver, not the caller\'s copy', async () => {
    storedAssignment = { driver_id: 'driver-2', truck_id: null }

    await clearDriver('o-1')

    expect(notified).toEqual([['o-1', 'driver-2', 'unassigned']])
    expect(calls).toContainEqual(
      expect.objectContaining({
        kind: 'insert',
        row: expect.objectContaining({ action: 'clear_driver', metadata: { previous_driver_id: 'driver-2' } }),
      }),
    )
  })
})

describe('archiveOrder / unarchiveOrder', () => {
  it('updates archived=true and logs archive only when the update succeeds', async () => {
    const result = await archiveOrder('o-9')

    expect(result).toEqual({ ok: true })
    expect(orderUpdates()[0]).toMatchObject({ id: 'o-9', patch: { archived: true } })
    expect(calls).toContainEqual(
      expect.objectContaining({
        kind: 'insert',
        row: expect.objectContaining({ action: 'archive', entity_type: 'order', entity_id: 'o-9' }),
      }),
    )
  })

  it('does not write an audit entry when archive or unarchive fails', async () => {
    updateError = { message: 'rls denied' }
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})

    expect((await archiveOrder('o-9')).ok).toBe(false)
    expect((await unarchiveOrder('o-9')).ok).toBe(false)
    expect(calls.some((c) => c.kind === 'insert')).toBe(false)

    spy.mockRestore()
  })
})
