import { useEffect, useMemo, useState } from 'react'
import { Check, Clock, Package, X } from 'lucide-react'
import { format, startOfWeek } from 'date-fns'
import { supabase } from '@/lib/supabase'
import type { Order, Profile, Tyoaikakirjaus } from '@/types/database'
import { ROLE_LABELS } from '@/types/database'
import Modal from '@/components/Modal'
import Button from '@/components/Button'
import Avatar from '@/components/Avatar'
import LoadingSpinner from '@/components/LoadingSpinner'
import StatusPill from '@/components/StatusPill'
import { formatDate, formatKm } from '@/lib/format'
import { formatWorkHours, workMinutes } from '@/lib/tyoaika'

export function EmployeeDetailModal({
  employee,
  onClose,
}: {
  employee: Profile
  onClose: () => void
}) {
  const [tyoaika, setTyoaika] = useState<Tyoaikakirjaus[]>([])
  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      const since = format(
        new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
        'yyyy-MM-dd',
      )
      const [tyoaikaRes, ordersRes] = await Promise.all([
        supabase
          .from('tyoaikakirjaukset')
          .select<string, Tyoaikakirjaus>('*')
          .eq('driver_id', employee.id)
          .gte('paivamaara', since)
          .order('paivamaara', { ascending: false }),
        supabase
          .from('orders')
          .select<string, Order>(
            '*, asiakkuus_route:asiakkuus_routes(name, pickup_address, delivery_address)',
          )
          .eq('driver_id', employee.id)
          .is('deleted_at', null)
          .gte('requested_date', since)
          .order('requested_date', { ascending: false }),
      ])
      if (cancelled) return
      if (tyoaikaRes.data) setTyoaika(tyoaikaRes.data)
      if (ordersRes.data) setOrders(ordersRes.data)
      setLoading(false)
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [employee.id])

  const weekStats = useMemo(() => {
    const weekStart = format(
      startOfWeek(new Date(), { weekStartsOn: 1 }),
      'yyyy-MM-dd',
    )
    let totalMin = 0
    let totalKm = 0
    for (const t of tyoaika) {
      if (t.paivamaara < weekStart) continue
      totalMin += workMinutes(t.start_time, t.end_time, t.break_minutes)
      totalKm += t.total_km ?? 0
    }
    const orderCount = orders.filter((o) => o.requested_date >= weekStart).length
    return {
      hours: Math.floor(totalMin / 60),
      mins: totalMin % 60,
      km: totalKm,
      orderCount,
    }
  }, [tyoaika, orders])

  const days = useMemo(() => {
    const buckets = new Map<string, { entries: Tyoaikakirjaus[]; orders: Order[] }>()
    for (const t of tyoaika) {
      const day = buckets.get(t.paivamaara) ?? { entries: [], orders: [] }
      day.entries.push(t)
      buckets.set(t.paivamaara, day)
    }
    for (const o of orders) {
      const day = buckets.get(o.requested_date) ?? { entries: [], orders: [] }
      day.orders.push(o)
      buckets.set(o.requested_date, day)
    }
    return [...buckets.entries()]
      .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
      .map(([date, v]) => ({ date, ...v }))
  }, [tyoaika, orders])

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      bare
      className="flex max-h-[90vh] flex-col rounded-xl bg-white shadow-xl"
    >
      <div className="flex items-center justify-between gap-3 border-b border-canvas-border p-4">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar name={employee.full_name} size={40} />
          <div className="min-w-0">
            <h2 className="truncate text-title font-semibold text-ink">
              {employee.full_name}
            </h2>
            <p className="truncate text-label text-ink-3">
              {ROLE_LABELS[employee.role]} • {employee.email}
              {employee.phone && ` • ${employee.phone}`}
            </p>
          </div>
        </div>
        <button
          onClick={onClose}
          aria-label="Sulje"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-ink-3 hover:bg-canvas hover:text-ink-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
        >
          <X size={20} aria-hidden="true" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {loading ? (
          <LoadingSpinner />
        ) : (
          <>
            <div className="mb-4 grid grid-cols-3 gap-2">
              <StatCard
                label="Tunnit (vk)"
                value={`${weekStats.hours}h${weekStats.mins > 0 ? ` ${weekStats.mins}min` : ''}`}
              />
              <StatCard
                label="Kilometrit (vk)"
                value={weekStats.km > 0 ? formatKm(Math.round(weekStats.km)) : '-'}
              />
              <StatCard label="Keikat (vk)" value={String(weekStats.orderCount)} />
            </div>

            <div className="mb-2 text-small font-semibold text-ink">
              Aikataulu (viim. 30 vrk)
            </div>

            {days.length === 0 ? (
              <p className="py-6 text-center text-label text-ink-3">
                Ei tapahtumia viimeiseltä 30 vuorokaudelta.
              </p>
            ) : (
              <div className="space-y-2">
                {days.map((d) => (
                  <DayRow
                    key={d.date}
                    date={d.date}
                    entries={d.entries}
                    orders={d.orders}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </div>

      <div className="border-t border-canvas-border p-3">
        <Button variant="ghost" onClick={onClose} className="w-full">
          Sulje
        </Button>
      </div>
    </Modal>
  )
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-canvas-border bg-canvas p-3 text-center">
      <div className="text-label text-ink-3">{label}</div>
      <div className="mt-0.5 font-semibold tabular-nums text-ink">{value}</div>
    </div>
  )
}

function DayRow({
  date,
  entries,
  orders,
}: {
  date: string
  entries: Tyoaikakirjaus[]
  orders: Order[]
}) {
  return (
    <div className="rounded-lg border border-canvas-border bg-white p-3">
      <div className="mb-2 text-small font-medium text-ink">
        {formatDate(date)}
      </div>
      {entries.length > 0 && (
        <div className="mb-2 space-y-1">
          {entries.map((e) => (
            <div
              key={e.id}
              className="flex items-center gap-2 text-label text-ink-2"
            >
              <Clock size={12} className="text-ink-3" aria-hidden="true" />
              <span className="tabular-nums">
                {e.start_time.slice(0, 5)}–{e.end_time.slice(0, 5)}
              </span>
              <span className="font-medium tabular-nums">
                {formatWorkHours(e.start_time, e.end_time, e.break_minutes)}
              </span>
              {e.total_km != null && (
                <span className="whitespace-nowrap tabular-nums text-ink-3">
                  {formatKm(e.total_km)}
                </span>
              )}
              {e.approved && (
                <Check size={10} className="text-success" aria-label="Hyväksytty" />
              )}
            </div>
          ))}
        </div>
      )}
      {orders.length > 0 && (
        <div className="space-y-1.5">
          {orders.map((o) => (
            <div
              key={o.id}
              className="flex items-start gap-2 text-label text-ink-2"
            >
              <Package
                size={12}
                className="mt-0.5 shrink-0 text-ink-3"
                aria-hidden="true"
              />
              <div className="flex-1">
                <div>
                  {o.asiakkuus_route
                    ? `${o.asiakkuus_route.pickup_address} → ${o.asiakkuus_route.delivery_address}`
                    : '-'}
                </div>
                <StatusPill status={o.status} className="mt-0.5" />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
