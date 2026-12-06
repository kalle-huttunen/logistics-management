import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import {
  addDays,
  addMonths,
  addWeeks,
  eachDayOfInterval,
  endOfDay,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  parseISO,
  startOfDay,
  startOfMonth,
  startOfWeek,
  subDays,
  subMonths,
  subWeeks,
} from 'date-fns'
import { fi } from 'date-fns/locale'
import { supabase } from '@/lib/supabase'
import type { Order, Profile, Truck } from '@/types/database'
import LoadingSpinner from '@/components/LoadingSpinner'
import ErrorMessage from '@/components/ErrorMessage'
import { fieldClass } from '@/components/FormField'
import PageHeader from '@/components/PageHeader'
import Button from '@/components/Button'
import SegmentedControl from '@/components/SegmentedControl'
import OrderDetailModal from '@/components/OrderDetailModal'
import { AssignmentDialogs } from '@/components/AssignmentDialogs'
import { useOrderAssignment } from '@/lib/use-order-assignment'
import { DayView, MonthView, WeekView } from './CalendarViews'
import { KalustoGanttView } from './KalustoGanttView'

type ViewMode = 'day' | 'week' | 'month' | 'kalusto'

const VIEW_MODE_STORAGE_KEY = 'kalenteri-view-mode'
const VIEW_MODES: ViewMode[] = ['day', 'week', 'month', 'kalusto']

function loadViewMode(): ViewMode {
  if (typeof window === 'undefined') return 'week'
  const stored = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY)
  return (VIEW_MODES as string[]).includes(stored ?? '')
    ? (stored as ViewMode)
    : 'week'
}

export default function KalenteriPage() {
  const [viewMode, setViewMode] = useState<ViewMode>(loadViewMode)
  const [selectedDate, setSelectedDate] = useState(() => new Date())

  useEffect(() => {
    window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, viewMode)
  }, [viewMode])

  const [orders, setOrders] = useState<Order[]>([])
  const [drivers, setDrivers] = useState<Profile[]>([])
  const [trucks, setTrucks] = useState<Truck[]>([])
  const [loading, setLoading] = useState(true)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [driverFilter, setDriverFilter] = useState<string>('all')
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null)

  const range = useMemo(() => {
    if (viewMode === 'day' || viewMode === 'kalusto') {
      return { start: startOfDay(selectedDate), end: endOfDay(selectedDate) }
    }
    if (viewMode === 'week') {
      return {
        start: startOfWeek(selectedDate, { weekStartsOn: 1 }),
        end: endOfWeek(selectedDate, { weekStartsOn: 1 }),
      }
    }
    const monthStart = startOfMonth(selectedDate)
    const monthEnd = endOfMonth(selectedDate)
    return {
      start: startOfWeek(monthStart, { weekStartsOn: 1 }),
      end: endOfWeek(monthEnd, { weekStartsOn: 1 }),
    }
  }, [viewMode, selectedDate])

  const visibleDays = useMemo(
    () => eachDayOfInterval({ start: range.start, end: range.end }),
    [range],
  )

  const fetchRefs = useCallback(async () => {
    const [driverRes, truckRes] = await Promise.all([
      supabase
        .from('profiles')
        .select<string, Profile>('*')
        .in('role', ['driver', 'subcontractor'])
        .eq('active', true)
        .order('full_name'),
      supabase
        .from('trucks')
        .select<string, Truck>('*')
        .eq('status', 'kaytossa')
        .order('rekisterinumero'),
    ])
    if (driverRes.data) setDrivers(driverRes.data)
    if (truckRes.data) setTrucks(truckRes.data)
  }, [])

  const fetchData = useCallback(async () => {
    setLoading(true)
    setError(null)

    const orderRes = await supabase
      .from('orders')
      .select<string, Order>(
        '*, customer:profiles!orders_customer_id_fkey(id, full_name), driver:profiles!orders_driver_id_fkey(id, full_name), truck:trucks(id, rekisterinumero, merkki), asiakkuus_route:asiakkuus_routes(name, pickup_address, delivery_address)',
      )
      .eq('archived', false)
      .is('deleted_at', null)
      .gte('requested_date', format(range.start, 'yyyy-MM-dd'))
      .lte('requested_date', format(range.end, 'yyyy-MM-dd'))
      .order('requested_date')

    if (orderRes.error) {
      setError('Kalenterin tietojen haku epäonnistui')
      console.error(orderRes.error)
    } else {
      setOrders(orderRes.data ?? [])
      setLoaded(true)
    }

    setLoading(false)
  }, [range])

  useEffect(() => {
    Promise.resolve().then(fetchRefs)
  }, [fetchRefs])

  useEffect(() => {
    Promise.resolve().then(fetchData)
  }, [fetchData])

  const assignment = useOrderAssignment({
    drivers,
    trucks,
    onChanged: fetchData,
    toastOnSuccess: true,
  })

  const filteredOrders = useMemo(
    () =>
      driverFilter === 'all'
        ? orders
        : orders.filter((o) => o.driver_id === driverFilter),
    [orders, driverFilter],
  )

  function ordersForDay(day: Date) {
    return filteredOrders.filter((o) => isSameDay(parseISO(o.requested_date), day))
  }

  function navigate(direction: -1 | 1) {
    if (viewMode === 'day' || viewMode === 'kalusto') {
      setSelectedDate((d) => (direction === 1 ? addDays(d, 1) : subDays(d, 1)))
    } else if (viewMode === 'week') {
      setSelectedDate((d) => (direction === 1 ? addWeeks(d, 1) : subWeeks(d, 1)))
    } else {
      setSelectedDate((d) => (direction === 1 ? addMonths(d, 1) : subMonths(d, 1)))
    }
  }

  const headerLabel =
    viewMode === 'day' || viewMode === 'kalusto'
      ? format(selectedDate, 'EEEE d.M.yyyy', { locale: fi })
      : viewMode === 'week'
        ? `${format(range.start, 'd.M.', { locale: fi })}–${format(range.end, 'd.M.yyyy', { locale: fi })}`
        : format(selectedDate, 'LLLL yyyy', { locale: fi })

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Kalenteri"
        subtitle={headerLabel}
        actions={
          <>
            <SegmentedControl<ViewMode>
              ariaLabel="Näkymä"
              value={viewMode}
              onChange={setViewMode}
              items={[
                { value: 'day', label: 'Päivä' },
                { value: 'week', label: 'Viikko' },
                { value: 'month', label: 'Kuukausi' },
                { value: 'kalusto', label: 'Kalusto' },
              ]}
            />
            <select
              value={driverFilter}
              onChange={(e) => setDriverFilter(e.target.value)}
              aria-label="Suodata kuskin mukaan"
              className={`${fieldClass} w-auto`}
            >
              <option value="all">Kaikki kuskit</option>
              {drivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.full_name}
                </option>
              ))}
            </select>
          </>
        }
      />

      <div className="mb-3 flex items-center justify-between gap-2 rounded-lg border border-canvas-border bg-white px-2 py-1.5 lg:px-1.5 lg:py-1">
        <Button variant="icon" onClick={() => navigate(-1)} aria-label="Edellinen">
          <ChevronLeft size={18} aria-hidden="true" />
        </Button>
        <div className="flex items-center gap-2">
          <span className="text-body font-medium capitalize tabular-nums text-ink lg:pointer-fine:text-small">
            {headerLabel}
          </span>
          <Button variant="ghost" onClick={() => setSelectedDate(new Date())}>
            Tänään
          </Button>
        </div>
        <Button variant="icon" onClick={() => navigate(1)} aria-label="Seuraava">
          <ChevronRight size={18} aria-hidden="true" />
        </Button>
      </div>

      {loading && !loaded && <LoadingSpinner />}
      {error && (
        <ErrorMessage
          message={error}
          onRetry={() => {
            void fetchRefs()
            void fetchData()
          }}
        />
      )}

      {loaded && !error && (
        <div aria-busy={loading} className={loading ? 'opacity-70 transition-opacity duration-150' : ''}>
          {viewMode === 'day' && (
            <DayView
              orders={ordersForDay(selectedDate)}
              onSelectOrder={(o) => setSelectedOrderId(o.id)}
            />
          )}

          {viewMode === 'week' && (
            <WeekView
              days={visibleDays}
              ordersForDay={ordersForDay}
              onSelectOrder={(o) => setSelectedOrderId(o.id)}
            />
          )}

          {viewMode === 'month' && (
            <MonthView
              monthDate={selectedDate}
              days={visibleDays}
              ordersForDay={ordersForDay}
              onSelectOrder={(o) => setSelectedOrderId(o.id)}
              onSelectDay={(d) => {
                setSelectedDate(d)
                setViewMode('day')
              }}
            />
          )}

          {viewMode === 'kalusto' && (
            <KalustoGanttView
              orders={ordersForDay(selectedDate)}
              trucks={trucks}
              onSelectOrder={(o) => setSelectedOrderId(o.id)}
            />
          )}
        </div>
      )}

      {selectedOrderId && (() => {
        const current = orders.find((o) => o.id === selectedOrderId)
        if (!current) return null
        return (
          <OrderDetailModal
            order={current}
            drivers={drivers}
            onClose={() => setSelectedOrderId(null)}
            onAssignDriver={(driverId) => void assignment.requestDriverAssign(current.id, driverId)}
            onAssignTruck={(truckId) =>
              void assignment.requestTruckAssign(current.id, current.requested_date, truckId)
            }
          />
        )
      })()}

      <AssignmentDialogs assignment={assignment} />
    </div>
  )
}
