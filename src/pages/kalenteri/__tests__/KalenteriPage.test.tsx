import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { format } from 'date-fns'
import KalenteriPage from '../KalenteriPage'

// The calendar's copy of an order can predate another dispatcher's change.
// Who gets asked about, told about and audited as the replaced driver or
// truck must come from the stored row, not from that copy.

type Row = Record<string, unknown>

const DRIVER = { id: 'driver-1', full_name: 'Dave Driver', role: 'driver', active: true }
const DRIVER_2 = { id: 'driver-2', full_name: 'Dina Driver', role: 'driver', active: true }
const TRUCK = { id: 'truck-1', rekisterinumero: 'ABC-123', merkki: 'Volvo', status: 'kaytossa' }
const TRUCK_2 = { id: 'truck-2', rekisterinumero: 'XYZ-789', merkki: 'Scania', status: 'kaytossa' }

let db: Record<string, Row[]> = {}
let ordersError: unknown = null
let notified: [orderId: string, driverId: string, type: string][] = []
let audited: [action: string, entityId: string | undefined, metadata: unknown][] = []

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => ({
      select: () => {
        const eqs: [string, unknown][] = []
        const chain = {
          eq: (col: string, value: unknown) => {
            eqs.push([col, value])
            return chain
          },
          is: () => chain,
          in: () => chain,
          gte: () => chain,
          lte: () => chain,
          order: () => chain,
          maybeSingle: async () => ({
            data: (db[table] ?? []).find((r) => eqs.every(([c, v]) => r[c] === v)) ?? null,
            error: null,
          }),
          // List reads return a copy, so later changes to `db` stay invisible
          // to the page until it refetches, like a real stale copy.
          then: (resolve: (r: { data: Row[] | null; error: unknown }) => unknown) =>
            Promise.resolve(
              table === 'orders' && ordersError
                ? { data: null, error: ordersError }
                : { data: [...(db[table] ?? [])], error: null },
            ).then(resolve),
        }
        return chain
      },
      update: (patch: Row) => {
        const filters: ((row: Row) => boolean)[] = []
        const chain = {
          eq: (col: string, value: unknown) => {
            filters.push((row) => row[col] === value)
            return chain
          },
          is: (col: string, value: null) => {
            filters.push((row) => row[col] === value)
            return chain
          },
          not: (col: string, _op: 'is', value: null) => {
            filters.push((row) => row[col] !== value)
            return chain
          },
          then: (resolve: (r: { error: null }) => unknown) => {
            db[table] = (db[table] ?? []).map((r) => (filters.every((f) => f(r)) ? { ...r, ...patch } : r))
            return Promise.resolve({ error: null }).then(resolve)
          },
        }
        return chain
      },
    }),
  },
}))

vi.mock('@/lib/use-toast', () => ({ useToast: () => ({ showToast: () => {}, dismiss: () => {} }) }))
vi.mock('@/lib/audit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/audit')>()),
  logAction: (action: string, _type: string, entityId?: string, metadata?: unknown) => {
    audited.push([action, entityId, metadata])
  },
}))
let conflicts: { id: string; code: string }[] = []
vi.mock('@/lib/trucks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/trucks')>()),
  findTruckConflicts: async () => conflicts,
}))
vi.mock('@/lib/notifications', () => ({
  notifyDriverAssigned: (orderId: string, driverId: string, type: string) => {
    notified.push([orderId, driverId, type])
    return Promise.resolve()
  },
}))

function order(overrides: Row): Row {
  return {
    id: 'order-1',
    code: 'K-0001',
    status: 'tilattu',
    driver_id: null,
    truck_id: null,
    driver: null,
    truck: null,
    cargo_description: 'Soraa',
    requested_date: format(new Date(), 'yyyy-MM-dd'),
    asiakkuus_route: { name: 'Sorakuljetus', pickup_address: 'Kuopio', delivery_address: 'Siilinjärvi' },
    ...overrides,
  }
}

beforeEach(() => {
  notified = []
  audited = []
  conflicts = []
  ordersError = null
  window.localStorage.setItem('kalenteri-view-mode', 'day')
  db = {
    orders: [order({})],
    profiles: [DRIVER, DRIVER_2],
    trucks: [TRUCK, TRUCK_2],
  }
})

async function openModal() {
  fireEvent.click(await screen.findByRole('button', { name: /K-0001/ }))
  return screen.findByRole('dialog', { name: /^Tilauksen tiedot/ })
}

describe('KalenteriPage driver assignment from a stale copy', () => {
  it('asks before replacing a driver assigned after the calendar loaded, and tells that driver', async () => {
    render(<KalenteriPage />)
    const dialog = await openModal()

    // Another dispatcher assigns Dina behind this calendar.
    db.orders = [order({ driver_id: DRIVER_2.id, status: 'kuski_maaritetty' })]

    fireEvent.change(within(dialog).getAllByRole('combobox')[0], { target: { value: DRIVER.id } })
    expect(await screen.findByRole('dialog', { name: 'Vaihda kuski' })).toHaveTextContent(DRIVER_2.full_name)
    fireEvent.click(screen.getByRole('button', { name: 'Vaihda' }))

    await waitFor(() => expect(db.orders[0].driver_id).toBe(DRIVER.id))
    expect(notified).toContainEqual(['order-1', DRIVER_2.id, 'unassigned'])
  })

  it('does not tell a driver who was already removed', async () => {
    db.orders = [order({ driver_id: DRIVER_2.id, status: 'kuski_maaritetty', driver: { id: DRIVER_2.id, full_name: DRIVER_2.full_name } })]
    render(<KalenteriPage />)
    const dialog = await openModal()

    // Another dispatcher clears Dina behind this calendar.
    db.orders = [order({ driver_id: null, status: 'tilattu' })]

    fireEvent.change(within(dialog).getAllByRole('combobox')[0], { target: { value: DRIVER.id } })

    await waitFor(() => expect(db.orders[0].driver_id).toBe(DRIVER.id))
    expect(screen.queryByRole('dialog', { name: 'Vaihda kuski' })).not.toBeInTheDocument()
    expect(notified).toEqual([['order-1', DRIVER.id, 'assigned']])
  })
})

describe('KalenteriPage truck assignment', () => {
  // A planned-truck change is audited like on the board, with the truck the
  // order really had before, even when the calendar's copy is older.
  it('audits a truck change against the stored truck', async () => {
    render(<KalenteriPage />)
    const dialog = await openModal()

    // Another dispatcher planned truck ABC-123 behind this calendar.
    db.orders = [order({ truck_id: TRUCK.id })]

    const picker = within(dialog).getAllByRole('combobox')[1]
    await waitFor(() => expect(picker).toBeEnabled())
    fireEvent.change(picker, { target: { value: TRUCK_2.id } })

    await waitFor(() => expect(db.orders[0].truck_id).toBe(TRUCK_2.id))
    expect(audited).toContainEqual([
      'change_truck',
      'order-1',
      expect.objectContaining({ from_truck_id: TRUCK.id, to_truck_id: TRUCK_2.id, to_rekisterinumero: TRUCK_2.rekisterinumero }),
    ])
  })

  it('audits clearing the truck', async () => {
    db.orders = [order({ truck_id: TRUCK.id, truck: { id: TRUCK.id, rekisterinumero: TRUCK.rekisterinumero, merkki: TRUCK.merkki } })]
    render(<KalenteriPage />)
    const dialog = await openModal()

    const picker = within(dialog).getAllByRole('combobox')[1]
    await waitFor(() => expect(picker).toBeEnabled())
    fireEvent.change(picker, { target: { value: '' } })

    await waitFor(() => expect(db.orders[0].truck_id).toBeNull())
    expect(audited).toContainEqual(['clear_truck', 'order-1', expect.objectContaining({ from_truck_id: TRUCK.id })])
  })

  // Same check and dialog as the board: a truck already planned for another
  // order that day is only set after the dispatcher confirms.
  it('warns before double-booking a truck and records the warning', async () => {
    conflicts = [{ id: 'order-2', code: 'K-0002' }]
    render(<KalenteriPage />)
    const dialog = await openModal()

    const picker = within(dialog).getAllByRole('combobox')[1]
    await waitFor(() => expect(picker).toBeEnabled())
    fireEvent.change(picker, { target: { value: TRUCK_2.id } })

    expect(await screen.findByRole('dialog', { name: 'Auto on jo varattu' })).toHaveTextContent('K-0002')
    expect(db.orders[0].truck_id).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Määritä silti' }))

    await waitFor(() => expect(db.orders[0].truck_id).toBe(TRUCK_2.id))
    expect(audited).toContainEqual([
      'assign_truck',
      'order-1',
      expect.objectContaining({ truck_id: TRUCK_2.id, warned_conflict_with: ['order-2'] }),
    ])
  })
})

describe('KalenteriPage error handling', () => {
  it('renders ErrorMessage instead of an empty day when the orders query fails', async () => {
    ordersError = { message: 'connection lost' }
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})

    render(<KalenteriPage />)

    expect(await screen.findByText('Kalenterin tietojen haku epäonnistui')).toBeInTheDocument()
    expect(screen.queryByText(/Ei kuormia tänä päivänä/)).not.toBeInTheDocument()

    spy.mockRestore()
  })
})
