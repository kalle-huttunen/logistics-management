import { useState, type FormEvent } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/use-auth'
import type { Kirjaus, KirjausTyyppi, Order } from '@/types/database'
import { KIRJAUS_TYYPPI_LABELS } from '@/types/database'
import ErrorMessage from '@/components/ErrorMessage'
import { FormField, fieldClass } from '@/components/FormField'
import { TruckPicker } from '@/components/TruckPicker'
import Button from '@/components/Button'
import StatusPill from '@/components/StatusPill'
import { logAction } from '@/lib/audit'
import { formatDate } from '@/lib/format'
import { lookupUnitPrice } from '@/lib/pricing'
import { createKirjaus } from '@/lib/kirjaukset'

export type DriverKirjausWithOrder = Omit<Kirjaus, 'order'> & {
  order?: {
    asiakkuus_route_id?: string
    asiakkuus_route: {
      name: string
      pickup_address: string
      delivery_address: string
    } | null
    customer?: { full_name: string } | null
  } | null
}

function DriverOdometerSummary({ odoStart, odoEnd }: { odoStart: string; odoEnd: string }) {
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

export function NewKirjausForm({
  order,
  onSaved,
}: {
  order: Order
  onSaved: () => void
}) {
  const { user } = useAuth()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [truckId, setTruckId] = useState<string | null>(order.truck_id ?? null)
  const [odoStart, setOdoStart] = useState<string>('')
  const [odoEnd, setOdoEnd] = useState<string>('')

  const today = new Date().toISOString().split('T')[0]
  const customer = order.customer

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
      orderId: order.id,
      driverId: user!.id,
      koodi,
      tyyppi,
      paivamaara,
      asiakkuusRouteId: order.asiakkuus_route_id,
      truckId,
      odometerStart: odoStart ? Number(odoStart) : null,
      odometerEnd: odoEnd ? Number(odoEnd) : null,
    })

    if (!result.ok) {
      setError(result.message)
      setSubmitting(false)
      return
    }

    onSaved()
  }

  return (
    <div className="rounded-[var(--radius-card)] border border-canvas-border bg-white p-4">
      <div className="mb-3">
        <div className="text-body font-semibold text-ink">
          {order.asiakkuus_route?.name ?? '-'}
        </div>
        <div className="text-label text-ink-3">
          {order.asiakkuus_route?.pickup_address ?? '-'} → {order.asiakkuus_route?.delivery_address ?? '-'}
        </div>
        <div className="mt-0.5 text-label text-ink-3">
          {order.cargo_description}
          {customer && ` • ${customer.full_name}`}
        </div>
      </div>

      {error && <ErrorMessage message={error} />}

      <form onSubmit={handleSubmit} className="space-y-3">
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
              order.truck
                ? {
                    id: order.truck.id ?? order.truck_id!,
                    rekisterinumero: order.truck.rekisterinumero,
                    merkki: order.truck.merkki,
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

        <DriverOdometerSummary odoStart={odoStart} odoEnd={odoEnd} />

        <Button
          type="submit"
          variant="primary"
          disabled={submitting}
          className="w-full"
        >
          {submitting ? 'Tallennetaan…' : 'Kirjaa keikka'}
        </Button>
      </form>
    </div>
  )
}

export function DriverKirjausCard({
  kirjaus,
  onUpdated,
}: {
  kirjaus: DriverKirjausWithOrder
  onUpdated: () => void
}) {
  const [editing, setEditing] = useState(false)

  if (editing && !kirjaus.approved) {
    return (
      <EditDriverKirjausForm
        kirjaus={kirjaus}
        onClose={() => setEditing(false)}
        onSaved={() => {
          setEditing(false)
          onUpdated()
        }}
      />
    )
  }

  const customer = kirjaus.order?.customer

  return (
    <div
      className={`rounded-[var(--radius-card)] border bg-white p-4 ${
        kirjaus.approved ? 'border-success/30' : 'border-canvas-border'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          {kirjaus.order && (
            <>
              <div className="text-body font-semibold text-ink">
                {kirjaus.order.asiakkuus_route?.name ?? '-'}
              </div>
              <div className="text-label text-ink-3">
                {kirjaus.order.asiakkuus_route?.pickup_address ?? '-'} → {kirjaus.order.asiakkuus_route?.delivery_address ?? '-'}
              </div>
            </>
          )}
          {customer && (
            <div className="mt-0.5 text-label text-ink-3">{customer.full_name}</div>
          )}
          <div className="mt-2 flex flex-wrap gap-x-3 text-small text-ink-2">
            <span className="font-medium">{kirjaus.koodi}</span>
            <span>{KIRJAUS_TYYPPI_LABELS[kirjaus.tyyppi]}</span>
            <span className="tabular-nums text-ink-3">{formatDate(kirjaus.paivamaara)}</span>
          </div>
        </div>
        <div className="flex flex-col items-end gap-1">
          {kirjaus.approved ? (
            <StatusPill tone="ok" label="Hyväksytty" />
          ) : (
            <StatusPill tone="warn" label="Odottaa" />
          )}
          {!kirjaus.approved && (
            <button
              onClick={() => setEditing(true)}
              className="inline-flex min-h-11 items-center rounded px-2 text-small font-medium text-brand-800 hover:text-brand-900 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-800"
            >
              Muokkaa
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

function EditDriverKirjausForm({
  kirjaus,
  onClose,
  onSaved,
}: {
  kirjaus: DriverKirjausWithOrder
  onClose: () => void
  onSaved: () => void
}) {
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

  return (
    <div className="rounded-[var(--radius-card)] border border-brand-300 bg-white p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-semibold text-ink">Muokkaa kirjausta</h3>
        <Button variant="ghost" onClick={onClose}>
          Peruuta
        </Button>
      </div>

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
            includeIfNotActive={
              kirjaus.truck
                ? {
                    id: kirjaus.truck.id ?? kirjaus.truck_id!,
                    rekisterinumero: kirjaus.truck.rekisterinumero,
                    merkki: kirjaus.truck.merkki,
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

        <DriverOdometerSummary odoStart={odoStart} odoEnd={odoEnd} />

        <Button
          type="submit"
          variant="primary"
          disabled={submitting}
          className="w-full"
        >
          {submitting ? 'Tallennetaan…' : 'Tallenna'}
        </Button>
      </form>
    </div>
  )
}
