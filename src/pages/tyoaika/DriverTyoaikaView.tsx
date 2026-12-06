import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Plus, Clock } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/use-auth'
import type { Tyoaikakirjaus } from '@/types/database'
import LoadingSpinner from '@/components/LoadingSpinner'
import ErrorMessage from '@/components/ErrorMessage'
import PageHeader from '@/components/PageHeader'
import Modal from '@/components/Modal'
import Button from '@/components/Button'
import StatusPill from '@/components/StatusPill'
import { fieldClass } from '@/components/FormField'
import EmptyState from '@/components/EmptyState'
import { formatDate, formatKm } from '@/lib/format'
import { formatWorkHours } from '@/lib/tyoaika'

export default function DriverTyoaikaView() {
  const { user } = useAuth()
  const [entries, setEntries] = useState<Tyoaikakirjaus[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)

  const fetchEntries = useCallback(async () => {
    setLoading(true)
    setError(null)

    const { data, error } = await supabase
      .from('tyoaikakirjaukset')
      .select('*')
      .eq('driver_id', user!.id)
      .order('paivamaara', { ascending: false })
      .limit(50)

    if (error) {
      setError('Työaikakirjausten haku epäonnistui')
      console.error(error)
    } else {
      setEntries(data as Tyoaikakirjaus[])
    }
    setLoading(false)
  }, [user])

  useEffect(() => {
    Promise.resolve().then(fetchEntries)
  }, [fetchEntries])

  const pendingCount = entries.filter((e) => !e.approved).length

  return (
    <div>
      <PageHeader
        title="Työaikakirjaus"
        subtitle={
          loading
            ? undefined
            : pendingCount > 0
              ? `${entries.length} kirjausta · ${pendingCount} odottaa hyväksyntää`
              : `${entries.length} kirjausta`
        }
        actions={
          <Button onClick={() => setShowForm(true)}>
            <Plus size={16} aria-hidden="true" />
            Uusi kirjaus
          </Button>
        }
      />

      {showForm && (
        <TyoaikaForm
          onClose={() => setShowForm(false)}
          onSaved={() => {
            setShowForm(false)
            fetchEntries()
          }}
        />
      )}

      {loading && <LoadingSpinner />}
      {error && <ErrorMessage message={error} onRetry={fetchEntries} />}

      {!loading && !error && entries.length === 0 && (
        <EmptyState
          title="Ei työaikakirjauksia vielä."
          hint="Kirjaa työpäivän alku, loppu ja tauot, niin ne näkyvät tässä."
          action={
            <Button onClick={() => setShowForm(true)}>
              <Plus size={16} aria-hidden="true" />
              Kirjaa ensimmäinen työpäivä
            </Button>
          }
        />
      )}

      <div className="space-y-2">
        {entries.map((entry) => (
          <TyoaikaCard key={entry.id} entry={entry} onUpdated={fetchEntries} />
        ))}
      </div>
    </div>
  )
}

function TyoaikaForm({
  onClose,
  onSaved,
  existing,
}: {
  onClose: () => void
  onSaved: () => void
  existing?: Tyoaikakirjaus
}) {
  const { user } = useAuth()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const today = new Date().toISOString().split('T')[0]

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSubmitting(true)
    setError(null)

    const form = new FormData(e.currentTarget)
    const payload = {
      driver_id: user!.id,
      paivamaara: form.get('paivamaara') as string,
      start_time: form.get('start_time') as string,
      end_time: form.get('end_time') as string,
      break_minutes: parseInt(form.get('break_minutes') as string) || 0,
      total_km: form.get('total_km')
        ? parseFloat(form.get('total_km') as string)
        : null,
      notes: (form.get('notes') as string) || null,
    }

    let result
    if (existing) {
      result = await supabase
        .from('tyoaikakirjaukset')
        .update(payload)
        .eq('id', existing.id)
    } else {
      result = await supabase.from('tyoaikakirjaukset').insert(payload)
    }

    if (result.error) {
      setError('Tallennus epäonnistui')
      console.error(result.error)
      setSubmitting(false)
    } else {
      onSaved()
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={existing ? 'Muokkaa kirjausta' : 'Uusi työaikakirjaus'}
      size="default"
    >
      {error && <ErrorMessage message={error} />}

      <form onSubmit={handleSubmit} className="space-y-3">
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-ink-2">Päivämäärä *</span>
          <input
            name="paivamaara"
            type="date"
            required
            defaultValue={existing?.paivamaara ?? today}
            className={fieldClass}
          />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-ink-2">Aloitus *</span>
            <input
              name="start_time"
              type="time"
              required
              defaultValue={existing?.start_time ?? '07:00'}
              className={fieldClass}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-ink-2">Lopetus *</span>
            <input
              name="end_time"
              type="time"
              required
              defaultValue={existing?.end_time ?? '16:00'}
              className={fieldClass}
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-ink-2">Tauot (min)</span>
            <input
              name="break_minutes"
              type="number"
              inputMode="numeric"
              min="0"
              step="5"
              defaultValue={existing?.break_minutes ?? 30}
              className={fieldClass}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-ink-2">Kilometrit</span>
            <input
              name="total_km"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.1"
              defaultValue={existing?.total_km?.toString() ?? ''}
              placeholder="km"
              className={fieldClass}
            />
          </label>
        </div>

        <label className="block">
          <span className="mb-1 block text-sm font-medium text-ink-2">Lisätiedot</span>
          <textarea
            name="notes"
            rows={2}
            defaultValue={existing?.notes ?? ''}
            placeholder="Vapaaehtoinen"
            className={fieldClass}
          />
        </label>

        <Button type="submit" disabled={submitting} className="w-full">
          {submitting
            ? 'Tallennetaan…'
            : existing
              ? 'Tallenna'
              : 'Kirjaa työaika'}
        </Button>
      </form>
    </Modal>
  )
}

function TyoaikaCard({
  entry,
  onUpdated,
}: {
  entry: Tyoaikakirjaus
  onUpdated: () => void
}) {
  const [editing, setEditing] = useState(false)

  if (editing && !entry.approved) {
    return (
      <TyoaikaForm
        existing={entry}
        onClose={() => setEditing(false)}
        onSaved={() => {
          setEditing(false)
          onUpdated()
        }}
      />
    )
  }

  return (
    <div
      className={`rounded-lg border bg-white p-4 ${
        entry.approved ? 'border-success/30' : 'border-canvas-border'
      }`}
    >
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-2 text-sm font-medium text-ink">
            <Clock size={14} className="text-ink-3" />
            {formatDate(entry.paivamaara)}
          </div>
          <div className="mt-1 flex flex-wrap gap-x-3 text-sm text-ink-2">
            <span>
              {entry.start_time.slice(0, 5)} – {entry.end_time.slice(0, 5)}
            </span>
            <span className="font-medium">
              {formatWorkHours(
                entry.start_time,
                entry.end_time,
                entry.break_minutes
              )}
            </span>
            {entry.break_minutes > 0 && (
              <span className="text-ink-3">
                tauko {entry.break_minutes} min
              </span>
            )}
          </div>
          {entry.total_km != null && (
            <div className="mt-0.5 text-xs tabular-nums text-ink-3">
              {formatKm(entry.total_km)}
            </div>
          )}
          {entry.notes && (
            <div className="mt-1 text-xs text-ink-3 italic">
              {entry.notes}
            </div>
          )}
        </div>
        <div className="flex flex-col items-end gap-1">
          {entry.approved ? (
            <StatusPill tone="ok" label="Hyväksytty" />
          ) : (
            <StatusPill tone="warn" label="Odottaa" />
          )}
          {!entry.approved && (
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
