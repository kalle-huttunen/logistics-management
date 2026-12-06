import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '@/lib/supabase'
import type { Asiakkuus, AsiakkuusRouteRef, Profile } from '@/types/database'
import ErrorMessage from '@/components/ErrorMessage'
import Button from '@/components/Button'
import { fieldClass } from '@/components/FormField'
import Modal from '@/components/Modal'
import { logAction } from '@/lib/audit'

type RouteOption = Required<Pick<AsiakkuusRouteRef, 'id' | 'name' | 'pickup_address' | 'delivery_address'>>

const NO_ROUTES: RouteOption[] = []

export function AdminOrderForm({
  asiakkuudet,
  customers,
  adminId,
  onClose,
  onCreated,
}: {
  asiakkuudet: Asiakkuus[]
  customers: Profile[]
  adminId: string
  onClose: () => void
  onCreated: () => void
}) {
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [asiakkuusId, setAsiakkuusId] = useState<string>(asiakkuudet[0]?.id ?? '')
  const [customerId, setCustomerId] = useState<string>('')
  const [routesFor, setRoutesFor] = useState<{ asiakkuusId: string; routes: RouteOption[] } | null>(null)
  const [routeId, setRouteId] = useState<string>('')
  const routesLoading = asiakkuusId !== '' && routesFor?.asiakkuusId !== asiakkuusId
  const routes = routesFor?.asiakkuusId === asiakkuusId ? routesFor.routes : NO_ROUTES

  const today = new Date().toISOString().split('T')[0]
  const filteredCustomers = customers.filter((c) => c.asiakkuus_id === asiakkuusId)

  useEffect(() => {
    if (!asiakkuusId) return
    let cancelled = false
    supabase
      .from('asiakkuus_routes')
      .select<string, RouteOption>('id, name, pickup_address, delivery_address')
      .eq('asiakkuus_id', asiakkuusId)
      .eq('active', true)
      .order('name')
      .then(({ data }) => {
        if (cancelled) return
        setRoutesFor({ asiakkuusId, routes: data ?? [] })
      })
    return () => {
      cancelled = true
    }
  }, [asiakkuusId])

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!asiakkuusId) {
      setError('Valitse asiakkuus')
      return
    }
    if (!routeId) {
      setError('Valitse reitti')
      return
    }
    setSubmitting(true)
    setError(null)

    const form = new FormData(e.currentTarget)
    const effectiveCustomerId = customerId || filteredCustomers[0]?.id || adminId

    const { data, error: insertError } = await supabase
      .from('orders')
      .insert({
        customer_id: effectiveCustomerId,
        asiakkuus_id: asiakkuusId,
        asiakkuus_route_id: routeId,
        cargo_description: form.get('cargo_description') as string,
        requested_date: form.get('requested_date') as string,
        notes: (form.get('notes') as string) || null,
        status: 'tilattu',
      })
      .select('id')
      .single()

    if (insertError) {
      setError('Tilauksen luonti epäonnistui')
      console.error(insertError)
      setSubmitting(false)
      return
    }

    const asiakkuusName = asiakkuudet.find((a) => a.id === asiakkuusId)?.name
    const routeName = routes.find((r) => r.id === routeId)?.name
    logAction('create', 'order', data?.id, {
      asiakkuus_route_id: routeId,
      asiakkuus_route: routeName,
      cargo_description: form.get('cargo_description'),
      requested_date: form.get('requested_date'),
      asiakkuus_id: asiakkuusName ?? asiakkuusId,
    })
    onCreated()
  }

  return (
    <Modal open onClose={onClose} title="Uusi tilaus" size="md">
      {error && <ErrorMessage message={error} />}

      <form onSubmit={handleSubmit} className="space-y-3">
        <label className="block">
          <span className="mb-1 block text-small font-medium text-ink-2">Asiakkuus *</span>
          <select
            required
            value={asiakkuusId}
            onChange={(e) => {
              setAsiakkuusId(e.target.value)
              setCustomerId('')
              setRouteId('')
            }}
            className={fieldClass}
          >
            <option value="" disabled>Valitse asiakkuus…</option>
            {asiakkuudet.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-small font-medium text-ink-2">Tilaaja</span>
          <select
            value={customerId}
            onChange={(e) => setCustomerId(e.target.value)}
            className={fieldClass}
          >
            <option value="">
              {filteredCustomers.length === 0 ? 'Tilataan ylläpitäjänä' : 'Valitse tilaaja…'}
            </option>
            {filteredCustomers.map((c) => (
              <option key={c.id} value={c.id}>{c.full_name}</option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-small font-medium text-ink-2">Reitti *</span>
          {routesLoading ? (
            <p className="text-small text-ink-3">Ladataan reittejä…</p>
          ) : routes.length === 0 ? (
            <p className="text-small text-ink-3">
              Asiakkuudella ei ole aktiivisia reittejä. Lisää reitti Asiakkuudet-välilehdellä.
            </p>
          ) : (
            <select
              required
              value={routeId}
              onChange={(e) => setRouteId(e.target.value)}
              className={fieldClass}
            >
              <option value="" disabled>Valitse reitti…</option>
              {routes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}: {r.pickup_address} → {r.delivery_address}
                </option>
              ))}
            </select>
          )}
        </label>

        <label className="block">
          <span className="mb-1 block text-small font-medium text-ink-2">Rahdin kuvaus *</span>
          <input
            name="cargo_description"
            required
            placeholder="Esim. Soraa 20t"
            className={fieldClass}
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-small font-medium text-ink-2">Toivottu päivämäärä *</span>
          <input
            name="requested_date"
            type="date"
            required
            defaultValue={today}
            className={fieldClass}
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-small font-medium text-ink-2">Lisätiedot</span>
          <textarea
            name="notes"
            rows={2}
            placeholder="Vapaaehtoinen"
            className={fieldClass}
          />
        </label>

        <div className="flex gap-2">
          <Button type="submit" variant="primary" disabled={submitting} className="flex-1">
            {submitting ? 'Tallennetaan…' : 'Luo tilaus'}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Peruuta
          </Button>
        </div>
      </form>
    </Modal>
  )
}
