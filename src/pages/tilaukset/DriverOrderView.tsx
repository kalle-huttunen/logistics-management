import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { RefreshCw, Undo2, FileText, Check } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/use-auth'
import { useToast } from '@/lib/use-toast'
import type { Order, OrderStatus } from '@/types/database'
import LoadingSpinner from '@/components/LoadingSpinner'
import ErrorMessage from '@/components/ErrorMessage'
import PageHeader from '@/components/PageHeader'
import StatusPill from '@/components/StatusPill'
import Button from '@/components/Button'
import RouteLine from '@/components/RouteLine'
import { logAction } from '@/lib/audit'
import { formatDate } from '@/lib/format'

type DriverOrder = Order

function mapUrl(address: string) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`
}

const NEXT_STATUS: Partial<Record<OrderStatus, OrderStatus>> = {
  kuski_maaritetty: 'lastattu',
  lastattu: 'purettu',
}

const STATUS_ACTION_LABEL: Partial<Record<OrderStatus, string>> = {
  kuski_maaritetty: 'Merkitse lastatuksi',
  lastattu: 'Merkitse puretuksi',
  purettu: 'Tee kirjaus',
}

// purettu has no kirjaus yet, so undoing back to lastattu is always safe.
const PREVIOUS_STATUS: Partial<Record<OrderStatus, OrderStatus>> = {
  lastattu: 'kuski_maaritetty',
  purettu: 'lastattu',
}

const UNDO_LABEL: Partial<Record<OrderStatus, string>> = {
  lastattu: 'Kumoa lastaus',
  purettu: 'Kumoa purku',
}

const kgFmt = new Intl.NumberFormat('fi-FI', { maximumFractionDigits: 0 })

export default function DriverOrderView() {
  const { user } = useAuth()
  const { showToast } = useToast()
  const [orders, setOrders] = useState<DriverOrder[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchOrders = useCallback(async () => {
    setLoading(true)
    setError(null)

    const { data, error } = await supabase
      .from('orders')
      .select(
        '*, customer:profiles!orders_customer_id_fkey(id, full_name), asiakkuus_route:asiakkuus_routes(name, pickup_address, delivery_address)'
      )
      .eq('driver_id', user!.id)
      .eq('archived', false)
      .is('deleted_at', null)
      .in('status', ['kuski_maaritetty', 'lastattu', 'purettu', 'kirjattu'])
      .order('requested_date', { ascending: false })
      .limit(50)

    if (error) {
      setError('Keikkojen haku epäonnistui')
      console.error(error)
    } else {
      setOrders(data as DriverOrder[])
    }
    setLoading(false)
  }, [user])

  useEffect(() => {
    Promise.resolve().then(fetchOrders)
  }, [fetchOrders])

  async function updateStatus(orderId: string, newStatus: OrderStatus) {
    const previous = orders.find((o) => o.id === orderId)?.status
    const { error } = await supabase
      .from('orders')
      .update({ status: newStatus })
      .eq('id', orderId)

    if (error) {
      console.error('Status update failed:', error)
      showToast({ message: 'Tilan päivitys epäonnistui. Yritä uudelleen.' })
    } else {
      logAction('status_change', 'order', orderId, {
        status: { from: previous, to: newStatus },
      })
      // Reflect the confirmed status right away so the route rail animates
      // as the answer to the tap; the refetch then syncs everything else.
      setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status: newStatus } : o)))
      fetchOrders()
    }
  }

  const activeCount = useMemo(
    () => orders.filter((o) => o.status !== 'kirjattu').length,
    [orders]
  )

  // First non-kirjattu card in rendered order is "the current keikka" —
  // it gets the oxblood active-card frame, the route rail and the actions.
  const activeIndex = useMemo(
    () => orders.findIndex((o) => o.status !== 'kirjattu'),
    [orders]
  )

  return (
    <div>
      <PageHeader
        title="Omat keikat"
        subtitle={
          loading
            ? undefined
            : `${activeCount} aktiivista ${activeCount === 1 ? 'keikka' : 'keikkaa'}`
        }
        actions={
          <Button
            variant="icon"
            onClick={fetchOrders}
            disabled={loading}
            title="Päivitä"
            aria-label="Päivitä keikat"
          >
            <RefreshCw size={16} aria-hidden="true" className={loading ? 'animate-spin' : ''} />
          </Button>
        }
      />

      {/* Spinner only on the first load: a refresh keeps the cards in place
          (the refresh icon spins) so nothing jumps under the driver's hand. */}
      {loading && orders.length === 0 && <LoadingSpinner />}
      {error && <ErrorMessage message={error} onRetry={fetchOrders} />}

      {!loading && !error && orders.length === 0 && (
        <div className="py-10 text-center">
          <p className="text-body font-medium text-ink-2">Ei keikkoja juuri nyt.</p>
          <p className="mt-1 text-small text-ink-3">
            Uudet keikat näkyvät tässä, kun ajojärjestelijä määrittää ne sinulle.
          </p>
        </div>
      )}

      <div className="flex flex-col gap-2.5">
        {orders.map((order, idx) => (
          <DriverOrderCard
            key={order.id}
            order={order}
            isActive={idx === activeIndex}
            onAdvance={(next) => updateStatus(order.id, next)}
            onUndo={(prev) => updateStatus(order.id, prev)}
          />
        ))}
      </div>
    </div>
  )
}

function DriverOrderCard({
  order,
  isActive,
  onAdvance,
  onUndo,
}: {
  order: DriverOrder
  isActive: boolean
  onAdvance: (next: OrderStatus) => void
  onUndo: (prev: OrderStatus) => void
}) {
  const navigate = useNavigate()
  const customer = order.customer
  const nextStatus = NEXT_STATUS[order.status]
  const actionLabel = STATUS_ACTION_LABEL[order.status]
  const previousStatus = PREVIOUS_STATUS[order.status]
  const undoLabel = UNDO_LABEL[order.status]
  const isKirjattu = order.status === 'kirjattu'
  const isPurettu = order.status === 'purettu'

  const cardCls = isActive
    ? 'rounded-[var(--radius-card)] border-2 border-brand-800 bg-white p-4 shadow-raised'
    : 'rounded-[var(--radius-card)] border border-canvas-border bg-white p-4'

  return (
    <div className={cardCls}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="inline-flex items-center rounded-[5px] border border-canvas-border bg-canvas px-2 py-0.5 font-mono text-small font-semibold text-ink">
            {order.code}
          </span>
          {customer && (
            <span className="truncate text-body font-semibold text-ink">
              {customer.full_name}
            </span>
          )}
        </div>
        <StatusPill status={order.status} />
      </div>

      <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-2">
        <div className="min-w-0">
          <div className="mb-0.5 text-label font-medium text-ink-3">Lastaus</div>
          <a
            href={mapUrl(order.asiakkuus_route?.pickup_address ?? '')}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Avaa nouto-osoite ${order.asiakkuus_route?.pickup_address ?? ''} kartassa`}
            className="-my-3 block rounded py-3 text-body font-medium text-ink underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-800"
          >
            {order.asiakkuus_route?.pickup_address ?? '—'}
          </a>
          <div className="mt-0.5 text-small tabular-nums text-ink-3">
            {formatDate(order.requested_date)}
            {order.pickup_time && ` · klo ${order.pickup_time.slice(0, 5)}`}
          </div>
        </div>
        <span className="pt-4 text-ink-3" aria-hidden="true">→</span>
        <div className="min-w-0">
          <div className="mb-0.5 text-label font-medium text-ink-3">Purku</div>
          <a
            href={mapUrl(order.asiakkuus_route?.delivery_address ?? '')}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Avaa toimitusosoite ${order.asiakkuus_route?.delivery_address ?? ''} kartassa`}
            className="-my-3 block rounded py-3 text-body font-medium text-ink underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-800"
          >
            {order.asiakkuus_route?.delivery_address ?? '—'}
          </a>
          <div className="mt-0.5 text-small text-ink-3">
            {order.cargo_description}
            {order.weight_kg != null && ` · ${kgFmt.format(order.weight_kg)} kg`}
          </div>
        </div>
      </div>

      {order.notes && (
        <p className="mt-2 text-small text-ink-3 italic">{order.notes}</p>
      )}

      {isKirjattu ? (
        <div className="mt-3 flex items-center justify-between border-t border-canvas-border pt-1 text-body">
          <span className="text-ink-3">Valmis</span>
          <Link
            to="/kirjaukset"
            className="inline-flex min-h-11 items-center rounded font-medium text-brand-800 hover:text-brand-900 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-800"
          >
            Näytä kirjaus →
          </Link>
        </div>
      ) : isActive && isPurettu ? (
        <div className="mt-3 border-t border-canvas-border pt-3">
          <RouteLine variant="rail" current={order.status} className="mb-3" />
          <Button
            variant="primary"
            onClick={() => navigate('/kirjaukset')}
            className="w-full"
          >
            <Check size={15} strokeWidth={2.5} aria-hidden="true" />
            Tee kirjaus
          </Button>
          {previousStatus && undoLabel && (
            <Button
              variant="ghost"
              onClick={() => onUndo(previousStatus)}
              className="mt-2 w-full"
            >
              <Undo2 size={14} aria-hidden="true" />
              {undoLabel}
            </Button>
          )}
        </div>
      ) : isActive && nextStatus && actionLabel ? (
        <div className="mt-3 border-t border-canvas-border pt-3">
          <RouteLine variant="rail" current={order.status} className="mb-3" />
          <div className="flex gap-2">
            <Button
              variant="primary"
              onClick={() => onAdvance(nextStatus)}
              className="flex-1"
            >
              <Check size={15} strokeWidth={2.5} aria-hidden="true" />
              {actionLabel}
            </Button>
            <Button
              variant="ghost"
              onClick={() => navigate('/kirjaukset')}
              className="shrink-0"
            >
              <FileText size={14} aria-hidden="true" />
              Tee kirjaus
            </Button>
          </div>
          {previousStatus && undoLabel && (
            <Button
              variant="ghost"
              onClick={() => onUndo(previousStatus)}
              className="mt-2 w-full"
            >
              <Undo2 size={14} aria-hidden="true" />
              {undoLabel}
            </Button>
          )}
        </div>
      ) : null}
    </div>
  )
}
