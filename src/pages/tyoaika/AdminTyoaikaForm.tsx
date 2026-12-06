import { useState, type FormEvent } from 'react'
import { supabase } from '@/lib/supabase'
import type { Profile } from '@/types/database'
import Modal from '@/components/Modal'
import ErrorMessage from '@/components/ErrorMessage'
import Button from '@/components/Button'
import { fieldClass } from '@/components/FormField'
import { logAction } from '@/lib/audit'

export function AdminTyoaikaForm({
  drivers,
  onClose,
  onSaved,
}: {
  drivers: Profile[]
  onClose: () => void
  onSaved: () => void
}) {
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const today = new Date().toISOString().split('T')[0]

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSubmitting(true)
    setError(null)

    const form = new FormData(e.currentTarget)
    const driverId = form.get('driver_id') as string

    const { data, error: insertError } = await supabase
      .from('tyoaikakirjaukset')
      .insert({
        driver_id: driverId,
        paivamaara: form.get('paivamaara') as string,
        start_time: form.get('start_time') as string,
        end_time: form.get('end_time') as string,
        break_minutes: parseInt(form.get('break_minutes') as string, 10) || 0,
        total_km: form.get('total_km') ? parseFloat(form.get('total_km') as string) : null,
        notes: (form.get('notes') as string) || null,
      })
      .select('id')
      .single()

    if (insertError) {
      setError('Tallennus epäonnistui')
      console.error(insertError)
      setSubmitting(false)
      return
    }

    logAction('create', 'tyoaika', data?.id, { driver_id: driverId })
    onSaved()
  }

  return (
    <Modal open onClose={onClose} title="Uusi työaikakirjaus" size="md">
      {error && <ErrorMessage message={error} />}

      <form onSubmit={handleSubmit} className="space-y-3">
        <label className="block">
          <span className="mb-1 block text-small font-medium text-ink-2">Kuljettaja *</span>
          <select
            name="driver_id"
            required
            defaultValue=""
            className={fieldClass}
          >
            <option value="" disabled>Valitse kuljettaja…</option>
            {drivers.map((d) => (
              <option key={d.id} value={d.id}>{d.full_name}</option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-small font-medium text-ink-2">Päivämäärä *</span>
          <input
            name="paivamaara"
            type="date"
            required
            defaultValue={today}
            className={fieldClass}
          />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="mb-1 block text-small font-medium text-ink-2">Aloitus *</span>
            <input
              name="start_time"
              type="time"
              required
              defaultValue="07:00"
              className={fieldClass}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-small font-medium text-ink-2">Lopetus *</span>
            <input
              name="end_time"
              type="time"
              required
              defaultValue="16:00"
              className={fieldClass}
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="mb-1 block text-small font-medium text-ink-2">Tauot (min)</span>
            <input
              name="break_minutes"
              type="number"
              inputMode="numeric"
              min="0"
              step="5"
              defaultValue={30}
              className={fieldClass}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-small font-medium text-ink-2">Kilometrit</span>
            <input
              name="total_km"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.1"
              placeholder="km"
              className={fieldClass}
            />
          </label>
        </div>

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
          <Button type="submit" disabled={submitting} className="flex-1">
            {submitting ? 'Tallennetaan…' : 'Kirjaa työaika'}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Peruuta
          </Button>
        </div>
      </form>
    </Modal>
  )
}
