import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Check, Plus, Users, Package } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import type {
  Asiakkuus,
  Profile,
  OrderStatus,
  AsiakkuusRoute,
  AsiakkuusRoutePrice,
  AsiakkuusRouteRef,
  KirjausTyyppi,
} from '@/types/database'
import { KIRJAUS_TYYPPI_LABELS } from '@/types/database'
import { logAction } from '@/lib/audit'
import { formatDate, formatEuro, formatRoute, routeTitle } from '@/lib/format'
import { useToast } from '@/lib/use-toast'
import LoadingSpinner from '@/components/LoadingSpinner'
import Button from '@/components/Button'
import StatusPill from '@/components/StatusPill'
import Avatar from '@/components/Avatar'
import PageHeader from '@/components/PageHeader'
import EmptyState from '@/components/EmptyState'
import RouteForm from './RouteForm'

type RouteWithPrices = AsiakkuusRoute & { prices: AsiakkuusRoutePrice[] }

interface AsiakkuusOrderRow {
  id: string
  requested_date: string
  status: OrderStatus
  archived: boolean
  asiakkuus_route?: AsiakkuusRouteRef
}

const TYYPIT: KirjausTyyppi[] = ['tonni', 'kuutio', 'keikka']

export default function AsiakkuusDetailPage() {
  const { id } = useParams<{ id: string }>()
  const [asiakkuus, setAsiakkuus] = useState<Asiakkuus | null>(null)
  const [routes, setRoutes] = useState<RouteWithPrices[]>([])
  const [users, setUsers] = useState<Profile[]>([])
  const [orders, setOrders] = useState<AsiakkuusOrderRow[]>([])
  const [loading, setLoading] = useState(true)
  const [showRouteForm, setShowRouteForm] = useState<{
    route: AsiakkuusRoute | null
  } | null>(null)

  const fetchAll = useCallback(async () => {
    if (!id) return
    setLoading(true)
    const [aRes, rRes, uRes, oRes] = await Promise.all([
      supabase.from('asiakkuudet').select('*').eq('id', id).single(),
      supabase
        .from('asiakkuus_routes')
        .select('*, prices:asiakkuus_route_prices(*)')
        .eq('asiakkuus_id', id)
        .order('name'),
      supabase
        .from('profiles')
        .select('id, email, full_name, role, phone, active')
        .eq('asiakkuus_id', id)
        .order('full_name'),
      supabase
        .from('orders')
        .select<string, AsiakkuusOrderRow>(
          'id, requested_date, status, archived, asiakkuus_route:asiakkuus_routes(name, pickup_address, delivery_address)',
        )
        .eq('asiakkuus_id', id)
        .is('deleted_at', null)
        .order('requested_date', { ascending: false })
        .limit(20),
    ])
    if (aRes.data) setAsiakkuus(aRes.data as Asiakkuus)
    if (rRes.data) setRoutes(rRes.data as RouteWithPrices[])
    if (uRes.data) setUsers(uRes.data as Profile[])
    if (oRes.data) setOrders(oRes.data)
    setLoading(false)
  }, [id])

  useEffect(() => {
    Promise.resolve().then(fetchAll)
  }, [fetchAll])

  const activeOrders = useMemo(
    () => orders.filter((o) => !o.archived),
    [orders],
  )
  const archivedCount = orders.length - activeOrders.length

  if (loading) return <LoadingSpinner />

  if (!asiakkuus) {
    return (
      <div>
        <Link
          to="/asiakkuudet"
          className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-ink-2 hover:text-ink"
        >
          <ArrowLeft size={16} aria-hidden="true" />
          Takaisin
        </Link>
        <p className="mt-4 text-sm text-ink-3">Asiakkuutta ei löytynyt.</p>
      </div>
    )
  }

  return (
    <div>
      <Link
        to="/asiakkuudet"
        className="mb-1 inline-flex min-h-11 items-center gap-1 text-small font-medium text-ink-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-800 lg:pointer-fine:min-h-7"
      >
        <ArrowLeft size={14} aria-hidden="true" />
        Asiakkuudet
      </Link>

      {/* Title with the contact details as one subtitle line */}
      <PageHeader
        title={asiakkuus.name}
        subtitle={
          <span className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
            {asiakkuus.y_tunnus && <span>Y-tunnus {asiakkuus.y_tunnus}</span>}
            {asiakkuus.address && <span className="text-ink-2">{asiakkuus.address}</span>}
            {asiakkuus.contact_email && (
              <span className="text-ink-2">{asiakkuus.contact_email}</span>
            )}
            {asiakkuus.contact_phone && (
              <span className="tabular-nums text-ink-2">{asiakkuus.contact_phone}</span>
            )}
            {asiakkuus.fennoa_customer_no && (
              <span className="inline-flex items-center gap-1 text-success">
                <Check size={12} aria-hidden="true" />
                Fennoa #{asiakkuus.fennoa_customer_no}
              </span>
            )}
          </span>
        }
      />

      {/* Routes + prices spreadsheet */}
      <section className="mb-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold text-ink">Reitit &amp; hinnat</h2>
          <Button variant="primary" onClick={() => setShowRouteForm({ route: null })}>
            <Plus size={14} aria-hidden="true" />
            Uusi reitti
          </Button>
        </div>

        {routes.length === 0 ? (
          <EmptyState
            title="Ei reittejä vielä."
            hint="Tilauksen voi tehdä vain reitille, jolla on hinta."
            action={
              <Button onClick={() => setShowRouteForm({ route: null })}>
                <Plus size={16} aria-hidden="true" />
                Lisää ensimmäinen reitti
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-canvas-border bg-white">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-canvas-border text-left text-small font-display font-semibold text-ink-3">
                  <th className="px-4 py-2">Reitti</th>
                  <th className="px-4 py-2">Nouto</th>
                  <th className="px-4 py-2">Toimitus</th>
                  {TYYPIT.map((t) => (
                    <th key={t} className="whitespace-nowrap px-4 py-2 text-right">
                      {KIRJAUS_TYYPPI_LABELS[t]} €
                    </th>
                  ))}
                  <th className="px-4 py-2">Tila</th>
                  <th className="px-4 py-2 text-right">
                    <span className="sr-only">Toiminnot</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-canvas-border">
                {routes.map((r) => (
                  <RouteRow
                    key={r.id}
                    route={r}
                    onEdit={() => setShowRouteForm({ route: r })}
                    onChanged={fetchAll}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Users */}
      <section className="mb-8">
        <div className="mb-2 flex items-center gap-1.5 text-base font-semibold text-ink">
          <Users size={16} aria-hidden="true" />
          Käyttäjät ({users.length})
        </div>
        {users.length === 0 ? (
          <p className="text-sm text-ink-3">Ei liitettyjä käyttäjiä.</p>
        ) : (
          <div className="space-y-1.5">
            {users.map((u) => (
              <div
                key={u.id}
                className={`flex items-center gap-3 rounded-lg border border-canvas-border bg-canvas px-3 py-2 text-sm ${
                  u.active ? '' : 'opacity-50'
                }`}
              >
                <Avatar name={u.full_name} size={32} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-ink">
                    {u.full_name}
                    {!u.active && (
                      <span className="ml-2 text-xs text-danger">
                        (ei käytössä)
                      </span>
                    )}
                  </div>
                  <div className="truncate text-xs text-ink-3">{u.email}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Recent orders */}
      <section>
        <div className="mb-2 flex items-center gap-1.5 text-base font-semibold text-ink">
          <Package size={16} aria-hidden="true" />
          Viimeisimmät tilaukset ({activeOrders.length}
          {archivedCount > 0 && `, ${archivedCount} arkistoitu`})
        </div>
        {orders.length === 0 ? (
          <p className="text-sm text-ink-3">Ei tilauksia.</p>
        ) : (
          <div className="space-y-1.5">
            {orders.map((o) => (
              <div
                key={o.id}
                className={`rounded-lg border border-canvas-border bg-white px-3 py-2 text-sm ${
                  o.archived ? 'opacity-60' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 text-xs text-ink">
                    <span className="font-medium">{routeTitle(o.asiakkuus_route)}</span>
                    <span className="ml-2 text-ink-3">{formatRoute(o.asiakkuus_route)}</span>
                  </div>
                  <StatusPill status={o.status} className="shrink-0" />
                </div>
                <div className="mt-0.5 text-xs text-ink-3">
                  {formatDate(o.requested_date)}
                  {o.archived && ' • Arkistoitu'}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {showRouteForm && (
        <RouteForm
          asiakkuusId={asiakkuus.id}
          existing={showRouteForm.route}
          onClose={() => setShowRouteForm(null)}
          onSaved={() => {
            setShowRouteForm(null)
            fetchAll()
          }}
        />
      )}
    </div>
  )
}

function RouteRow({
  route,
  onEdit,
  onChanged,
}: {
  route: RouteWithPrices
  onEdit: () => void
  onChanged: () => void
}) {
  const { showToast } = useToast()
  const priceMap = useMemo(() => {
    const m: Partial<Record<KirjausTyyppi, number>> = {}
    for (const p of route.prices) m[p.tyyppi] = p.unit_price
    return m
  }, [route.prices])

  async function toggleActive() {
    const { error } = await supabase
      .from('asiakkuus_routes')
      .update({ active: !route.active })
      .eq('id', route.id)
    if (error) {
      console.error('Route active toggle failed:', error)
      showToast({ message: 'Reitin tilan päivitys epäonnistui.' })
      return
    }
    logAction(
      route.active ? 'deactivate' : 'activate',
      'asiakkuus_route',
      route.id,
    )
    onChanged()
  }

  return (
    <tr className={`hover:bg-canvas ${route.active ? '' : 'opacity-60'}`}>
      <td className="px-4 py-2.5">
        <div className="font-semibold text-ink">{route.name}</div>
        {route.notes && (
          <div className="mt-0.5 text-xs italic text-ink-3">{route.notes}</div>
        )}
      </td>
      <td className="px-4 py-2.5 text-ink-2">{route.pickup_address}</td>
      <td className="px-4 py-2.5 text-ink-2">{route.delivery_address}</td>
      {TYYPIT.map((t) => (
        <td
          key={t}
          className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-ink"
        >
          {priceMap[t] != null ? formatEuro(priceMap[t]!) : (
            <span className="text-ink-3">—</span>
          )}
        </td>
      ))}
      <td className="px-4 py-2.5">
        {route.active ? (
          <StatusPill tone="ok" label="Aktiivinen" />
        ) : (
          <StatusPill tone="info" label="Passiivinen" />
        )}
      </td>
      <td className="px-4 py-2.5 text-right">
        <div className="flex items-center justify-end gap-1">
          <Button variant="ghost" onClick={onEdit}>
            Muokkaa
          </Button>
          <Button variant="ghost" onClick={toggleActive}>
            {route.active ? 'Passivoi' : 'Aktivoi'}
          </Button>
        </div>
      </td>
    </tr>
  )
}
