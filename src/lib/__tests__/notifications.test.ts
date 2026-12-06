import { describe, it, expect, vi, beforeEach } from 'vitest'

const invokeSpy = vi.fn()

vi.mock('../supabase', () => ({
  supabase: {
    functions: { invoke: (name: string, opts: unknown) => invokeSpy(name, opts) },
  },
}))

import { notifyNewOrder, notifyDriverAssigned, notifyNewUser } from '../notifications'

beforeEach(() => {
  invokeSpy.mockReset()
  invokeSpy.mockResolvedValue({ data: null, error: null })
})

describe('notifyNewOrder', () => {
  it('only sends the order id (recipient lookup happens server-side)', async () => {
    await notifyNewOrder('order-1')
    expect(invokeSpy).toHaveBeenCalledWith('notify-order', {
      body: { order_id: 'order-1' },
    })
  })
})

describe('notifyDriverAssigned', () => {
  it('passes order_id + driver_id + type', async () => {
    await notifyDriverAssigned('order-1', 'driver-9', 'unassigned')
    expect(invokeSpy).toHaveBeenCalledWith('notify-driver-assigned', {
      body: { type: 'unassigned', order_id: 'order-1', driver_id: 'driver-9' },
    })
  })

  it('defaults type to "assigned"', async () => {
    await notifyDriverAssigned('order-1', 'driver-9')
    expect(invokeSpy).toHaveBeenCalledWith('notify-driver-assigned', {
      body: { type: 'assigned', order_id: 'order-1', driver_id: 'driver-9' },
    })
  })
})

describe('notifyNewUser', () => {
  it('passes only user_id + password + login_url', async () => {
    // jsdom supplies a window.location.origin for us.
    await notifyNewUser('user-42', 'TempPwd123!')
    expect(invokeSpy).toHaveBeenCalledOnce()
    const [fn, opts] = invokeSpy.mock.calls[0] as [string, { body: Record<string, unknown> }]
    expect(fn).toBe('notify-welcome')
    expect(opts.body.user_id).toBe('user-42')
    expect(opts.body.password).toBe('TempPwd123!')
    expect(typeof opts.body.login_url).toBe('string')
  })
})
