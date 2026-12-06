import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Search, Pencil } from 'lucide-react'
import type { Truck, TruckStatus } from '@/types/database'
import { TRUCK_STATUS_LABELS, TRUCK_STATUS_COLORS } from '@/types/database'
import { listTrucks } from '@/lib/trucks'
import { useAuth } from '@/lib/use-auth'
import LoadingSpinner from '@/components/LoadingSpinner'
import ErrorMessage from '@/components/ErrorMessage'
import PageHeader from '@/components/PageHeader'
import Button from '@/components/Button'
import TruckPlate from '@/components/TruckPlate'
import { fieldClass } from '@/components/FormField'
import { formatKm } from '@/lib/format'
import TruckForm from './TruckForm'

type StatusFilter = TruckStatus | 'kaikki'

const STATUS_TABS: { id: StatusFilter; label: string }[] = [
  { id: 'kaytossa', label: 'Käytössä' },
  { id: 'huollossa', label: 'Huollossa' },
  { id: 'poistettu', label: 'Poistettu' },
  { id: 'kaikki', label: 'Kaikki' },
]

export default function KalustoPage() {
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'admin'

  const [trucks, setTrucks] = useState<Truck[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<StatusFilter>('kaytossa')
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<Truck | null>(null)

  const fetchTrucks = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await listTrucks()
      setTrucks(data)
    } catch (e) {
      console.error('Failed to list trucks', e)
      setError('Kaluston haku epäonnistui')
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    Promise.resolve().then(fetchTrucks)
  }, [fetchTrucks])

  const counts = useMemo(() => {
    const c: Record<StatusFilter, number> = {
      kaytossa: 0,
      huollossa: 0,
      poistettu: 0,
      kaikki: trucks.length,
    }
    for (const t of trucks) c[t.status]++
    return c
  }, [trucks])

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    return trucks.filter((t) => {
      if (filter !== 'kaikki' && t.status !== filter) return false
      if (!q) return true
      const haystack = [
        t.rekisterinumero,
        t.merkki,
        t.malli ?? '',
        t.notes ?? '',
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [trucks, filter, search])

  return (
    <div>
      <PageHeader
        title="Kalusto"
        subtitle={`${trucks.length} ${trucks.length === 1 ? 'auto' : 'autoa'}`}
        actions={
          <>
            <div className="relative">
              <Search
                size={15}
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Hae autoa…"
                aria-label="Hae autoja"
                className={`${fieldClass} w-64 pl-9 lg:pointer-fine:pl-9`}
              />
            </div>
            {isAdmin && (
              <Button onClick={() => setCreating(true)}>
                <Plus size={16} aria-hidden="true" />
                Uusi auto
              </Button>
            )}
          </>
        }
      />

      {(creating || editing) && (
        <TruckForm
          existing={editing}
          onClose={() => {
            setCreating(false)
            setEditing(null)
          }}
          onSaved={() => {
            setCreating(false)
            setEditing(null)
            fetchTrucks()
          }}
        />
      )}

      {/* Status filter chips — compact pill row */}
      <div
        role="tablist"
        aria-label="Suodata tilan mukaan"
        className="mb-3 flex flex-wrap gap-2"
      >
        {STATUS_TABS.map((t) => {
          const isActive = filter === t.id
          return (
            <button
              key={t.id}
              role="tab"
              aria-selected={isActive}
              onClick={() => setFilter(t.id)}
              className={`inline-flex min-h-11 items-center rounded-full border px-3 text-body transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-800 lg:pointer-fine:min-h-8 lg:pointer-fine:px-2.5 lg:pointer-fine:text-small ${
                isActive
                  ? 'border-ink bg-ink font-semibold text-white'
                  : 'border-canvas-border bg-white font-medium text-ink-2 hover:border-canvas-border-strong'
              }`}
            >
              {t.label}
              <span
                className={`ml-1.5 text-label tabular-nums ${
                  isActive ? 'text-white/80' : 'text-ink-3'
                }`}
              >
                ({counts[t.id]})
              </span>
            </button>
          )
        })}
      </div>

      {loading && <LoadingSpinner />}
      {error && <ErrorMessage message={error} onRetry={fetchTrucks} />}

      {!loading && !error && visible.length === 0 && (
        <div className="py-10 text-center">
          <p className="text-body text-ink-2">
            {trucks.length === 0
              ? 'Kalustossa ei ole vielä autoja.'
              : 'Ei autoja tällä suodatuksella.'}
          </p>
          {trucks.length === 0 && isAdmin && (
            <Button onClick={() => setCreating(true)} className="mt-3">
              <Plus size={16} aria-hidden="true" />
              Lisää ensimmäinen auto
            </Button>
          )}
        </div>
      )}

      {!loading && !error && visible.length > 0 && (
        <div className="overflow-x-auto rounded-[var(--radius-card)] border border-canvas-border bg-white">
          <table className="w-full text-left text-body">
            <thead>
              <tr className="border-b border-canvas-border bg-canvas">
                <th className="px-4 py-2.5 text-small font-display font-semibold text-ink-3">
                  Rekisterinumero
                </th>
                <th className="px-4 py-2.5 text-small font-display font-semibold text-ink-3">
                  Merkki / malli
                </th>
                <th className="px-4 py-2.5 text-right text-small font-display font-semibold text-ink-3">
                  Vuosi
                </th>
                <th className="px-4 py-2.5 text-right text-small font-display font-semibold text-ink-3">
                  Hyötykuorma
                </th>
                <th className="px-4 py-2.5 text-small font-display font-semibold text-ink-3">
                  Tila
                </th>
                <th className="px-4 py-2.5 text-right text-small font-display font-semibold text-ink-3">
                  Mittarilukema
                </th>
                {isAdmin && <th className="px-4 py-2.5" />}
              </tr>
            </thead>
            <tbody>
              {visible.map((t) => (
                <tr
                  key={t.id}
                  className="border-b border-canvas-border last:border-b-0 hover:bg-canvas"
                >
                  <td className="px-4 py-3">
                    <Link
                      to={`/kalusto/${t.id}`}
                      aria-label={`Avaa auto ${t.rekisterinumero}`}
                      className="inline-flex min-h-11 items-center rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-800 [&>span]:transition-shadow hover:[&>span]:shadow-card"
                    >
                      <TruckPlate plate={t.rekisterinumero} />
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-ink-2">
                    <span className="font-medium text-ink">{t.merkki}</span>
                    {t.malli && (
                      <span className="ml-1 text-ink-3">{t.malli}</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-ink-2">
                    {t.vuosi ?? <span className="text-ink-3">—</span>}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-ink-2">
                    {t.hyotykuorma_kg != null ? (
                      `${t.hyotykuorma_kg.toLocaleString('fi-FI')} kg`
                    ) : (
                      <span className="text-ink-3">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${TRUCK_STATUS_COLORS[t.status]}`}
                    >
                      {TRUCK_STATUS_LABELS[t.status]}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-ink-2">
                    {t.last_known_odometer != null ? (
                      formatKm(t.last_known_odometer)
                    ) : (
                      <span className="text-ink-3">—</span>
                    )}
                  </td>
                  {isAdmin && (
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end">
                        <Button
                          variant="quiet"
                          onClick={() => setEditing(t)}
                          title="Muokkaa"
                          aria-label={`Muokkaa autoa ${t.rekisterinumero}`}
                        >
                          <Pencil size={16} aria-hidden="true" />
                        </Button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
