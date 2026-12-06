import { useEffect, useState } from 'react'
import { Building2, Users, Package, Check } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/use-auth'
import type {
  Asiakkuus,
  Profile,
  OrderStatus,
  ProfileRef,
  AsiakkuusRouteRef,
} from '@/types/database'
import LoadingSpinner from '@/components/LoadingSpinner'
import ErrorMessage from '@/components/ErrorMessage'
import Avatar from '@/components/Avatar'
import PageHeader from '@/components/PageHeader'
import Card from '@/components/Card'
import StatusPill from '@/components/StatusPill'
import { formatDate, formatEuro } from '@/lib/format'

interface OmaAsiakkuusOrderRow {
  id: string
  code: string
  requested_date: string
  status: OrderStatus
  archived: boolean
  customer?: ProfileRef
  asiakkuus_route?: AsiakkuusRouteRef
}

export default function OmaAsiakkuusPage() {
  const { profile } = useAuth()
  const [asiakkuus, setAsiakkuus] = useState<Asiakkuus | null>(null)
  const [users, setUsers] = useState<Profile[]>([])
  const [orders, setOrders] = useState<OmaAsiakkuusOrderRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    async function load() {
      if (!profile?.asiakkuus_id) {
        setError('Profiiliisi ei ole liitetty asiakkuutta. Ota yhteyttä ylläpitoon.')
        setLoading(false)
        return
      }
      setLoading(true)
      setError(null)

      const [asiakkuusRes, usersRes, ordersRes] = await Promise.all([
        supabase
          .from('asiakkuudet')
          .select('*')
          .eq('id', profile.asiakkuus_id)
          .single(),
        supabase
          .from('profiles')
          .select('id, email, full_name, role, phone, active')
          .eq('asiakkuus_id', profile.asiakkuus_id)
          .order('full_name'),
        supabase
          .from('orders')
          .select<string, OmaAsiakkuusOrderRow>(
            'id, code, requested_date, status, archived, customer:profiles!orders_customer_id_fkey(id, full_name), asiakkuus_route:asiakkuus_routes(name, pickup_address, delivery_address)'
          )
          .eq('asiakkuus_id', profile.asiakkuus_id)
          .is('deleted_at', null)
          .order('requested_date', { ascending: false })
          .limit(20),
      ])

      if (asiakkuusRes.error) {
        setError('Asiakkuuden haku epäonnistui')
        console.error(asiakkuusRes.error)
      } else {
        setAsiakkuus(asiakkuusRes.data as Asiakkuus)
      }
      if (usersRes.data) setUsers(usersRes.data as Profile[])
      if (ordersRes.data) setOrders(ordersRes.data)

      setLoading(false)
    }
    load()
  }, [profile?.asiakkuus_id])

  if (loading) return <LoadingSpinner />
  if (error) return <ErrorMessage message={error} />
  if (!asiakkuus) return null

  const activeOrders = orders.filter((o) => !o.archived)
  const archivedCount = orders.length - activeOrders.length

  return (
    <div>
      <PageHeader
        title={
          <span className="flex items-center gap-2">
            <Building2 size={20} className="text-brand-800" aria-hidden="true" />
            {asiakkuus.name}
          </span>
        }
        subtitle={
          archivedCount > 0
            ? `${activeOrders.length} aktiivista · ${users.length} käyttäjää · ${archivedCount} arkistossa`
            : `${activeOrders.length} aktiivista · ${users.length} käyttäjää`
        }
      />

      {/* Basic info */}
      <Card className="mb-4 p-4 text-sm">
        <dl className="grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2">
          {asiakkuus.y_tunnus && (
            <div>
              <dt className="text-xs text-ink-3">Y-tunnus</dt>
              <dd className="text-ink">{asiakkuus.y_tunnus}</dd>
            </div>
          )}
          {asiakkuus.address && (
            <div>
              <dt className="text-xs text-ink-3">Osoite</dt>
              <dd className="text-ink">{asiakkuus.address}</dd>
            </div>
          )}
          {asiakkuus.contact_email && (
            <div>
              <dt className="text-xs text-ink-3">Sähköposti</dt>
              <dd className="text-ink">{asiakkuus.contact_email}</dd>
            </div>
          )}
          {asiakkuus.contact_phone && (
            <div>
              <dt className="text-xs text-ink-3">Puhelin</dt>
              <dd className="text-ink">{asiakkuus.contact_phone}</dd>
            </div>
          )}
          {asiakkuus.km_rate != null && (
            <div>
              <dt className="text-xs text-ink-3">km-hinta</dt>
              <dd className="whitespace-nowrap tabular-nums text-ink">{formatEuro(asiakkuus.km_rate)}/km</dd>
            </div>
          )}
          {asiakkuus.fennoa_customer_no && (
            <div>
              <dt className="text-xs text-ink-3">Fennoa</dt>
              <dd className="flex items-center gap-1 text-success">
                <Check size={12} />#{asiakkuus.fennoa_customer_no}
              </dd>
            </div>
          )}
        </dl>
        {asiakkuus.pricing_notes && (
          <p className="mt-3 rounded bg-canvas p-2 text-xs italic text-ink-2">
            {asiakkuus.pricing_notes}
          </p>
        )}
      </Card>

      {/* Coworkers */}
      <Card className="mb-4 p-4">
        <div className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-ink">
          <Users size={14} />
          Asiakkuuden käyttäjät ({users.length})
        </div>
        {users.length === 0 ? (
          <p className="text-xs text-ink-3">Ei käyttäjiä.</p>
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
                    {u.id === profile?.id && (
                      <span className="ml-2 text-xs font-normal text-ink-3">
                        (sinä)
                      </span>
                    )}
                    {!u.active && (
                      <span className="ml-2 text-xs text-danger">
                        (ei käytössä)
                      </span>
                    )}
                  </div>
                  <div className="truncate text-xs text-ink-3">{u.email}</div>
                </div>
                {u.phone && (
                  <span className="shrink-0 text-xs text-ink-3">{u.phone}</span>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Recent orders */}
      <Card className="p-4">
        <div className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-ink">
          <Package size={14} />
          Viimeisimmät tilaukset ({activeOrders.length}
          {archivedCount > 0 && `, ${archivedCount} arkistoitu`})
        </div>
        {orders.length === 0 ? (
          <p className="text-xs text-ink-3">Ei tilauksia.</p>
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
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <span className="shrink-0 font-mono text-xs font-semibold text-brand-800">
                      {o.code}
                    </span>
                    <span className="truncate text-xs text-ink">
                      {o.asiakkuus_route?.name ?? '—'}
                      {' '}
                      <span className="text-ink-3">
                        ({o.asiakkuus_route?.pickup_address ?? '—'} → {o.asiakkuus_route?.delivery_address ?? '—'})
                      </span>
                    </span>
                  </div>
                  <StatusPill status={o.status} className="shrink-0" />
                </div>
                <div className="mt-0.5 text-xs text-ink-3">
                  {formatDate(o.requested_date)}
                  {o.customer && ` • Tilaaja: ${o.customer.full_name}`}
                  {o.archived && ' • Arkistoitu'}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}
