import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '@/lib/supabase'
import { logAction } from '@/lib/audit'
import type { AsiakkuusRoute, KirjausTyyppi } from '@/types/database'
import { KIRJAUS_TYYPPI_LABELS } from '@/types/database'
import Modal from '@/components/Modal'
import Button from '@/components/Button'
import ErrorMessage from '@/components/ErrorMessage'
import { fieldClass } from '@/components/FormField'

interface RouteFormProps {
  asiakkuusId: string
  existing: AsiakkuusRoute | null
  onClose: () => void
  onSaved: () => void
}

export default function RouteForm({
  asiakkuusId,
  existing,
  onClose,
  onSaved,
}: RouteFormProps) {
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [prices, setPrices] = useState<Record<KirjausTyyppi, string>>({
    tonni: '',
    kuutio: '',
    keikka: '',
  })

  useEffect(() => {
    if (!existing) return
    supabase
      .from('asiakkuus_route_prices')
      .select('tyyppi, unit_price')
      .eq('asiakkuus_route_id', existing.id)
      .then(({ data }) => {
        if (!data) return
        const next: Record<KirjausTyyppi, string> = {
          tonni: '',
          kuutio: '',
          keikka: '',
        }
        for (const p of data as { tyyppi: KirjausTyyppi; unit_price: number }[]) {
          next[p.tyyppi] = p.unit_price.toFixed(2)
        }
        setPrices(next)
      })
  }, [existing])

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    const form = new FormData(e.currentTarget)

    const payload = {
      asiakkuus_id: asiakkuusId,
      name: form.get('name') as string,
      pickup_address: form.get('pickup_address') as string,
      delivery_address: form.get('delivery_address') as string,
      notes: ((form.get('notes') as string) || '').trim() || null,
    }

    let routeId: string
    if (existing) {
      const { error: e1 } = await supabase
        .from('asiakkuus_routes')
        .update(payload)
        .eq('id', existing.id)
      if (e1) {
        setError('Tallennus epäonnistui')
        setSubmitting(false)
        return
      }
      routeId = existing.id
      logAction('update', 'asiakkuus_route', routeId)
    } else {
      const { data, error: e1 } = await supabase
        .from('asiakkuus_routes')
        .insert(payload)
        .select('id')
        .single()
      if (e1 || !data) {
        setError('Tallennus epäonnistui')
        setSubmitting(false)
        return
      }
      routeId = (data as { id: string }).id
      logAction('create', 'asiakkuus_route', routeId)
    }

    // Upsert prices in parallel: non-empty input becomes a row, empty deletes it.
    const priceResults = await Promise.all(
      (['tonni', 'kuutio', 'keikka'] as KirjausTyyppi[]).map(async (tyyppi) => {
        const raw = prices[tyyppi].trim()
        if (raw === '') {
          const { error: delError } = await supabase
            .from('asiakkuus_route_prices')
            .delete()
            .eq('asiakkuus_route_id', routeId)
            .eq('tyyppi', tyyppi)
          return delError
        }
        const value = Number(raw.replace(',', '.'))
        if (!Number.isFinite(value) || value < 0) return null
        const { error: upError } = await supabase
          .from('asiakkuus_route_prices')
          .upsert(
            { asiakkuus_route_id: routeId, tyyppi, unit_price: value },
            { onConflict: 'asiakkuus_route_id,tyyppi' },
          )
        return upError
      }),
    )

    const priceError = priceResults.find((err) => err !== null)
    if (priceError) {
      console.error('Route price save failed:', priceError)
      setError('Reitin hintojen tallennus epäonnistui')
      setSubmitting(false)
      return
    }

    onSaved()
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={existing ? 'Muokkaa reittiä' : 'Uusi reitti'}
      size="default"
    >
      {error && <ErrorMessage message={error} />}
      <form onSubmit={handleSubmit} className="space-y-3">
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-ink-2">Nimi *</span>
          <input
            name="name"
            required
            defaultValue={existing?.name ?? ''}
            className={fieldClass}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-ink-2">Nouto *</span>
          <input
            name="pickup_address"
            required
            defaultValue={existing?.pickup_address ?? ''}
            className={fieldClass}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-ink-2">Toimitus *</span>
          <input
            name="delivery_address"
            required
            defaultValue={existing?.delivery_address ?? ''}
            className={fieldClass}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-ink-2">Lisätiedot</span>
          <textarea
            name="notes"
            rows={2}
            defaultValue={existing?.notes ?? ''}
            className={fieldClass}
          />
        </label>
        <fieldset className="rounded-lg border border-canvas-border p-3">
          <legend className="px-1 text-xs font-medium text-ink-2">Hinnat (€)</legend>
          {(['tonni', 'kuutio', 'keikka'] as KirjausTyyppi[]).map((t) => (
            <label key={t} className="mb-2 flex items-center gap-3 last:mb-0">
              <span className="w-20 text-sm text-ink-2">
                {KIRJAUS_TYYPPI_LABELS[t]}
              </span>
              <input
                type="text"
                inputMode="decimal"
                value={prices[t]}
                onChange={(e) =>
                  setPrices((p) => ({ ...p, [t]: e.target.value }))
                }
                placeholder="—"
                className={fieldClass}
              />
            </label>
          ))}
        </fieldset>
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
