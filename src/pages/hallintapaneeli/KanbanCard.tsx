import { useEffect, useState, type ReactNode } from 'react'
import { Archive, Calendar, Package, Trash2, Truck as TruckIcon, User, X } from 'lucide-react'
import type { Kirjaus, Order, Profile, Truck } from '@/types/database'
import {
  KIRJAUS_TYYPPI_LABELS,
  ORDER_STATUS_EDGE,
  ORDER_STATUS_LABELS,
} from '@/types/database'
import Button from '@/components/Button'
import StatusPill from '@/components/StatusPill'
import TruckPlate from '@/components/TruckPlate'
import { formatDate, formatEuro, formatRoute, routeTitle } from '@/lib/format'

export function KanbanCard({
  order,
  kirjaus,
  drivers,
  trucks,
  onAssign,
  onAssignTruck,
  onClearDriver,
  onSelect,
  onArchive,
  onDelete,
  ringDriverOnMount = false,
}: {
  order: Order
  kirjaus?: Kirjaus
  drivers: Profile[]
  trucks: Truck[]
  onAssign: (orderId: string, driverId: string) => Promise<void>
  onAssignTruck: (orderId: string, truckId: string | null) => Promise<void>
  onClearDriver: (orderId: string) => void
  onSelect: () => void
  onArchive?: (orderId: string) => void
  onDelete: (orderId: string) => void
  ringDriverOnMount?: boolean
}) {
  const driver = order.driver
  const asiakkuus = order.asiakkuus
  const truck = order.truck
  // Brief oxblood ring on whichever slot was just filled so the
  // dispatcher gets immediate visual confirmation.
  const [flashDriver, setFlashDriver] = useState(ringDriverOnMount)
  const [flashTruck, setFlashTruck] = useState(false)
  const [flashedDriverId, setFlashedDriverId] = useState<string | null>(order.driver_id)
  const [flashedTruckId, setFlashedTruckId] = useState<string | null>(order.truck_id)

  if (order.driver_id !== flashedDriverId) {
    setFlashedDriverId(order.driver_id)
    setFlashDriver(order.driver_id !== null)
  }
  if (order.truck_id !== flashedTruckId) {
    setFlashedTruckId(order.truck_id)
    setFlashTruck(order.truck_id !== null)
  }
  useEffect(() => {
    if (!flashDriver) return
    const id = window.setTimeout(() => setFlashDriver(false), 1500)
    return () => window.clearTimeout(id)
  }, [flashDriver])
  useEffect(() => {
    if (!flashTruck) return
    const id = window.setTimeout(() => setFlashTruck(false), 1500)
    return () => window.clearTimeout(id)
  }, [flashTruck])

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`${order.code} ${routeTitle(order.asiakkuus_route)} ${formatRoute(order.asiakkuus_route)}, ${ORDER_STATUS_LABELS[order.status]}. Avaa tilauksen tiedot`}
      className={`cursor-pointer rounded-md border border-l-[3px] border-canvas-border bg-white px-2.5 py-2 shadow-card transition-colors duration-200 hover:border-canvas-border-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-800 ${ORDER_STATUS_EDGE[order.status]}`}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onSelect()
        }
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-label font-semibold text-ink-2">{order.code}</span>
        <Button
          variant="quiet"
          onClick={(e) => {
            e.stopPropagation()
            onDelete(order.id)
          }}
          title="Poista tilaus"
          aria-label="Poista tilaus"
          className="-my-2 -mr-2 hover:bg-danger-bg hover:text-danger lg:pointer-fine:-my-1.5"
        >
          <Trash2 size={15} aria-hidden="true" />
        </Button>
      </div>

      <div className="text-small font-semibold leading-snug text-ink">
        {routeTitle(order.asiakkuus_route)}
      </div>
      <div className="mb-1 text-label text-ink-3">{formatRoute(order.asiakkuus_route)}</div>

      <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-label text-ink-2">
        <span className="inline-flex items-center gap-1">
          <Package size={12} aria-hidden="true" className="shrink-0 text-ink-3" />
          {order.cargo_description}
        </span>
        <span className="inline-flex items-center gap-1 tabular-nums">
          <Calendar size={12} aria-hidden="true" className="shrink-0 text-ink-3" />
          {formatDate(order.requested_date)}
        </span>
      </div>

      {asiakkuus && (
        <div className="truncate text-label font-medium text-ink-2">{asiakkuus.name}</div>
      )}

      <AssignmentSlot
        kind="driver"
        flash={flashDriver}
        icon={<User size={13} aria-hidden="true" className="shrink-0 text-ink-3" />}
        assigned={driver ? { id: driver.id ?? order.driver_id ?? '', label: driver.full_name } : null}
        placeholder="Määritä kuski…"
        options={drivers.map((d) => ({ value: d.id, label: d.full_name }))}
        disabled={order.status === 'kirjattu'}
        onAssign={(id) => onAssign(order.id, id)}
        onClear={() => onClearDriver(order.id)}
      />
      <AssignmentSlot
        kind="truck"
        flash={flashTruck}
        icon={<TruckIcon size={13} aria-hidden="true" className="shrink-0 text-ink-3" />}
        assigned={truck ? { id: truck.id ?? order.truck_id ?? '', label: truck.rekisterinumero } : null}
        placeholder="Määritä auto…"
        options={trucks.map((t) => ({ value: t.id, label: `${t.rekisterinumero} (${t.merkki})` }))}
        disabled={order.status === 'kirjattu'}
        onAssign={(id) => onAssignTruck(order.id, id)}
        onClear={() => onAssignTruck(order.id, null)}
      />

      {kirjaus && (
        <div className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 border-t border-canvas-border pt-1.5 text-label text-ink-3">
          <span className="font-medium text-ink-2">{kirjaus.koodi}</span>
          <span>· {KIRJAUS_TYYPPI_LABELS[kirjaus.tyyppi]}</span>
          {kirjaus.unit_price != null && (
            <span className="whitespace-nowrap tabular-nums">· {formatEuro(kirjaus.unit_price)}</span>
          )}
          <StatusPill
            tone={kirjaus.approved ? 'ok' : 'warn'}
            label={kirjaus.approved ? 'Hyväksytty' : 'Odottaa'}
          />
        </div>
      )}

      {onArchive && kirjaus?.approved === true && (
        <Button
          variant="ghost"
          onClick={(e) => {
            e.stopPropagation()
            onArchive(order.id)
          }}
          aria-label="Arkistoi tilaus"
          className="mt-2 w-full"
        >
          <Archive size={14} aria-hidden="true" />
          Arkistoi
        </Button>
      )}
    </div>
  )
}

function AssignmentSlot({
  kind,
  flash,
  icon,
  assigned,
  placeholder,
  options,
  disabled,
  onAssign,
  onClear,
}: {
  kind: 'driver' | 'truck'
  flash: boolean
  icon: ReactNode
  assigned: { id: string; label: string } | null
  placeholder: string
  options: { value: string; label: string }[]
  disabled: boolean
  onAssign: (id: string) => Promise<void>
  onClear: () => void
}) {
  const [pendingId, setPendingId] = useState<string | null>(null)
  if (disabled && !assigned) return null
  const ringCls = flash ? 'ring-2 ring-brand-800 ring-offset-1' : ''
  if (assigned) {
    return (
      <div className={`mt-1 flex items-center justify-between gap-1 rounded transition-shadow duration-200 ${ringCls}`}>
        <div className="flex min-w-0 items-center gap-1.5 text-small text-ink-2">
          {kind === 'truck' ? (
            <TruckPlate plate={assigned.label} />
          ) : (
            <>
              {icon}
              <span className="truncate font-medium">{assigned.label}</span>
            </>
          )}
        </div>
        {!disabled && (
          <Button
            variant="quiet"
            onClick={(e) => {
              e.stopPropagation()
              onClear()
            }}
            aria-label={kind === 'driver' ? 'Poista kuski' : 'Poista auto'}
            title={kind === 'driver' ? 'Poista kuski' : 'Poista auto'}
            className="-my-1 -mr-2 hover:bg-danger-bg hover:text-danger lg:pointer-fine:-my-1.5"
          >
            <X size={14} aria-hidden="true" />
          </Button>
        )}
      </div>
    )
  }
  return (
    <select
      value={pendingId ?? ''}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => {
        const id = e.target.value
        if (!id) return
        setPendingId(id)
        void onAssign(id).finally(() => setPendingId(null))
      }}
      aria-label={placeholder}
      className={`mt-1 min-h-11 w-full rounded-[var(--radius-input)] border border-canvas-border bg-white px-2 text-small text-ink-2 transition-colors duration-150 hover:border-canvas-border-strong focus:border-brand-800 focus:ring-2 focus:ring-brand-800/20 focus:outline-none lg:pointer-fine:min-h-8 ${ringCls}`}
    >
      <option value="" disabled>{placeholder}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  )
}
