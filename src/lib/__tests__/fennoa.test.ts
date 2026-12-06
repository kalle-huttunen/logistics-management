import { describe, it, expect, vi, beforeEach } from 'vitest'

const invokeSpy = vi.fn()

vi.mock('../supabase', () => ({
  supabase: {
    functions: { invoke: (name: string, opts: unknown) => invokeSpy(name, opts) },
  },
}))

import {
  syncCustomerToFennoa,
  createFennoaInvoice,
  approveFennoaInvoice,
} from '../fennoa'

beforeEach(() => {
  invokeSpy.mockReset()
})

describe('fennoa helpers', () => {
  it('syncCustomerToFennoa passes asiakkuus_id and returns function data', async () => {
    invokeSpy.mockResolvedValue({
      data: { success: true, fennoa_customer_id: 101 },
      error: null,
    })
    const result = await syncCustomerToFennoa('asi-1')
    expect(invokeSpy).toHaveBeenCalledWith('fennoa-sync-customer', {
      body: { asiakkuus_id: 'asi-1' },
    })
    expect(result).toEqual({ success: true, fennoa_customer_id: 101 })
  })

  it('createFennoaInvoice throws when Edge Function returns a transport error', async () => {
    invokeSpy.mockResolvedValue({ data: null, error: { message: 'network down' } })
    await expect(createFennoaInvoice('k-1')).rejects.toThrow('network down')
  })

  it('createFennoaInvoice throws when Fennoa returns a domain error in data', async () => {
    invokeSpy.mockResolvedValue({ data: { error: 'Kirjaus not found' }, error: null })
    await expect(createFennoaInvoice('k-1')).rejects.toThrow('Kirjaus not found')
  })

  it('approveFennoaInvoice defaults send=false and forwards the flag', async () => {
    invokeSpy.mockResolvedValue({ data: { status: 'approved' }, error: null })
    await approveFennoaInvoice('k-1')
    expect(invokeSpy).toHaveBeenCalledWith('fennoa-approve-invoice', {
      body: { kirjaus_id: 'k-1', send: false },
    })

    invokeSpy.mockClear()
    invokeSpy.mockResolvedValue({ data: { status: 'sent' }, error: null })
    await approveFennoaInvoice('k-1', true)
    expect(invokeSpy).toHaveBeenCalledWith('fennoa-approve-invoice', {
      body: { kirjaus_id: 'k-1', send: true },
    })
  })
})
