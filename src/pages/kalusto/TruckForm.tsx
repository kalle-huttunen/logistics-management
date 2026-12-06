import { useState, type FormEvent } from 'react'
import Modal from '@/components/Modal'
import ErrorMessage from '@/components/ErrorMessage'
import { FormField, fieldClass } from '@/components/FormField'
import { createTruck, updateTruck, type NewTruck, type TruckUpdate } from '@/lib/trucks'
import { logAction } from '@/lib/audit'
import type { Truck, TruckStatus } from '@/types/database'
import { TRUCK_STATUS_LABELS } from '@/types/database'
import Button from '@/components/Button'

interface TruckFormProps {
  existing: Truck | null
  onClose: () => void
  onSaved: () => void
}

// Map supabase save errors to Finnish user-facing messages. The raw English
// message is still logged via console.error at the call site for debugging.
function saveErrorMessage(raw: string | undefined): string {
  if (raw?.includes('trucks_rekisterinumero_key')) {
    return 'Tämä rekisterinumero on jo käytössä.'
  }
  return 'Tallennus epäonnistui.'
}

export default function TruckForm({ existing, onClose, onSaved }: TruckFormProps) {
  const [rekisterinumero, setRekisterinumero] = useState(existing?.rekisterinumero ?? '')
  const [merkki, setMerkki] = useState(existing?.merkki ?? '')
  const [malli, setMalli] = useState(existing?.malli ?? '')
  const [vuosi, setVuosi] = useState(existing?.vuosi != null ? String(existing.vuosi) : '')
  const [hyotykuorma, setHyotykuorma] = useState(
    existing?.hyotykuorma_kg != null ? String(existing.hyotykuorma_kg) : '',
  )
  const [status, setStatus] = useState<TruckStatus>(existing?.status ?? 'kaytossa')
  const [notes, setNotes] = useState(existing?.notes ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSaving(true)
    setError(null)

    const rek = rekisterinumero.trim().toUpperCase()
    const mer = merkki.trim()
    const mal = malli.trim() || null
    const not = notes.trim() || null
    const vu = vuosi.trim() === '' ? null : Number(vuosi)
    const hk = hyotykuorma.trim() === '' ? null : Number(hyotykuorma)

    if (!rek) {
      setError('Rekisterinumero on pakollinen.')
      setSaving(false)
      return
    }
    if (!mer) {
      setError('Merkki on pakollinen.')
      setSaving(false)
      return
    }
    if (vu != null && !Number.isFinite(vu)) {
      setError('Vuoden on oltava numero.')
      setSaving(false)
      return
    }
    if (hk != null && !Number.isFinite(hk)) {
      setError('Hyötykuorman on oltava numero.')
      setSaving(false)
      return
    }

    if (existing) {
      const patch: TruckUpdate = {
        rekisterinumero: rek,
        merkki: mer,
        malli: mal,
        vuosi: vu,
        hyotykuorma_kg: hk,
        status,
        notes: not,
      }
      const result = await updateTruck(existing.id, patch)
      if (!result.ok) {
        console.error(result.message)
        setError(saveErrorMessage(result.message))
        setSaving(false)
        return
      }
      const candidates: [keyof TruckUpdate, unknown, unknown][] = [
        ['rekisterinumero', existing.rekisterinumero, rek],
        ['merkki', existing.merkki, mer],
        ['malli', existing.malli, mal],
        ['vuosi', existing.vuosi, vu],
        ['hyotykuorma_kg', existing.hyotykuorma_kg, hk],
        ['status', existing.status, status],
        ['notes', existing.notes, not],
      ]
      const changed: string[] = []
      for (const [field, from, to] of candidates) {
        if ((from ?? null) !== (to ?? null)) changed.push(String(field))
      }
      if (changed.length > 0) {
        logAction('update', 'truck', existing.id, { changed })
      }
      if (existing.status !== status) {
        logAction('status_change', 'truck', existing.id, {
          from: existing.status,
          to: status,
        })
      }
      onSaved()
    } else {
      const input: NewTruck = {
        rekisterinumero: rek,
        merkki: mer,
        malli: mal,
        vuosi: vu,
        hyotykuorma_kg: hk,
        status,
        notes: not,
      }
      const result = await createTruck(input)
      if (!result.ok) {
        console.error(result.message)
        setError(saveErrorMessage(result.message))
        setSaving(false)
        return
      }
      logAction('create', 'truck', result.id, { rekisterinumero: rek })
      onSaved()
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={existing ? 'Muokkaa autoa' : 'Uusi auto'}
      size="md"
    >
      {error && <ErrorMessage message={error} />}

      <form onSubmit={handleSubmit} className="space-y-3">
        <FormField label="Rekisterinumero *">
          <input
            value={rekisterinumero}
            onChange={(e) => setRekisterinumero(e.target.value)}
            required
            autoComplete="off"
            spellCheck={false}
            autoCapitalize="characters"
            className={`${fieldClass} font-mono uppercase`}
            placeholder="ABC-123"
          />
        </FormField>

        <FormField label="Merkki *">
          <input
            value={merkki}
            onChange={(e) => setMerkki(e.target.value)}
            required
            autoComplete="off"
            className={fieldClass}
            placeholder="esim. Volvo"
          />
        </FormField>

        <FormField label="Malli">
          <input
            value={malli}
            onChange={(e) => setMalli(e.target.value)}
            autoComplete="off"
            className={fieldClass}
            placeholder="esim. FH16"
          />
        </FormField>

        <div className="grid grid-cols-2 gap-3">
          <FormField label="Vuosimalli">
            <input
              type="number"
              inputMode="numeric"
              value={vuosi}
              onChange={(e) => setVuosi(e.target.value)}
              min={1900}
              max={2100}
              step={1}
              className={fieldClass}
              placeholder="esim. 2020"
            />
          </FormField>

          <FormField label="Hyötykuorma (kg)">
            <input
              type="number"
              inputMode="numeric"
              value={hyotykuorma}
              onChange={(e) => setHyotykuorma(e.target.value)}
              min={0}
              step={1}
              className={fieldClass}
              placeholder="esim. 20000"
            />
          </FormField>
        </div>

        <FormField label="Tila *">
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as TruckStatus)}
            className={fieldClass}
          >
            {Object.entries(TRUCK_STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </FormField>

        <FormField label="Lisätiedot">
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            className={`${fieldClass} min-h-[88px]`}
            placeholder="Vapaamuotoiset muistiinpanot"
          />
        </FormField>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Peruuta
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? 'Tallennetaan…' : existing ? 'Tallenna' : 'Luo auto'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
