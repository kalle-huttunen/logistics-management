import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import HallintapaneeliPage from '../HallintapaneeliPage'

// The dispatcher's only confirmation that an assignment landed is the 1.5 s
// ring on the card slot. It lives in the card's state, so the board must stay
// mounted through the refetch that follows every assignment; only the first
// load may swap the page for the spinner.

type Row = Record<string, unknown>

const DRIVER = { id: 'driver-1', full_name: 'Dave Driver', role: 'driver', active: true }
const DRIVER_2 = { id: 'driver-2', full_name: 'Dina Driver', role: 'driver', active: true }
const TRUCK = { id: 'truck-1', rekisterinumero: 'ABC-123', merkki: 'Volvo', status: 'kaytossa' }

let db: Record<string, Row[]> = {}
let ordersReads = 0
// While set, every orders read waits on it: the page is caught mid-fetch.
let ordersGate: Promise<void> | null = null

function holdOrdersReads() {
  let release = () => {}
  ordersGate = new Promise<void>((resolve) => {
    release = resolve
  })
  return () => {
    ordersGate = null
    release()
  }
}

function applyOrderPatch(row: Row, patch: Row): Row {
  const next: Row = { ...row, ...patch }
  if ('driver_id' in patch) {
    const d = [DRIVER, DRIVER_2].find((x) => x.id === patch.driver_id)
    next.driver = d ? { id: d.id, full_name: d.full_name } : null
  }
  if ('truck_id' in patch) {
    next.truck = patch.truck_id ? { id: TRUCK.id, rekisterinumero: TRUCK.rekisterinumero, merkki: TRUCK.merkki } : null
  }
  return next
}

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
          // Single-row read of the stored assignment: never held by the gate
          // and not counted as a board refetch.
          maybeSingle: async () => ({
            data: (db[table] ?? []).find((r) => eqs.every(([c, v]) => r[c] === v)) ?? null,
            error: null,
          }),
          is: () => chain,
          in: () => chain,
          order: () => chain,
          then: (resolve: (r: { data: Row[]; error: null }) => unknown) => {
            const gate = table === 'orders' ? ordersGate : null
            if (table === 'orders') ordersReads++
            return (gate ?? Promise.resolve())
              .then(() => ({ data: db[table] ?? [], error: null }))
              .then(resolve)
          },
        }
        return chain
      },
      // Filters are evaluated against the stored row, like PostgREST's, so a
      // conditional update only lands when the current row matches.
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
            if (table === 'orders') {
              db.orders = db.orders.map((o) => (filters.every((f) => f(o)) ? applyOrderPatch(o, patch) : o))
            }
            return Promise.resolve({ error: null }).then(resolve)
          },
        }
        return chain
      },
    }),
  },
}))

vi.mock('@/lib/use-auth', () => ({ useAuth: () => ({ user: { id: 'admin-1' } }) }))
vi.mock('@/lib/use-toast', () => ({ useToast: () => ({ showToast: () => {}, dismiss: () => {} }) }))
vi.mock('@/lib/audit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/audit')>()),
  logAction: () => {},
}))
let notified: [orderId: string, driverId: string, type: string][] = []
vi.mock('@/lib/notifications', () => ({
  notifyDriverAssigned: (orderId: string, driverId: string, type: string) => {
    notified.push([orderId, driverId, type])
    return Promise.resolve()
  },
}))
vi.mock('@/lib/trucks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/trucks')>()),
  findTruckConflicts: async () => [],
}))

beforeEach(() => {
  ordersReads = 0
  ordersGate = null
  notified = []
  db = {
    orders: [
      {
        id: 'order-1',
        code: 'K-0001',
        status: 'tilattu',
        driver_id: null,
        truck_id: null,
        cargo_description: 'Soraa',
        requested_date: '2026-05-18',
        asiakkuus: { id: 'asiakkuus-1', name: 'Asiakas Oy' },
        asiakkuus_route: { name: 'Sorakuljetus', pickup_address: 'Kuopio', delivery_address: 'Siilinjärvi' },
        driver: null,
        truck: null,
      },
    ],
    profiles: [DRIVER, DRIVER_2],
    kirjaukset: [],
    asiakkuudet: [],
    trucks: [TRUCK],
  }
})

const card = () => screen.getByRole('button', { name: /^K-0001 / })

describe('HallintapaneeliPage refetch', () => {
  it('shows the full-page spinner while the board loads the first time', async () => {
    const release = holdOrdersReads()
    render(<HallintapaneeliPage />)

    expect(await screen.findByText('Ladataan…')).toBeInTheDocument()

    await act(async () => release())
    expect(await screen.findByRole('button', { name: /^K-0001 / })).toBeInTheDocument()
    expect(screen.queryByText('Ladataan…')).not.toBeInTheDocument()
  })

  it.each([
    // A truck alone leaves the order in Tilattu: the same card node rings.
    { kind: 'truck', slot: 'Määritä auto…', value: TRUCK.id, chip: TRUCK.rekisterinumero, column: /^Tilattu,/, moves: false },
    // A driver moves it to Kuski määritetty: the card mounts there and rings.
    // Owner's choice (driver alone, SYSTEM.md § Driver assignment rule).
    { kind: 'driver', slot: 'Määritä kuski…', value: DRIVER.id, chip: DRIVER.full_name, column: /^Kuski määritetty,/, moves: true },
  ])('keeps the board mounted through the $kind assignment refetch and rings the slot', async ({ slot, value, chip, column, moves }) => {
    render(<HallintapaneeliPage />)
    const before = await screen.findByRole('button', { name: /^K-0001 / })
    const readsBefore = ordersReads

    const release = holdOrdersReads()
    fireEvent.change(within(before).getByLabelText(slot), { target: { value } })
    await waitFor(() => expect(ordersReads).toBe(readsBefore + 1))

    // Refetch in flight: same card node, no spinner, progress on the button,
    // the pick still shown, and the board takes no input on stale rows.
    expect(screen.queryByText('Ladataan…')).not.toBeInTheDocument()
    expect(card()).toBe(before)
    expect(screen.getByRole('button', { name: 'Päivitä tilaukset' })).toBeDisabled()
    expect(within(before).getByLabelText(slot)).toHaveValue(value)
    expect(before.closest('[inert]')).not.toBeNull()

    await act(async () => release())

    const after = await within(screen.getByRole('region', { name: column })).findByRole('button', {
      name: /^K-0001 /,
    })
    const assigned = await within(after).findByText(chip)
    expect(after === before).toBe(!moves)
    expect(assigned.closest('.ring-brand-800')).not.toBeNull()
    expect(after.closest('[inert]')).toBeNull()
  })
})

describe('HallintapaneeliPage order status', () => {
  // Status follows the row as stored, not the board's copy: the database
  // (migration 008) or, before it is applied, a conditional update decides.
  // Owner's choice (driver alone, SYSTEM.md § Driver assignment rule).
  it('moves a tilattu order to kuski_maaritetty when a driver is set without a truck', async () => {
    render(<HallintapaneeliPage />)
    const before = await screen.findByRole('button', { name: /^K-0001 / })

    fireEvent.change(within(before).getByLabelText('Määritä kuski…'), { target: { value: DRIVER.id } })

    await waitFor(() => expect(db.orders[0].status).toBe('kuski_maaritetty'))
  })

  it('does not move an order back when the board is stale', async () => {
    db.orders[0] = { ...db.orders[0], truck_id: TRUCK.id, truck: { ...TRUCK } }
    render(<HallintapaneeliPage />)
    const before = await screen.findByRole('button', { name: /^K-0001 / })

    // Behind this board another dispatcher assigned a driver who has loaded.
    // A new array, so the page's copy keeps the old row.
    db.orders = [{ ...db.orders[0], driver_id: 'driver-2', status: 'lastattu' }]

    fireEvent.change(within(before).getByLabelText('Määritä kuski…'), { target: { value: DRIVER.id } })
    // The stored row has a driver, so the pick is a replacement.
    fireEvent.click(await screen.findByRole('button', { name: 'Vaihda' }))

    await waitFor(() => expect(db.orders[0].driver_id).toBe(DRIVER.id))
    expect(db.orders[0].status).toBe('lastattu')
  })
})

describe('HallintapaneeliPage order detail modal', () => {
  async function openModal() {
    fireEvent.click(await screen.findByRole('button', { name: /^K-0001 / }))
    return screen.findByRole('dialog', { name: /^Tilauksen tiedot/ })
  }
  const driverSelect = (dialog: HTMLElement) => within(dialog).getAllByRole('combobox')[0]

  it('stays open through the refetch after a driver pick in it', async () => {
    render(<HallintapaneeliPage />)
    const dialog = await openModal()
    const readsBefore = ordersReads

    const release = holdOrdersReads()
    fireEvent.change(driverSelect(dialog), { target: { value: DRIVER.id } })
    await waitFor(() => expect(ordersReads).toBe(readsBefore + 1))
    expect(screen.getByRole('dialog', { name: /^Tilauksen tiedot/ })).toBe(dialog)

    await act(async () => release())
    await waitFor(() => expect(driverSelect(dialog)).toHaveValue(DRIVER.id))
    expect(screen.getByRole('dialog', { name: /^Tilauksen tiedot/ })).toBe(dialog)
  })

  // The board's copy still has no driver while the refetch runs; a second
  // pick must still be treated as replacing the first.
  it('asks before replacing a driver picked moments ago, and tells that driver', async () => {
    render(<HallintapaneeliPage />)
    const dialog = await openModal()
    const readsBefore = ordersReads

    const release = holdOrdersReads()
    fireEvent.change(driverSelect(dialog), { target: { value: DRIVER.id } })
    await waitFor(() => expect(ordersReads).toBe(readsBefore + 1))

    fireEvent.change(driverSelect(dialog), { target: { value: DRIVER_2.id } })
    expect(await screen.findByRole('dialog', { name: 'Vaihda kuski' })).toHaveTextContent(DRIVER.full_name)
    fireEvent.click(screen.getByRole('button', { name: 'Vaihda' }))

    await waitFor(() => expect(db.orders[0].driver_id).toBe(DRIVER_2.id))
    expect(notified).toContainEqual(['order-1', DRIVER.id, 'unassigned'])
    await act(async () => release())
  })
})

describe('HallintapaneeliPage quick filters', () => {
  it('toggles the unassigned KPI filter and clears filters with one click', async () => {
    db.orders = [
      ...db.orders,
      {
        id: 'order-2',
        code: 'K-0002',
        status: 'kuski_maaritetty',
        driver_id: DRIVER.id,
        truck_id: null,
        cargo_description: 'Sepeliä',
        requested_date: '2026-05-18',
        asiakkuus: { id: 'asiakkuus-1', name: 'Asiakas Oy' },
        asiakkuus_route: { name: 'Sepelikuljetus', pickup_address: 'Kuopio', delivery_address: 'Lapinlahti' },
        driver: { id: DRIVER.id, full_name: DRIVER.full_name },
        truck: null,
      },
    ]

    render(<HallintapaneeliPage />)
    expect(await screen.findByRole('button', { name: /^K-0001 / })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^K-0002 / })).toBeInTheDocument()

    const noDriverBtn = screen.getByRole('button', { name: /Ei kuskia/ })
    fireEvent.click(noDriverBtn)

    expect(noDriverBtn).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /^K-0001 / })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^K-0002 / })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Tyhjennä suodattimet' }))
    expect(screen.getByRole('button', { name: /^K-0002 / })).toBeInTheDocument()
  })
})
