import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Pencil } from 'lucide-react'
import type { Truck } from '@/types/database'
import { TRUCK_STATUS_LABELS, TRUCK_STATUS_COLORS } from '@/types/database'
import { getTruck } from '@/lib/trucks'
import { useAuth } from '@/lib/use-auth'
import PageHeader from '@/components/PageHeader'
import LoadingSpinner from '@/components/LoadingSpinner'
import TruckForm from './TruckForm'
import TruckHistoria from './TruckHistoria'
import TruckAikataulu from './TruckAikataulu'
import { formatKm } from '@/lib/format'
import Button from '@/components/Button'
import TruckPlate from '@/components/TruckPlate'

type Tab = 'tiedot' | 'historia' | 'aikataulu'

const TABS: { id: Tab; label: string }[] = [
  { id: 'tiedot', label: 'Tiedot' },
  { id: 'historia', label: 'Historia' },
  { id: 'aikataulu', label: 'Aikataulu' },
]

export default function KalustoDetailPage() {
  const { truckId } = useParams<{ truckId: string }>()
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'admin'

  const [truck, setTruck] = useState<Truck | null>(null)
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<Tab>('tiedot')
  const [editing, setEditing] = useState(false)

  const fetchTruck = useCallback(async () => {
    if (!truckId) {
      setTruck(null)
      setLoading(false)
      return
    }
    setLoading(true)
    const data = await getTruck(truckId)
    setTruck(data)
    setLoading(false)
  }, [truckId])

  useEffect(() => {
    Promise.resolve().then(fetchTruck)
  }, [fetchTruck])

  if (loading) return <LoadingSpinner />

  if (!truck) {
    return (
      <div>
        <Link
          to="/kalusto"
          className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-ink-2 hover:text-ink"
        >
          <ArrowLeft size={16} aria-hidden="true" />
          Takaisin
        </Link>
        <p className="mt-4 text-sm text-ink-3">Autoa ei löytynyt.</p>
      </div>
    )
  }

  const title = (
    <span className="inline-flex items-center gap-3">
      <TruckPlate plate={truck.rekisterinumero} className="text-body" />
      <span className="font-normal text-ink-2">
        {truck.merkki}
        {truck.malli ? ` ${truck.malli}` : ''}
      </span>
    </span>
  )

  return (
    <div>
      <Link
        to="/kalusto"
        className="mb-1 inline-flex min-h-11 items-center gap-1 text-body font-medium text-ink-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-800"
      >
        <ArrowLeft size={16} aria-hidden="true" />
        Takaisin
      </Link>

      <PageHeader
        title={title}
        actions={
          <>
            <span
              className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${TRUCK_STATUS_COLORS[truck.status]}`}
            >
              {TRUCK_STATUS_LABELS[truck.status]}
            </span>
            {isAdmin && (
              <Button onClick={() => setEditing(true)}>
                <Pencil size={16} aria-hidden="true" />
                Muokkaa
              </Button>
            )}
          </>
        }
      />

      {editing && (
        <TruckForm
          existing={truck}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false)
            fetchTruck()
          }}
        />
      )}

      <div
        role="tablist"
        aria-label="Auton osiot"
        className="mb-4 flex gap-1 overflow-x-auto border-b border-canvas-border"
      >
        {TABS.map((t) => {
          const isActive = tab === t.id
          return (
            <button
              key={t.id}
              role="tab"
              aria-selected={isActive}
              onClick={() => setTab(t.id)}
              className={`-mb-px inline-flex min-h-11 shrink-0 items-center border-b-2 px-3 text-body focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-800 ${
                isActive
                  ? 'border-brand-800 font-semibold text-brand-800'
                  : 'border-transparent font-medium text-ink-3 hover:text-ink-2'
              }`}
            >
              {t.label}
            </button>
          )
        })}
      </div>

      {tab === 'tiedot' && <TiedotPanel truck={truck} />}
      {tab === 'historia' && <TruckHistoria truckId={truck.id} />}
      {tab === 'aikataulu' && <TruckAikataulu truckId={truck.id} />}
    </div>
  )
}

function TiedotPanel({ truck }: { truck: Truck }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 rounded-lg border border-canvas-border bg-white p-4 sm:grid-cols-2">
      <Row label="Rekisterinumero">
        <TruckPlate plate={truck.rekisterinumero} />
      </Row>
      <Row label="Merkki">{truck.merkki}</Row>
      <Row label="Malli">{truck.malli ?? <Empty />}</Row>
      <Row label="Vuosi">
        {truck.vuosi != null ? (
          <span className="tabular-nums">{truck.vuosi}</span>
        ) : (
          <Empty />
        )}
      </Row>
      <Row label="Hyötykuorma">
        {truck.hyotykuorma_kg != null ? (
          <span className="tabular-nums">
            {truck.hyotykuorma_kg.toLocaleString('fi-FI')} kg
          </span>
        ) : (
          <Empty />
        )}
      </Row>
      <Row label="Tila">
        <span
          className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${TRUCK_STATUS_COLORS[truck.status]}`}
        >
          {TRUCK_STATUS_LABELS[truck.status]}
        </span>
      </Row>
      <Row label="Viim. mittarilukema">
        {truck.last_known_odometer != null ? (
          <span className="tabular-nums">
            {formatKm(truck.last_known_odometer)}
          </span>
        ) : (
          <Empty />
        )}
      </Row>
      {truck.notes && (
        <Row label="Muistiinpanot" wide>
          <span className="whitespace-pre-wrap">{truck.notes}</span>
        </Row>
      )}
    </dl>
  )
}

function Row({
  label,
  children,
  wide = false,
}: {
  label: string
  children: ReactNode
  wide?: boolean
}) {
  return (
    <div className={wide ? 'sm:col-span-2' : undefined}>
      <dt className="text-small font-display font-semibold text-ink-3">
        {label}
      </dt>
      <dd className="mt-0.5 text-sm text-ink">{children}</dd>
    </div>
  )
}

function Empty() {
  return <span className="text-ink-3">—</span>
}
