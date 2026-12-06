import type { Order, Kirjaus, Profile } from '@/types/database'
import { KIRJAUS_TYYPPI_LABELS } from '@/types/database'
import { formatDate, formatEuro, routeTitle } from '@/lib/format'
import Modal from '@/components/Modal'
import Button from '@/components/Button'
import StatusPill from '@/components/StatusPill'
import { TruckPicker } from '@/components/TruckPicker'
import { fieldClass } from '@/components/FormField'

interface OrderDetailModalProps {
  order: Order
  kirjaus?: Kirjaus
  drivers: Profile[]
  onClose: () => void
  onAssignDriver: (driverId: string) => void
  /**
   * Optional truck assignment — Hallintapaneeli passes this; Kalenteri omits
   * it (no truck flow today). When omitted the Auto-row is hidden.
   */
  onAssignTruck?: (truckId: string | null) => void
}

export default function OrderDetailModal({
  order,
  kirjaus,
  drivers,
  onClose,
  onAssignDriver,
  onAssignTruck,
}: OrderDetailModalProps) {
  const customer = order.customer
  const driver = order.driver
  const asiakkuus = order.asiakkuus
  // Once a kirjaus exists the kuski is locked in to avoid accidentally
  // resetting the billing chain. Mirrors Kalenteri + Hallintapaneeli logic.
  const canAssign = order.status !== 'kirjattu'
  // Keep an inactive planned truck (e.g. huollossa) visible in the picker so
  // dispatchers see what's currently assigned even when it's filtered out of
  // `listActiveTrucks`.
  const truckRef = order.truck
  const includeIfNotActive =
    truckRef && truckRef.id
      ? { id: truckRef.id, rekisterinumero: truckRef.rekisterinumero, merkki: truckRef.merkki }
      : null

  return (
    <Modal
      open
      onClose={onClose}
      size="default"
      title={
        <div className="flex w-full items-start justify-between gap-3">
          <span>Tilauksen tiedot</span>
          <StatusPill status={order.status} />
        </div>
      }
    >
      <dl className="space-y-2 text-sm">
        <div>
          <dt className="text-ink-3">Reitti</dt>
          <dd className="font-medium text-ink">{routeTitle(order.asiakkuus_route)}</dd>
        </div>
        <div>
          <dt className="text-ink-3">Nouto</dt>
          <dd className="font-medium text-ink">{order.asiakkuus_route?.pickup_address ?? '—'}</dd>
        </div>
        <div>
          <dt className="text-ink-3">Toimitus</dt>
          <dd className="font-medium text-ink">{order.asiakkuus_route?.delivery_address ?? '—'}</dd>
        </div>
        <div>
          <dt className="text-ink-3">Rahti</dt>
          <dd className="font-medium text-ink">{order.cargo_description}</dd>
        </div>
        <div>
          <dt className="text-ink-3">Päivämäärä</dt>
          <dd className="font-medium text-ink">{formatDate(order.requested_date)}</dd>
        </div>
        {customer && (
          <div>
            <dt className="text-ink-3">Asiakas</dt>
            <dd className="font-medium text-ink">
              {customer.full_name}
              {asiakkuus && <span className="text-ink-2"> ({asiakkuus.name})</span>}
            </dd>
          </div>
        )}
        <div>
          <dt className="text-ink-3">Kuski</dt>
          <dd className="font-medium text-ink">
            {canAssign ? (
              <select
                value={order.driver_id ?? ''}
                onChange={(e) => {
                  const v = e.target.value
                  if (v) onAssignDriver(v)
                }}
                className={fieldClass}
              >
                <option value="" disabled>
                  Valitse kuski…
                </option>
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.full_name}
                  </option>
                ))}
              </select>
            ) : (
              driver?.full_name ?? '—'
            )}
          </dd>
        </div>
        {onAssignTruck && (
          <div>
            <dt className="text-ink-3">Auto</dt>
            <dd className="font-medium text-ink">
              {canAssign ? (
                <TruckPicker
                  value={order.truck_id}
                  onChange={(id) => onAssignTruck(id)}
                  includeIfNotActive={includeIfNotActive}
                />
              ) : (
                truckRef ? `${truckRef.rekisterinumero} — ${truckRef.merkki}` : '—'
              )}
            </dd>
          </div>
        )}
        {order.notes && (
          <div>
            <dt className="text-ink-3">Lisätiedot</dt>
            <dd className="text-ink">{order.notes}</dd>
          </div>
        )}
      </dl>

      {/* Kirjaus details */}
      {kirjaus && (
        <div className="mt-4 rounded-lg border border-canvas-border bg-canvas p-3">
          <h3 className="mb-2 text-sm font-semibold text-ink-2">Kirjaus</h3>
          <div className="space-y-1 text-sm">
            <div className="flex justify-between">
              <span className="text-ink-3">Koodi</span>
              <span className="font-medium text-ink">{kirjaus.koodi}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-3">Tyyppi</span>
              <span className="font-medium text-ink">{KIRJAUS_TYYPPI_LABELS[kirjaus.tyyppi]}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-3">Päivämäärä</span>
              <span className="font-medium text-ink">{formatDate(kirjaus.paivamaara)}</span>
            </div>
            {kirjaus.unit_price != null && (
              <div className="flex justify-between">
                <span className="text-ink-3">Hinta</span>
                <span className="whitespace-nowrap font-medium tabular-nums text-ink">{formatEuro(kirjaus.unit_price)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-ink-3">Tila</span>
              <span className={`font-medium ${kirjaus.approved ? 'text-success' : 'text-ink-2'}`}>
                {kirjaus.approved ? 'Hyväksytty' : 'Odottaa hyväksyntää'}
              </span>
            </div>
          </div>
        </div>
      )}

      <Button variant="ghost" onClick={onClose} className="mt-4 w-full">
        Sulje
      </Button>
    </Modal>
  )
}
