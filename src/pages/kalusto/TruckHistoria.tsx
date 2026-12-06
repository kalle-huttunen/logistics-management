import { useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { kmDriven } from '@/lib/kirjaukset'
import { formatDate, formatEuro, formatNumber } from '@/lib/format'
import LoadingSpinner from '@/components/LoadingSpinner'

interface Row {
  id: string
  paivamaara: string
  koodi: string
  total_price: number | null
  odometer_start: number | null
  odometer_end: number | null
  order: {
    id: string
    code: string
    asiakkuus_route: {
      name: string
      pickup_address: string
      delivery_address: string
    } | null
    deleted_at: string | null
  } | null
  driver: { id: string; full_name: string } | null
}

const NO_ROWS: Row[] = []

export default function TruckHistoria({ truckId }: { truckId: string }) {
  // Rows are stored with the truck they belong to; loading is derived so a
  // truckId change shows the spinner without a synchronous setState.
  const [loaded, setLoaded] = useState<{ truckId: string; rows: Row[] } | null>(null)
  const loading = loaded?.truckId !== truckId
  const rows = loaded?.truckId === truckId ? loaded.rows : NO_ROWS
  const [includeDeleted, setIncludeDeleted] = useState(false)

  useEffect(() => {
    let cancelled = false
    supabase
      .from('kirjaukset')
      .select<string, Row>(
        'id, paivamaara, koodi, total_price, odometer_start, odometer_end, order:orders(id, code, deleted_at, asiakkuus_route:asiakkuus_routes(name, pickup_address, delivery_address)), driver:profiles!kirjaukset_driver_id_fkey(id, full_name)',
      )
      .eq('truck_id', truckId)
      .order('paivamaara', { ascending: false })
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) {
          console.error('TruckHistoria fetch failed', error)
          setLoaded({ truckId, rows: [] })
        } else {
          setLoaded({ truckId, rows: data ?? [] })
        }
      })
    return () => {
      cancelled = true
    }
  }, [truckId])

  const visible = useMemo(
    () =>
      includeDeleted
        ? rows
        : rows.filter((r) => !r.order || r.order.deleted_at == null),
    [rows, includeDeleted],
  )

  const totalKm = useMemo(
    () =>
      visible.reduce((sum, r) => {
        const km = kmDriven(r)
        return km == null ? sum : sum + km
      }, 0),
    [visible],
  )

  if (loading) return <LoadingSpinner />

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-2">
          {visible.length} kirjausta · Yhteensä{' '}
          <span className="tabular-nums">
            {formatNumber(totalKm)}
          </span>{' '}
          km
        </p>
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ink-2">
          <input
            type="checkbox"
            checked={includeDeleted}
            onChange={(e) => setIncludeDeleted(e.target.checked)}
            className="size-4 rounded border-canvas-border text-brand-800 focus:ring-brand-600"
          />
          Näytä poistetut tilaukset
        </label>
      </div>

      {visible.length === 0 ? (
        <p className="py-8 text-center text-sm text-ink-3">
          Ei kirjauksia tälle autolle.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-canvas-border bg-white">
          <table className="min-w-full text-sm">
            <thead className="bg-canvas text-left text-small font-display font-semibold text-ink-3">
              <tr>
                <th className="px-3 py-2">Pvm</th>
                <th className="px-3 py-2">Tilaus</th>
                <th className="px-3 py-2">Reitti</th>
                <th className="px-3 py-2">Kuljettaja</th>
                <th className="px-3 py-2 text-right">Km</th>
                <th className="px-3 py-2 text-right">€</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-canvas-border">
              {visible.map((r) => {
                const km = kmDriven(r)
                const isDeleted = r.order?.deleted_at != null
                return (
                  <tr key={r.id} className={isDeleted ? 'opacity-60' : undefined}>
                    <td className="whitespace-nowrap px-3 py-2 tabular-nums text-ink">
                      {formatDate(r.paivamaara)}
                    </td>
                    <td className="px-3 py-2">
                      {r.order ? (
                        // Order-code chip: the same neutral mono chip as the
                        // driver's order card, distinct at tablet density.
                        <span className="inline-flex items-center rounded-md border border-canvas-border bg-canvas px-2 py-0.5 font-mono text-label font-semibold text-ink">
                          {r.order.code}
                        </span>
                      ) : (
                        <span className="text-ink-3">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-ink-2">
                      {r.order?.asiakkuus_route ? (
                        <>
                          <div className="font-medium text-ink">
                            {r.order.asiakkuus_route.name}
                          </div>
                          <div className="text-label text-ink-3">
                            {r.order.asiakkuus_route.pickup_address} → {r.order.asiakkuus_route.delivery_address}
                          </div>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-3 py-2 text-ink-2">
                      {r.driver?.full_name ?? '—'}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-ink">
                      {km != null ? formatNumber(km) : '—'}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-ink">
                      {r.total_price != null ? formatEuro(r.total_price) : '—'}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
