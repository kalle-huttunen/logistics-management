import { useState, type FormEvent } from 'react'
import { supabase } from '@/lib/supabase'
import type {
  AsiakkuusRouteRef,
  Kirjaus,
  KirjausTyyppi,
  Profile,
  ProfileRef,
  TruckRef,
} from '@/types/database'
import { KIRJAUS_TYYPPI_LABELS } from '@/types/database'
import Modal from '@/components/Modal'
import ErrorMessage from '@/components/ErrorMessage'
import Button from '@/components/Button'
import { FormField, fieldClass } from '@/components/FormField'
import { TruckPicker } from '@/components/TruckPicker'
import { createKirjaus } from '@/lib/kirjaukset'
import { lookupUnitPrice } from '@/lib/pricing'
import { logAction } from '@/lib/audit'
import { formatDate } from '@/lib/format'

export interface EligibleOrderRef {
  id: string
  code: string
  requested_date: string
  driver_id: string | null
  truck_id: string | null
  asiakkuus_route_id: string
  asiakkuus_route?: AsiakkuusRouteRef
  driver?: ProfileRef
  truck?: TruckRef
}

function OdometerSummary({ odoStart, odoEnd }: { odoStart: string; odoEnd: string }) {
  const a = odoStart ? Number(odoStart) : NaN
  const b = odoEnd ? Number(odoEnd) : NaN
  if (Number.isFinite(a) && Number.isFinite(b) && b >= a) {
    return (
      <p className="text-small text-ink-2">
        Ajetut kilometrit: {(b - a).toLocaleString('fi-FI')}
      </p>
    )
  }
  if (Number.isFinite(a) && Number.isFinite(b) && b < a) {
    return (
      <p className="text-small text-danger">
        Mittarilukema lopussa ei voi olla pienempi kuin alussa.
      </p>
    )
  }
  return null
}

export function AdminKirjausForm({
  orders,
  drivers,
  onClose,
  onCreated,
}: {
  orders: EligibleOrderRef[]
  drivers: Profile[]
  onClose: () => void
  onCreated: () => void
}) {
  const today = new Date().toISOString().split('T')[0]
  const initialOrder = orders[0]
  const [orderId, setOrderId] = useState<string>(initialOrder?.id ?? '')
  const [driverId, setDriverId] = useState<string>(initialOrder?.driver_id ?? '')
  const [truckId, setTruckId] = useState<string | null>(initialOrder?.truck_id ?? null)
  const [odoStart, setOdoStart] = useState<string>('')
  const [odoEnd, setOdoEnd] = useState<string>('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const selectedOrder = orders.find((o) => o.id === orderId)

  function handleOrderChange(id: string) {
    setOrderId(id)
    const order = orders.find((o) => o.id === id)
    if (order?.driver_id) setDriverId(order.driver_id)
    setTruckId(order?.truck_id ?? null)
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSubmitting(true)
    setError(null)

    const form = new FormData(e.currentTarget)
    const tyyppi = form.get('tyyppi') as KirjausTyyppi
    const koodi = form.get('koodi') as string
    const paivamaara = form.get('paivamaara') as string

    if (odoStart && odoEnd && Number(odoEnd) < Number(odoStart)) {
      setError('Mittarilukema lopussa ei voi olla pienempi kuin alussa.')
      setSubmitting(false)
      return
    }

    const result = await createKirjaus({
      orderId,
      driverId,
      koodi,
      tyyppi,
      paivamaara,
      asiakkuusRouteId: selectedOrder!.asiakkuus_route_id,
      truckId,
      odometerStart: odoStart ? Number(odoStart) : null,
      odometerEnd: odoEnd ? Number(odoEnd) : null,
    })

    if (!result.ok) {
      setError(result.message)
      setSubmitting(false)
      return
    }

    onCreated()
  }

  return (
    <Modal open onClose={onClose} title="Uusi kirjaus" size="md">
      {error && <ErrorMessage message={error} />}

      <form onSubmit={handleSubmit} className="space-y-3">
        <FormField label="Keikka *">
          <select
            required
            value={orderId}
            onChange={(e) => handleOrderChange(e.target.value)}
            className={fieldClass}
          >
            {orders.map((o) => (
              <option key={o.id} value={o.id}>
                {formatDate(o.requested_date)} • {o.asiakkuus_route?.name ?? '-'} ({o.asiakkuus_route?.pickup_address ?? '-'} → {o.asiakkuus_route?.delivery_address ?? '-'})
                {o.driver?.full_name && ` (${o.driver.full_name})`}
              </option>
            ))}
          </select>
        </FormField>

        <FormField label="Kuski *">
          <select
            required
            value={driverId}
            onChange={(e) => setDriverId(e.target.value)}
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
        </FormField>

        <FormField label="Koodi *">
          <input
            name="koodi"
            required
            placeholder="Esim. SR091823091"
            className={fieldClass}
          />
        </FormField>

        <FormField label="Tyyppi *">
          <select name="tyyppi" required defaultValue="" className={fieldClass}>
            <option value="" disabled>
              Valitse tyyppi…
            </option>
            {Object.entries(KIRJAUS_TYYPPI_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </FormField>

        <FormField label="Päivämäärä *">
          <input
            name="paivamaara"
            type="date"
            required
            defaultValue={today}
            className={fieldClass}
          />
        </FormField>

        <FormField label="Auto">
          <TruckPicker
            value={truckId}
            onChange={setTruckId}
            includeIfNotActive={
              selectedOrder?.truck
                ? {
                    id: selectedOrder.truck.id ?? selectedOrder.truck_id!,
                    rekisterinumero: selectedOrder.truck.rekisterinumero,
                    merkki: selectedOrder.truck.merkki,
                  }
                : null
            }
          />
        </FormField>

        <div className="grid grid-cols-2 gap-3">
          <FormField label="Mittarilukema alussa">
            <input
              type="number"
              inputMode="numeric"
              value={odoStart}
              onChange={(e) => setOdoStart(e.target.value)}
              min={0}
              step={1}
              className={fieldClass}
            />
          </FormField>
          <FormField label="Mittarilukema lopussa">
            <input
              type="number"
              inputMode="numeric"
              value={odoEnd}
              onChange={(e) => setOdoEnd(e.target.value)}
              min={0}
              step={1}
              className={fieldClass}
            />
          </FormField>
        </div>

        <OdometerSummary odoStart={odoStart} odoEnd={odoEnd} />

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>
            Peruuta
          </Button>
          <Button type="submit" variant="primary" disabled={submitting}>
            {submitting ? 'Tallennetaan…' : 'Tallenna kirjaus'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

export function EditKirjausModal({
  kirjaus,
  onClose,
  onSaved,
}: {
  kirjaus: Kirjaus
  onClose: () => void
  onSaved: () => void
}) {
  const order = kirjaus.order
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [truckId, setTruckId] = useState<string | null>(kirjaus.truck_id ?? null)
  const [odoStart, setOdoStart] = useState<string>(
    kirjaus.odometer_start?.toString() ?? '',
  )
  const [odoEnd, setOdoEnd] = useState<string>(
    kirjaus.odometer_end?.toString() ?? '',
  )

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSubmitting(true)
    setError(null)

    const form = new FormData(e.currentTarget)
    const tyyppi = form.get('tyyppi') as KirjausTyyppi
    const koodi = form.get('koodi') as string
    const paivamaara = form.get('paivamaara') as string

    if (odoStart && odoEnd && Number(odoEnd) < Number(odoStart)) {
      setError('Mittarilukema lopussa ei voi olla pienempi kuin alussa.')
      setSubmitting(false)
      return
    }

    let unitPrice = kirjaus.unit_price
    let totalPrice = kirjaus.total_price
    if (tyyppi !== kirjaus.tyyppi) {
      const routeId = kirjaus.order?.asiakkuus_route_id
      if (routeId) {
        unitPrice = await lookupUnitPrice(routeId, tyyppi)
        totalPrice = unitPrice
      }
    }

    const update = {
      koodi,
      tyyppi,
      paivamaara,
      unit_price: unitPrice,
      total_price: totalPrice,
      truck_id: truckId,
      odometer_start: odoStart ? Number(odoStart) : null,
      odometer_end: odoEnd ? Number(odoEnd) : null,
    }

    const { error: updateError } = await supabase
      .from('kirjaukset')
      .update(update)
      .eq('id', kirjaus.id)

    if (updateError) {
      setError('Muokkaus epäonnistui')
      console.error(updateError)
      setSubmitting(false)
      return
    }

    logAction('update', 'kirjaus', kirjaus.id, {
      koodi,
      tyyppi,
      paivamaara,
      truck_id: truckId,
      odometer_start: odoStart ? Number(odoStart) : null,
      odometer_end: odoEnd ? Number(odoEnd) : null,
    })
    onSaved()
  }

  const plannedTruckForPicker = order?.truck
    ? {
        id: order.truck.id ?? order.truck_id!,
        rekisterinumero: order.truck.rekisterinumero,
        merkki: order.truck.merkki,
      }
    : kirjaus.truck
      ? {
          id: kirjaus.truck.id ?? kirjaus.truck_id!,
          rekisterinumero: kirjaus.truck.rekisterinumero,
          merkki: kirjaus.truck.merkki,
        }
      : null

  return (
    <Modal open onClose={onClose} title="Muokkaa kirjausta" size="md">
      {error && <ErrorMessage message={error} />}

      <form onSubmit={handleSubmit} className="space-y-3">
        <FormField label="Koodi *">
          <input
            name="koodi"
            required
            defaultValue={kirjaus.koodi}
            className={fieldClass}
          />
        </FormField>

        <FormField label="Tyyppi *">
          <select
            name="tyyppi"
            required
            defaultValue={kirjaus.tyyppi}
            className={fieldClass}
          >
            {Object.entries(KIRJAUS_TYYPPI_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </FormField>

        <FormField label="Päivämäärä *">
          <input
            name="paivamaara"
            type="date"
            required
            defaultValue={kirjaus.paivamaara}
            className={fieldClass}
          />
        </FormField>

        <FormField label="Auto">
          <TruckPicker
            value={truckId}
            onChange={setTruckId}
            includeIfNotActive={plannedTruckForPicker}
          />
        </FormField>
        {order?.truck && order.truck_id && truckId !== order.truck_id && (
          <p className="-mt-2 text-label text-ink-3">
            (suunniteltu: {order.truck.rekisterinumero})
          </p>
        )}

        <div className="grid grid-cols-2 gap-3">
          <FormField label="Mittarilukema alussa">
            <input
              type="number"
              inputMode="numeric"
              value={odoStart}
              onChange={(e) => setOdoStart(e.target.value)}
              min={0}
              step={1}
              className={fieldClass}
            />
          </FormField>
          <FormField label="Mittarilukema lopussa">
            <input
              type="number"
              inputMode="numeric"
              value={odoEnd}
              onChange={(e) => setOdoEnd(e.target.value)}
              min={0}
              step={1}
              className={fieldClass}
            />
          </FormField>
        </div>

        <OdometerSummary odoStart={odoStart} odoEnd={odoEnd} />

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>
            Peruuta
          </Button>
          <Button type="submit" variant="primary" disabled={submitting}>
            {submitting ? 'Tallennetaan…' : 'Tallenna'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
