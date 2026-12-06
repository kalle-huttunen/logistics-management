import { useCallback, useEffect, useMemo, useState } from 'react'
import { Plus, RefreshCw, X } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import type { Asiakkuus, Kirjaus, Order, OrderStatus, Profile, Truck } from '@/types/database'
import { ORDER_STATUS_LABELS, ORDER_STATUS_SEQUENCE } from '@/types/database'
import LoadingSpinner from '@/components/LoadingSpinner'
import ErrorMessage from '@/components/ErrorMessage'
import { KpiStrip } from '@/components/KpiCard'
import Button from '@/components/Button'
import PageHeader from '@/components/PageHeader'
import RouteLine from '@/components/RouteLine'
import { fieldClass } from '@/components/FormField'
import OrderDetailModal from '@/components/OrderDetailModal'
import { AssignmentDialogs } from '@/components/AssignmentDialogs'
import { useAuth } from '@/lib/use-auth'
import { useToast } from '@/lib/use-toast'
import {
  archiveOrder as archiveOrderLib,
  matchesOrderSearch,
  restoreOrder,
  softDeleteOrder,
  unarchiveOrder as unarchiveOrderLib,
} from '@/lib/orders'
import { useOrderAssignment } from '@/lib/use-order-assignment'
import { AdminOrderForm } from './AdminOrderForm'
import { KanbanCard } from './KanbanCard'

// One grid template for the route line and the columns beneath it, so each
// stop sits above its column. Fixed 15rem columns scroll sideways on tablets;
// at lg+ the five columns share the width with no horizontal scroll.
const BOARD_GRID = 'grid-cols-[repeat(5,15rem)] gap-3 lg:grid-cols-5 lg:gap-2 xl:gap-3'

export default function HallintapaneeliPage() {
  const { user } = useAuth()
  const { showToast } = useToast()
  const [orders, setOrders] = useState<Order[]>([])
  const [kirjaukset, setKirjaukset] = useState<Kirjaus[]>([])
  const [drivers, setDrivers] = useState<Profile[]>([])
  const [trucks, setTrucks] = useState<Truck[]>([])
  const [allAsiakkuudet, setAllAsiakkuudet] = useState<Asiakkuus[]>([])
  const [customers, setCustomers] = useState<Profile[]>([])
  const [loading, setLoading] = useState(true)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [driverFilter, setDriverFilter] = useState<string>('all')
  const [customerFilter, setCustomerFilter] = useState<string>('all')
  const [stageQuickFilter, setStageQuickFilter] = useState<'all' | 'in_motion'>('all')
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null)
  const [search, setSearch] = useState('')
  const [showCreateForm, setShowCreateForm] = useState(false)

  const fetchBoard = useCallback(async () => {
    setLoading(true)
    setError(null)

    const [ordersRes, kirjauksetRes] = await Promise.all([
      supabase
        .from('orders')
        .select<string, Order>(
          '*, customer:profiles!orders_customer_id_fkey(id, full_name), driver:profiles!orders_driver_id_fkey(id, full_name), asiakkuus:asiakkuudet(id, name), asiakkuus_route:asiakkuus_routes(name, pickup_address, delivery_address), truck:trucks(id, rekisterinumero, merkki)',
        )
        .eq('archived', false)
        .is('deleted_at', null)
        .order('requested_date', { ascending: true }),
      supabase
        .from('kirjaukset')
        .select<string, Kirjaus>('*, driver:profiles!kirjaukset_driver_id_fkey(id, full_name)')
        .order('created_at', { ascending: false }),
    ])

    if (ordersRes.error) {
      setError('Tietojen haku epäonnistui')
      console.error(ordersRes.error)
    } else {
      setOrders(ordersRes.data ?? [])
    }
    if (kirjauksetRes.data) setKirjaukset(kirjauksetRes.data)

    setLoading(false)
    if (!ordersRes.error) setLoaded(true)
  }, [])

  const fetchAll = useCallback(async () => {
    setLoading(true)
    setError(null)

    const [ordersRes, driversRes, kirjauksetRes, asiakkuudetRes, customersRes, trucksRes] =
      await Promise.all([
        supabase
          .from('orders')
          .select<string, Order>(
            '*, customer:profiles!orders_customer_id_fkey(id, full_name), driver:profiles!orders_driver_id_fkey(id, full_name), asiakkuus:asiakkuudet(id, name), asiakkuus_route:asiakkuus_routes(name, pickup_address, delivery_address), truck:trucks(id, rekisterinumero, merkki)',
          )
          .eq('archived', false)
          .is('deleted_at', null)
          .order('requested_date', { ascending: true }),
        supabase
          .from('profiles')
          .select<string, Profile>('*')
          .in('role', ['driver', 'subcontractor'])
          .eq('active', true)
          .order('full_name'),
        supabase
          .from('kirjaukset')
          .select<string, Kirjaus>('*, driver:profiles!kirjaukset_driver_id_fkey(id, full_name)')
          .order('created_at', { ascending: false }),
        supabase.from('asiakkuudet').select<string, Asiakkuus>('*').eq('active', true).order('name'),
        supabase
          .from('profiles')
          .select<string, Profile>('id, email, full_name, role, asiakkuus_id, active, phone')
          .eq('role', 'customer')
          .eq('active', true)
          .order('full_name'),
        supabase
          .from('trucks')
          .select<string, Truck>('*')
          .eq('status', 'kaytossa')
          .order('rekisterinumero'),
      ])

    if (ordersRes.error) {
      setError('Tietojen haku epäonnistui')
      console.error(ordersRes.error)
    } else {
      setOrders(ordersRes.data ?? [])
    }

    if (driversRes.data) setDrivers(driversRes.data)
    if (kirjauksetRes.data) setKirjaukset(kirjauksetRes.data)
    if (asiakkuudetRes.data) setAllAsiakkuudet(asiakkuudetRes.data)
    if (customersRes.data) setCustomers(customersRes.data)
    if (trucksRes.data) setTrucks(trucksRes.data)

    setLoading(false)
    if (!ordersRes.error) setLoaded(true)
  }, [])

  useEffect(() => {
    Promise.resolve().then(fetchAll)
  }, [fetchAll])

  const asiakkuudet = useMemo(() => {
    const map = new Map<string, string>()
    for (const o of orders) {
      if (o.asiakkuus?.id) map.set(o.asiakkuus.id, o.asiakkuus.name)
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]))
  }, [orders])

  const filteredOrders = useMemo(() => {
    let result = orders
    if (driverFilter === 'unassigned') {
      result = result.filter((o) => !o.driver_id)
    } else if (driverFilter !== 'all') {
      result = result.filter((o) => o.driver_id === driverFilter)
    }
    if (customerFilter !== 'all') {
      result = result.filter((o) => o.asiakkuus?.id === customerFilter)
    }
    if (stageQuickFilter === 'in_motion') {
      result = result.filter(
        (o) =>
          o.status === 'kuski_maaritetty' ||
          o.status === 'lastattu' ||
          o.status === 'purettu',
      )
    }
    if (search) {
      result = result.filter((o) => matchesOrderSearch(o, search))
    }
    return result
  }, [orders, driverFilter, customerFilter, stageQuickFilter, search])

  const hasActiveFilters =
    Boolean(search) ||
    driverFilter !== 'all' ||
    customerFilter !== 'all' ||
    stageQuickFilter !== 'all'

  function resetFilters() {
    setSearch('')
    setDriverFilter('all')
    setCustomerFilter('all')
    setStageQuickFilter('all')
  }

  const columns = useMemo(() => {
    const grouped: Record<OrderStatus, Order[]> = {
      tilattu: [],
      kuski_maaritetty: [],
      lastattu: [],
      purettu: [],
      kirjattu: [],
    }
    for (const order of filteredOrders) {
      grouped[order.status].push(order)
    }
    return grouped
  }, [filteredOrders])

  const kpis = useMemo(() => {
    const noDriver = orders.filter((o) => o.status === 'tilattu').length
    const inMotion = orders.filter(
      (o) =>
        o.status === 'kuski_maaritetty' ||
        o.status === 'lastattu' ||
        o.status === 'purettu',
    ).length
    return {
      active: noDriver + inMotion,
      noDriver,
      inMotion,
      pendingApproval: kirjaukset.filter((k) => !k.approved).length,
    }
  }, [orders, kirjaukset])

  const kirjausByOrder = useMemo(() => {
    const map = new Map<string, Kirjaus>()
    for (const k of kirjaukset) {
      map.set(k.order_id, k)
    }
    return map
  }, [kirjaukset])

  const assignment = useOrderAssignment({
    drivers,
    trucks,
    onChanged: fetchBoard,
  })

  async function assignDriver(orderId: string, driverId: string) {
    await assignment.requestDriverAssign(orderId, driverId)
  }

  async function clearDriver(orderId: string) {
    const order = orders.find((o) => o.id === orderId)
    if (!order || !order.driver_id) return
    await assignment.clearDriver(orderId)
  }

  async function assignTruck(orderId: string, newTruckId: string | null) {
    const order = orders.find((o) => o.id === orderId)
    if (!order) return
    await assignment.requestTruckAssign(orderId, order.requested_date, newTruckId)
  }

  async function archiveOrder(orderId: string) {
    const res = await archiveOrderLib(orderId)
    if (!res.ok) {
      showToast({ message: 'Tilauksen arkistointi epäonnistui.' })
      return
    }
    fetchBoard()
    showToast({
      message: 'Tilaus arkistoitu.',
      action: {
        label: 'Kumoa',
        onClick: async () => {
          const undo = await unarchiveOrderLib(orderId)
          if (!undo.ok) {
            showToast({ message: 'Tilauksen palautus epäonnistui.' })
            return
          }
          fetchBoard()
        },
      },
    })
  }

  async function deleteOrder(orderId: string) {
    const res = await softDeleteOrder(orderId, user!.id)
    if (!res.ok) {
      showToast({ message: 'Tilauksen poisto epäonnistui.' })
      return
    }
    fetchBoard()
    showToast({
      message: 'Tilaus poistettu.',
      action: {
        label: 'Kumoa',
        onClick: async () => {
          const undo = await restoreOrder(orderId)
          if (!undo.ok) {
            showToast({ message: 'Tilauksen palautus epäonnistui.' })
            return
          }
          fetchBoard()
        },
      },
    })
  }

  if (loading && !loaded) return <LoadingSpinner />
  if (error) return <ErrorMessage message={error} onRetry={fetchAll} />

  return (
    <div className="flex flex-col">
      <PageHeader
        title="Hallintapaneeli"
        actions={
          <>
            <Button
              variant="icon"
              onClick={fetchAll}
              disabled={loading}
              title="Päivitä"
              aria-label="Päivitä tilaukset"
            >
              <RefreshCw size={16} aria-hidden="true" className={loading ? 'animate-spin' : ''} />
            </Button>
            <Button variant="primary" onClick={() => setShowCreateForm(true)}>
              <Plus size={16} aria-hidden="true" />
              Uusi tilaus
            </Button>
          </>
        }
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Hae reitillä, kuskilla tai asiakkaalla…"
          aria-label="Hae tilauksia"
          className={`${fieldClass} sm:w-72`}
        />
        <select
          value={driverFilter}
          onChange={(e) => setDriverFilter(e.target.value)}
          aria-label="Suodata kuskin mukaan"
          className={`${fieldClass} sm:w-auto`}
        >
          <option value="all">Kaikki kuskit</option>
          <option value="unassigned">Ei kuskia</option>
          {drivers.map((d) => (
            <option key={d.id} value={d.id}>{d.full_name}</option>
          ))}
        </select>
        <select
          value={customerFilter}
          onChange={(e) => setCustomerFilter(e.target.value)}
          aria-label="Suodata asiakkuuden mukaan"
          className={`${fieldClass} sm:w-auto`}
        >
          <option value="all">Kaikki asiakkaat</option>
          {asiakkuudet.map(([id, name]) => (
            <option key={id} value={id}>{name}</option>
          ))}
        </select>
        {hasActiveFilters && (
          <Button variant="ghost" onClick={resetFilters}>
            <X size={14} aria-hidden="true" />
            Tyhjennä suodattimet
          </Button>
        )}
      </div>

      <KpiStrip
        items={[
          {
            label: 'Aktiivisia',
            value: kpis.active,
            active: driverFilter === 'all' && stageQuickFilter === 'all' && !hasActiveFilters,
            onClick: resetFilters,
          },
          {
            label: 'Ei kuskia',
            value: kpis.noDriver,
            emphasis: kpis.noDriver > 0 ? 'attention' : 'default',
            active: driverFilter === 'unassigned',
            onClick: () => {
              setStageQuickFilter('all')
              setDriverFilter((prev) => (prev === 'unassigned' ? 'all' : 'unassigned'))
            },
          },
          {
            label: 'Liikkeessä',
            value: kpis.inMotion,
            active: stageQuickFilter === 'in_motion',
            onClick: () => {
              if (driverFilter === 'unassigned') setDriverFilter('all')
              setStageQuickFilter((prev) => (prev === 'in_motion' ? 'all' : 'in_motion'))
            },
          },
          {
            label: 'Hyväksyttäviä',
            value: kpis.pendingApproval,
            emphasis: kpis.pendingApproval > 0 ? 'attention' : 'default',
            href: '/kirjaukset',
          },
        ]}
      />

      <div className="scrollbar-visible overflow-x-auto pb-4" aria-busy={loading} inert={loading}>
        <RouteLine
          variant="board"
          counts={{
            tilattu: columns.tilattu.length,
            kuski_maaritetty: columns.kuski_maaritetty.length,
            lastattu: columns.lastattu.length,
            purettu: columns.purettu.length,
            kirjattu: columns.kirjattu.length,
          }}
          className={BOARD_GRID}
        />
        <div className={`grid items-start ${BOARD_GRID}`}>
          {ORDER_STATUS_SEQUENCE.map((status) => (
            <section
              key={status}
              aria-label={`${ORDER_STATUS_LABELS[status]}, ${columns[status].length} tilausta`}
              className="min-w-0 space-y-2 rounded-[var(--radius-card)] bg-canvas-border/40 p-1.5"
            >
              {columns[status].length === 0 && (
                <p className="px-2 py-6 text-center text-small text-ink-3">
                  {hasActiveFilters
                    ? 'Ei hakua vastaavia tilauksia'
                    : 'Ei tilauksia tässä vaiheessa'}
                </p>
              )}

              {columns[status].map((order) => (
                <KanbanCard
                  key={order.id}
                  order={order}
                  kirjaus={kirjausByOrder.get(order.id)}
                  drivers={drivers}
                  trucks={trucks}
                  onAssign={assignDriver}
                  onAssignTruck={assignTruck}
                  onClearDriver={clearDriver}
                  onSelect={() => setSelectedOrder(order)}
                  onArchive={status === 'kirjattu' ? archiveOrder : undefined}
                  onDelete={deleteOrder}
                  ringDriverOnMount={assignment.driverJustAssigned === order.id}
                />
              ))}
            </section>
          ))}
        </div>
      </div>

      {selectedOrder && (() => {
        const current = orders.find((o) => o.id === selectedOrder.id)
        if (!current) return null
        return (
          <OrderDetailModal
            order={current}
            kirjaus={kirjausByOrder.get(current.id)}
            drivers={drivers}
            onAssignDriver={(driverId) => void assignDriver(current.id, driverId)}
            onAssignTruck={(truckId) => void assignTruck(current.id, truckId)}
            onClose={() => setSelectedOrder(null)}
          />
        )
      })()}

      <AssignmentDialogs assignment={assignment} />

      {showCreateForm && (
        <AdminOrderForm
          asiakkuudet={allAsiakkuudet}
          customers={customers}
          adminId={user!.id}
          onClose={() => setShowCreateForm(false)}
          onCreated={() => {
            setShowCreateForm(false)
            fetchAll()
          }}
        />
      )}
    </div>
  )
}
