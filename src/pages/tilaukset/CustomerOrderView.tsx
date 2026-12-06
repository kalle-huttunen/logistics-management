import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Plus, RefreshCw, Pencil, Trash2, RotateCcw, ArrowRight } from 'lucide-react'
import { formatDate, formatEuro } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/use-auth'
import type { Order, KirjausTyyppi } from '@/types/database'
import StatusPill from '@/components/StatusPill'
import LoadingSpinner from '@/components/LoadingSpinner'
import ErrorMessage from '@/components/ErrorMessage'
import PageHeader from '@/components/PageHeader'
import Button from '@/components/Button'
import TabBar from '@/components/TabBar'
import Modal from '@/components/Modal'
import { fieldClass } from '@/components/FormField'
import EmptyState from '@/components/EmptyState'
import { logAction } from '@/lib/audit'
import { useToast } from '@/lib/use-toast'
import { softDeleteOrder, restoreOrder } from '@/lib/orders'

// Customer view joins the latest kirjaus so we can surface "Hinta" in the
// table; orders without a kirjaus simply render an em-dash there.
type CustomerOrder = Order & {
  kirjaukset?: { id: string; total_price: number | null }[]
}

type TabValue = 'active' | 'deleted'

const TAB_ITEMS: { value: TabValue; label: string }[] = [
  { value: 'active', label: 'Aktiiviset' },
  { value: 'deleted', label: 'Poistetut' },
]

export default function CustomerOrderView() {
  const { user, profile } = useAuth()
  const { showToast } = useToast()
  const [orders, setOrders] = useState<CustomerOrder[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<CustomerOrder | null>(null)
  const [tab, setTab] = useState<TabValue>('active')
  const showDeleted = tab === 'deleted'

  const fetchOrders = useCallback(async () => {
    setLoading(true)
    setError(null)
    // Scope by asiakkuus so coworkers share the pipeline. Falls back to the
    // user's own orders if (for some reason) they have no asiakkuus — the
    // migration 010 CHECK makes this impossible for role=customer, but guard
    // anyway so admin-impersonation-style visits still render something.
    let query = supabase
      .from('orders')
      .select(
        '*, customer:profiles!orders_customer_id_fkey(id, full_name), driver:profiles!orders_driver_id_fkey(id, full_name), asiakkuus:asiakkuudet(id, name), asiakkuus_route:asiakkuus_routes(name, pickup_address, delivery_address), kirjaukset(id, total_price)'
      )
      .eq('archived', false)
      .order('created_at', { ascending: false })

    if (profile?.asiakkuus_id) {
      query = query.eq('asiakkuus_id', profile.asiakkuus_id)
    } else {
      query = query.eq('customer_id', user!.id)
    }

    if (showDeleted) {
      query = query.not('deleted_at', 'is', null)
    } else {
      query = query.is('deleted_at', null)
    }

    const { data, error } = await query

    if (error) {
      setError('Tilausten haku epäonnistui')
      console.error(error)
    } else {
      setOrders(data as CustomerOrder[])
    }
    setLoading(false)
  }, [user, profile, showDeleted])

  useEffect(() => {
    Promise.resolve().then(fetchOrders)
  }, [fetchOrders])

  // Subtitle shows the asiakkuus name. We piggyback on the orders join so we
  // don't issue an extra round-trip — when there are zero orders we fall back
  // to a generic "Yritys" label.
  const asiakkuusName = useMemo(() => {
    return orders.find((o) => o.asiakkuus?.name)?.asiakkuus?.name ?? 'Yritys'
  }, [orders])

  const subtitle = loading
    ? undefined
    : showDeleted
      ? `${asiakkuusName} · ${orders.length} poistettua`
      : `${asiakkuusName} · ${orders.length} aktiivista`

  async function handleDelete(order: CustomerOrder) {
    const res = await softDeleteOrder(order.id, user!.id)
    if (!res.ok) {
      showToast({ message: 'Tilauksen poisto epäonnistui.' })
      return
    }
    fetchOrders()
    showToast({
      message: 'Tilaus poistettu.',
      action: {
        label: 'Kumoa',
        onClick: async () => {
          const undo = await restoreOrder(order.id)
          if (!undo.ok) {
            showToast({ message: 'Tilauksen palautus epäonnistui.' })
            return
          }
          fetchOrders()
        },
      },
    })
  }

  async function handleRestore(order: CustomerOrder) {
    const res = await restoreOrder(order.id)
    if (!res.ok) {
      showToast({ message: 'Tilauksen palautus epäonnistui.' })
      return
    }
    fetchOrders()
    showToast({ message: 'Tilaus palautettu.' })
  }

  return (
    <div>
      <PageHeader
        title={showDeleted ? 'Poistetut tilaukset' : 'Tilaukset'}
        subtitle={subtitle}
        actions={
          <>
            <Button
              variant="icon"
              onClick={fetchOrders}
              disabled={loading}
              title="Päivitä"
              aria-label="Päivitä tilaukset"
            >
              <RefreshCw size={16} aria-hidden="true" className={loading ? 'animate-spin' : ''} />
            </Button>
            {!showDeleted && (
              <Button onClick={() => setCreating(true)}>
                <Plus size={16} aria-hidden="true" />
                Uusi tilaus
              </Button>
            )}
          </>
        }
      />

      <TabBar items={TAB_ITEMS} value={tab} onChange={setTab} ariaLabel="Tilausten tila" />

      <div className="mt-4">
        {loading && <LoadingSpinner />}
        {error && <ErrorMessage message={error} onRetry={fetchOrders} />}

        {!loading && !error && orders.length === 0 && (
          <EmptyState
            title={showDeleted ? 'Ei poistettuja tilauksia.' : 'Ei tilauksia vielä.'}
            hint={showDeleted ? undefined : 'Valitse reitti ja päivä, niin ajojärjestelijä hoitaa loput.'}
            action={
              showDeleted ? undefined : (
                <Button onClick={() => setCreating(true)}>
                  <Plus size={16} aria-hidden="true" />
                  Luo ensimmäinen tilaus
                </Button>
              )
            }
          />
        )}

        {!loading && !error && orders.length > 0 && (
          <>
            {/* Mobile card list */}
            <div className="space-y-2.5 sm:hidden">
              {orders.map((order) => {
                const canEdit = !showDeleted && order.status === 'tilattu'
                const canDelete = !showDeleted && order.status === 'tilattu'
                const canRestore = showDeleted && order.status === 'tilattu'
                const total = order.kirjaukset?.reduce(
                  (sum, k) => sum + (k.total_price ?? 0),
                  0,
                )
                return (
                  <div
                    key={order.id}
                    className="rounded-[var(--radius-card)] border border-canvas-border bg-white p-3.5 shadow-card"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center rounded-[5px] border border-canvas-border bg-canvas px-2 py-0.5 font-mono text-small font-semibold text-ink">
                            {order.code}
                          </span>
                          <span className="text-small tabular-nums text-ink-3">
                            {formatDate(order.requested_date)}
                          </span>
                        </div>
                        <div className="mt-1.5 text-body font-semibold text-ink">
                          {order.asiakkuus_route?.name ?? '-'}
                        </div>
                      </div>
                      <StatusPill status={order.status} />
                    </div>

                    <div className="mt-1.5 flex items-center gap-1.5 text-small text-ink-2">
                      <span className="truncate">
                        {order.asiakkuus_route?.pickup_address ?? '-'}
                      </span>
                      <ArrowRight size={13} aria-hidden="true" className="shrink-0 text-ink-3" />
                      <span className="truncate">
                        {order.asiakkuus_route?.delivery_address ?? '-'}
                      </span>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-canvas-border pt-2 text-small">
                      <span className="truncate text-ink-2">
                        {order.driver ? (
                          order.driver.full_name
                        ) : (
                          <span className="italic text-ink-3">Kuskia ei määritetty</span>
                        )}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {total != null && total > 0 && (
                          <span className="font-semibold tabular-nums text-ink">
                            {formatEuro(total)}
                          </span>
                        )}
                        {canEdit && (
                          <Button
                            variant="icon"
                            onClick={() => setEditing(order)}
                            title="Muokkaa tilausta"
                            aria-label={`Muokkaa tilausta ${order.code}`}
                          >
                            <Pencil size={16} aria-hidden="true" />
                          </Button>
                        )}
                        {canDelete && (
                          <Button
                            variant="icon"
                            onClick={() => handleDelete(order)}
                            title="Poista tilaus"
                            aria-label={`Poista tilaus ${order.code}`}
                            className="text-danger hover:bg-danger-bg"
                          >
                            <Trash2 size={16} aria-hidden="true" />
                          </Button>
                        )}
                        {canRestore && (
                          <Button
                            variant="icon"
                            onClick={() => handleRestore(order)}
                            title="Palauta tilaus"
                            aria-label={`Palauta tilaus ${order.code}`}
                          >
                            <RotateCcw size={16} aria-hidden="true" />
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Tablet & desktop table */}
            <div className="hidden overflow-x-auto rounded-[var(--radius-card)] border border-canvas-border bg-white sm:block">
              <table className="w-full text-body">
                <thead>
                  <tr className="border-b border-canvas-border bg-canvas/50">
                    <th className="px-3 py-2 text-left font-display text-small font-semibold text-ink-3">Tilaus</th>
                    <th className="px-3 py-2 text-left font-display text-small font-semibold text-ink-3">Reitti</th>
                    <th className="px-3 py-2 text-left font-display text-small font-semibold text-ink-3">Kuljettaja</th>
                    <th className="px-3 py-2 text-left font-display text-small font-semibold text-ink-3">Päivä</th>
                    <th className="px-3 py-2 text-left font-display text-small font-semibold text-ink-3">Tila</th>
                    <th className="px-3 py-2 text-right font-display text-small font-semibold text-ink-3">Hinta</th>
                    <th className="px-3 py-2 text-right font-display text-small font-semibold text-ink-3">
                      <span className="sr-only">Toiminnot</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((order) => {
                    const canEdit = !showDeleted && order.status === 'tilattu'
                    const canDelete = !showDeleted && order.status === 'tilattu'
                    const canRestore = showDeleted && order.status === 'tilattu'
                    const total = order.kirjaukset?.reduce(
                      (sum, k) => sum + (k.total_price ?? 0),
                      0,
                    )
                    return (
                      <tr key={order.id} className="border-b border-canvas-border last:border-b-0 hover:bg-canvas">
                        <td className="px-3 py-2 align-middle">
                          <span className="font-mono text-small font-semibold text-ink">
                            {order.code}
                          </span>
                        </td>
                        <td className="px-3 py-2 align-middle text-ink-2">
                          <div className="font-medium text-ink">
                            {order.asiakkuus_route?.name ?? '-'}
                          </div>
                          <div className="flex items-center gap-1.5 text-label text-ink-3">
                            <span className="truncate">
                              {order.asiakkuus_route?.pickup_address ?? '-'}
                            </span>
                            <ArrowRight size={12} aria-hidden="true" className="shrink-0" />
                            <span className="truncate">
                              {order.asiakkuus_route?.delivery_address ?? '-'}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2 align-middle text-ink-2">
                          {order.driver ? (
                            order.driver.full_name
                          ) : (
                            <em className="text-ink-3">Ei määritetty</em>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 align-middle text-small tabular-nums text-ink-2">
                          {formatDate(order.requested_date)}
                        </td>
                        <td className="px-3 py-2 align-middle">
                          <StatusPill status={order.status} />
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right align-middle font-medium tabular-nums text-ink">
                          {total != null && total > 0 ? formatEuro(total) : '-'}
                        </td>
                        <td className="px-3 py-2 text-right align-middle">
                          <div className="inline-flex items-center gap-1">
                            {canEdit && (
                              <Button
                                variant="icon"
                                onClick={() => setEditing(order)}
                                title="Muokkaa tilausta"
                                aria-label={`Muokkaa tilausta ${order.code}`}
                              >
                                <Pencil size={16} aria-hidden="true" />
                              </Button>
                            )}
                            {canDelete && (
                              <Button
                                variant="icon"
                                onClick={() => handleDelete(order)}
                                title="Poista tilaus"
                                aria-label={`Poista tilaus ${order.code}`}
                                className="text-danger hover:bg-danger-bg"
                              >
                                <Trash2 size={16} aria-hidden="true" />
                              </Button>
                            )}
                            {canRestore && (
                              <Button
                                variant="icon"
                                onClick={() => handleRestore(order)}
                                title="Palauta tilaus"
                                aria-label={`Palauta tilaus ${order.code}`}
                              >
                                <RotateCcw size={16} aria-hidden="true" />
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <Modal
        open={creating}
        onClose={() => setCreating(false)}
        size="default"
        title="Uusi tilaus"
      >
        <OrderForm
          mode="create"
          onCancel={() => setCreating(false)}
          onSaved={() => {
            setCreating(false)
            fetchOrders()
          }}
        />
      </Modal>

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        size="default"
        title="Muokkaa tilausta"
      >
        {editing && (
          <OrderForm
            mode="edit"
            existing={editing}
            onCancel={() => setEditing(null)}
            onSaved={() => {
              setEditing(null)
              fetchOrders()
            }}
          />
        )}
      </Modal>
    </div>
  )
}

interface OrderFormProps {
  mode: 'create' | 'edit'
  existing?: Order
  onCancel: () => void
  onSaved: () => void
}

interface PricedRouteOption {
  id: string
  name: string
  pickup_address: string
  delivery_address: string
  prices: { tyyppi: KirjausTyyppi }[]
}

function OrderForm({ mode, existing, onCancel, onSaved }: OrderFormProps) {
  const { user, profile } = useAuth()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [routes, setRoutes] = useState<PricedRouteOption[]>([])
  const today = new Date().toISOString().split('T')[0]

  useEffect(() => {
    if (!profile?.asiakkuus_id) return
    supabase
      .from('asiakkuus_routes')
      .select<string, PricedRouteOption>(
        'id, name, pickup_address, delivery_address, prices:asiakkuus_route_prices!inner(tyyppi)',
      )
      .eq('asiakkuus_id', profile.asiakkuus_id)
      .eq('active', true)
      .eq('asiakkuus_route_prices.active', true)
      .order('name')
      .then(({ data }) => {
        setRoutes(data ?? [])
      })
  }, [profile?.asiakkuus_id])

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSubmitting(true)
    setError(null)

    const form = new FormData(e.currentTarget)
    const payload = {
      asiakkuus_route_id: form.get('asiakkuus_route_id') as string,
      cargo_description: form.get('cargo_description') as string,
      requested_date: form.get('requested_date') as string,
      notes: (form.get('notes') as string) || null,
    }

    if (mode === 'edit' && existing) {
      const { error } = await supabase
        .from('orders')
        .update(payload)
        .eq('id', existing.id)

      if (error) {
        setError('Tilauksen muokkaus epäonnistui')
        console.error(error)
        setSubmitting(false)
        return
      }
      logAction('update', 'order', existing.id, payload)
      onSaved()
      return
    }

    const { error } = await supabase.from('orders').insert({
      ...payload,
      customer_id: user!.id,
      asiakkuus_id: profile?.asiakkuus_id ?? null,
      status: 'tilattu',
    })

    if (error) {
      setError('Tilauksen luonti epäonnistui')
      console.error(error)
      setSubmitting(false)
      return
    }
    const routeName = routes.find((r) => r.id === payload.asiakkuus_route_id)?.name
    logAction('create', 'order', undefined, {
      asiakkuus_route_id: payload.asiakkuus_route_id,
      asiakkuus_route: routeName,
    })
    onSaved()
  }

  return (
    <>
      {error && <ErrorMessage message={error} />}
      <form onSubmit={handleSubmit} className="space-y-3">
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-ink-2">Reitti *</span>
          {routes.length === 0 ? (
            <p className="text-sm text-ink-3">
              Asiakkuudellasi ei ole vielä hinnoiteltuja reittejä. Ota yhteyttä Example Logisticsiin.
            </p>
          ) : (
            <select
              name="asiakkuus_route_id"
              required
              defaultValue={existing?.asiakkuus_route_id ?? ''}
              className={fieldClass}
            >
              <option value="" disabled>Valitse reitti…</option>
              {routes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} — {r.pickup_address} → {r.delivery_address}
                </option>
              ))}
            </select>
          )}
        </label>

        <label className="block">
          <span className="mb-1 block text-sm font-medium text-ink-2">Rahdin kuvaus *</span>
          <input
            name="cargo_description"
            required
            defaultValue={existing?.cargo_description ?? ''}
            className={fieldClass}
            placeholder="Esim. Soraa 20t"
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-sm font-medium text-ink-2">Toivottu päivämäärä *</span>
          <input
            name="requested_date"
            type="date"
            required
            min={mode === 'create' ? today : undefined}
            defaultValue={existing?.requested_date ?? today}
            className={fieldClass}
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-sm font-medium text-ink-2">Lisätiedot</span>
          <textarea
            name="notes"
            rows={2}
            defaultValue={existing?.notes ?? ''}
            className={fieldClass}
            placeholder="Vapaaehtoinen"
          />
        </label>

        <div className="flex gap-2 pt-2">
          <Button type="submit" disabled={submitting} className="flex-1">
            {submitting ? 'Tallennetaan…' : mode === 'edit' ? 'Tallenna' : 'Lähetä tilaus'}
          </Button>
          <Button type="button" variant="ghost" onClick={onCancel} className="flex-1">
            Peruuta
          </Button>
        </div>
      </form>
    </>
  )
}
