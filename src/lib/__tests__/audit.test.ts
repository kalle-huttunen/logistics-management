import { describe, it, expect, vi, beforeEach } from 'vitest'

const insertSpy = vi.fn()
const getUserSpy = vi.fn()

vi.mock('../supabase', () => ({
  supabase: {
    auth: { getUser: () => getUserSpy() },
    from: (table: string) => ({
      insert: (row: unknown) => insertSpy(table, row),
    }),
  },
}))

import { logAction } from '../audit'

beforeEach(() => {
  insertSpy.mockReset()
  getUserSpy.mockReset()
  insertSpy.mockResolvedValue({ error: null })
})

describe('logAction', () => {
  it('inserts with actor_id from the current user', async () => {
    getUserSpy.mockResolvedValue({ data: { user: { id: 'user-1' } } })

    await logAction('create', 'order', 'order-42', { note: 'hello' })

    expect(insertSpy).toHaveBeenCalledOnce()
    expect(insertSpy).toHaveBeenCalledWith('audit_log', {
      actor_id: 'user-1',
      action: 'create',
      entity_type: 'order',
      entity_id: 'order-42',
      metadata: { note: 'hello' },
    })
  })

  it('defaults entity_id to null and metadata to an empty object', async () => {
    getUserSpy.mockResolvedValue({ data: { user: { id: 'user-1' } } })

    await logAction('status_change', 'order')

    expect(insertSpy).toHaveBeenCalledWith('audit_log', {
      actor_id: 'user-1',
      action: 'status_change',
      entity_type: 'order',
      entity_id: null,
      metadata: {},
    })
  })

  it('is a no-op when there is no authenticated user', async () => {
    getUserSpy.mockResolvedValue({ data: { user: null } })

    await logAction('create', 'user', 'u-1')

    expect(insertSpy).not.toHaveBeenCalled()
  })
})
