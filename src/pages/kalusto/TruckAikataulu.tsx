import { useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabase'
import type { OrderStatus } from '@/types/database'
import { formatDate } from '@/lib/format'
import LoadingSpinner from '@/components/LoadingSpinner'
import StatusPill from '@/components/StatusPill'

interface Row {
  id: string
  code: string
  asiakkuus_route: {
    name: string
    pickup_address: string
    delivery_address: string
  } | null
  requested_date: string
  status: OrderStatus
  driver: { id: string; full_name: string } | null
}

const NO_ROWS: Row[] = []

export default function TruckAikataulu({ truckId }: { truckId: string }) {
  // Rows are stored with the truck they belong to; loading is derived so a
  // truckId change shows the spinner without a synchronous setState.
  const [loaded, setLoaded] = useState<{ truckId: string; rows: Row[] } | null>(null)
  const loading = loaded?.truckId !== truckId
  const rows = loaded?.truckId === truckId ? loaded.rows : NO_ROWS

  useEffect(() => {
    let cancelled = false
    supabase
      .from('orders')
      .select<string, Row>(
        'id, code, requested_date, status, asiakkuus_route:asiakkuus_routes(name, pickup_address, delivery_address), driver:profiles!orders_driver_id_fkey(id, full_name)',
      )
      .eq('truck_id', truckId)
      .is('deleted_at', null)
      .neq('status', 'kirjattu')
      .order('requested_date', { ascending: true })
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) {
          console.error('TruckAikataulu fetch failed', error)
          setLoaded({ truckId, rows: [] })
        } else {
          setLoaded({ truckId, rows: data ?? [] })
        }
      })
    return () => {
      cancelled = true
    }
  }, [truckId])

  const groups = useMemo(() => {
    const map = new Map<string, Row[]>()
    for (const r of rows) {
      const list = map.get(r.requested_date)
      if (list) {
        list.push(r)
      } else {
        map.set(r.requested_date, [r])
      }
    }
    return Array.from(map.entries())
  }, [rows])

  if (loading) return <LoadingSpinner />

  if (rows.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-ink-3">
        Ei tulevia tai aktiivisia tilauksia tälle autolle.
      </p>
    )
  }

  return (
    <div className="space-y-4">
      {groups.map(([date, items]) => (
        <section
          key={date}
          className="overflow-hidden rounded-lg border border-canvas-border bg-white"
        >
          <h3 className="border-b border-canvas-border bg-canvas px-3 py-2 text-small font-display font-semibold text-ink-3">
            {formatDate(date)}
          </h3>
          <ul className="divide-y divide-canvas-border">
            {items.map((r) => (
              <li
                key={r.id}
                className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 text-sm"
              >
                {/* Order-code chip: the same neutral mono chip as the
                    driver's order card, distinct at tablet density. */}
                <span className="inline-flex items-center rounded-md border border-canvas-border bg-canvas px-2 py-0.5 font-mono text-label font-semibold text-ink">
                  {r.code}
                </span>
                <span className="text-ink-2">
                  <span className="font-medium">{r.asiakkuus_route?.name ?? '—'}</span>
                  <span className="ml-2 text-ink-3">
                    {r.asiakkuus_route?.pickup_address ?? '—'} → {r.asiakkuus_route?.delivery_address ?? '—'}
                  </span>
                </span>
                <span className="text-ink-3">
                  Kuljettaja: {r.driver?.full_name ?? '—'}
                </span>
                <StatusPill status={r.status} className="ml-auto" />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
