import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Pencil, RefreshCw, Check, Eye, Building2 } from 'lucide-react'
import Modal from '@/components/Modal'
import Button from '@/components/Button'
import { fieldClass } from '@/components/FormField'
import { supabase } from '@/lib/supabase'
import { syncCustomerToFennoa } from '@/lib/fennoa'
import { logAction } from '@/lib/audit'
import type { Asiakkuus } from '@/types/database'
import LoadingSpinner from '@/components/LoadingSpinner'
import ErrorMessage from '@/components/ErrorMessage'
import PageHeader from '@/components/PageHeader'
import EmptyState from '@/components/EmptyState'
import { useToast } from '@/lib/use-toast'

type Counts = { users: number; orders: number }

export default function AsiakkuudetPage() {
  const [asiakkuudet, setAsiakkuudet] = useState<Asiakkuus[]>([])
  const [counts, setCounts] = useState<Map<string, Counts>>(new Map())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<Asiakkuus | null>(null)

  const fetchAsiakkuudet = useCallback(async () => {
    setLoading(true)
    setError(null)

    const [asiakkuudetRes, profilesRes, ordersRes] = await Promise.all([
      supabase.from('asiakkuudet').select('*').order('name'),
      supabase
        .from('profiles')
        .select('asiakkuus_id')
        .not('asiakkuus_id', 'is', null),
      supabase
        .from('orders')
        .select('asiakkuus_id')
        .not('asiakkuus_id', 'is', null)
        .is('deleted_at', null),
    ])

    if (asiakkuudetRes.error) {
      setError('Asiakkuuksien haku epäonnistui')
      console.error(asiakkuudetRes.error)
      setLoading(false)
      return
    }

    setAsiakkuudet(asiakkuudetRes.data as Asiakkuus[])

    const next = new Map<string, Counts>()
    for (const p of (profilesRes.data ?? []) as { asiakkuus_id: string }[]) {
      const c = next.get(p.asiakkuus_id) ?? { users: 0, orders: 0 }
      c.users += 1
      next.set(p.asiakkuus_id, c)
    }
    for (const o of (ordersRes.data ?? []) as { asiakkuus_id: string }[]) {
      const c = next.get(o.asiakkuus_id) ?? { users: 0, orders: 0 }
      c.orders += 1
      next.set(o.asiakkuus_id, c)
    }
    setCounts(next)
    setLoading(false)
  }, [])

  useEffect(() => {
    Promise.resolve().then(fetchAsiakkuudet)
  }, [fetchAsiakkuudet])

  return (
    <div>
      <PageHeader
        title="Asiakkuudet"
        subtitle={`${asiakkuudet.length} ${asiakkuudet.length === 1 ? 'asiakkuus' : 'asiakkuutta'}`}
        actions={
          <Button onClick={() => { setEditing(null); setShowForm(true) }}>
            <Plus size={16} aria-hidden="true" />
            Uusi asiakkuus
          </Button>
        }
      />

      {(showForm || editing) && (
        <AsiakkuusForm
          existing={editing}
          onClose={() => { setShowForm(false); setEditing(null) }}
          onSaved={() => {
            setShowForm(false)
            setEditing(null)
            fetchAsiakkuudet()
          }}
        />
      )}

      {loading && <LoadingSpinner />}
      {error && <ErrorMessage message={error} onRetry={fetchAsiakkuudet} />}

      {!loading && !error && asiakkuudet.length === 0 && (
        <EmptyState
          title="Ei asiakkuuksia vielä."
          hint="Asiakkuus kokoaa yrityksen reitit, hinnat ja käyttäjät."
          action={
            <Button onClick={() => { setEditing(null); setShowForm(true) }}>
              <Plus size={16} aria-hidden="true" />
              Luo ensimmäinen asiakkuus
            </Button>
          }
        />
      )}

      {!loading && !error && asiakkuudet.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-canvas-border bg-white">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-canvas-border bg-canvas">
                <th className="px-4 py-2.5 text-small font-display font-semibold text-ink-3">Yritys</th>
                <th className="px-4 py-2.5 text-small font-display font-semibold text-ink-3">Y-tunnus</th>
                <th className="px-4 py-2.5 text-right text-small font-display font-semibold text-ink-3">Käyttäjät</th>
                <th className="px-4 py-2.5 text-right text-small font-display font-semibold text-ink-3">Tilaukset</th>
                <th className="px-4 py-2.5"></th>
              </tr>
            </thead>
            <tbody>
              {asiakkuudet.map((a) => {
                const c = counts.get(a.id) ?? { users: 0, orders: 0 }
                return (
                  <AsiakkuusRow
                    key={a.id}
                    asiakkuus={a}
                    counts={c}
                    onEdit={() => setEditing(a)}
                    onSynced={fetchAsiakkuudet}
                  />
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function AsiakkuusRow({
  asiakkuus: a,
  counts,
  onEdit,
  onSynced,
}: {
  asiakkuus: Asiakkuus
  counts: Counts
  onEdit: () => void
  onSynced: () => void
}) {
  const detailHref = `/asiakkuudet/${a.id}`
  return (
    <tr
      className={`border-b border-canvas-border last:border-b-0 hover:bg-canvas ${
        a.active ? '' : 'opacity-50'
      }`}
    >
      <td className="px-4 py-3">
        <Link
          to={detailHref}
          className="flex min-h-11 items-center gap-2.5 rounded text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-800"
          aria-label={`Näytä asiakkuuden ${a.name} tiedot`}
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-canvas text-ink-2">
            <Building2 size={16} aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block truncate font-medium text-ink">
              {a.name}
              {!a.active && (
                <span className="ml-2 text-xs text-danger">Ei käytössä</span>
              )}
            </span>
            {a.fennoa_customer_no && (
              <span className="mt-0.5 flex items-center gap-1 text-xs text-success">
                <Check size={11} aria-hidden="true" />
                Fennoa #{a.fennoa_customer_no}
              </span>
            )}
          </span>
        </Link>
      </td>
      <td className="px-4 py-3 font-mono text-sm text-ink-2">
        {a.y_tunnus ?? <span className="text-ink-3">—</span>}
      </td>
      <td className="px-4 py-3 text-right tabular-nums text-ink-2">{counts.users}</td>
      <td className="px-4 py-3 text-right tabular-nums text-ink-2">{counts.orders}</td>
      <td className="px-4 py-3">
        <div className="flex items-center justify-end gap-1">
          <FennoaSyncButton asiakkuus={a} onSynced={onSynced} />
          <Link
            to={detailHref}
            className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-button)] text-ink-3 transition-colors duration-150 hover:bg-canvas hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-800 lg:pointer-fine:h-8 lg:pointer-fine:w-8"
            title="Näytä asiakkuuden tiedot"
            aria-label={`Näytä asiakkuuden ${a.name} tiedot`}
          >
            <Eye size={16} aria-hidden="true" />
          </Link>
          <Button
            variant="quiet"
            onClick={onEdit}
            title="Muokkaa"
            aria-label={`Muokkaa asiakkuutta ${a.name}`}
          >
            <Pencil size={16} aria-hidden="true" />
          </Button>
        </div>
      </td>
    </tr>
  )
}

function AsiakkuusForm({
  existing,
  onClose,
  onSaved,
}: {
  existing: Asiakkuus | null
  onClose: () => void
  onSaved: () => void
}) {
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSubmitting(true)
    setError(null)

    const form = new FormData(e.currentTarget)
    const payload = {
      name: form.get('name') as string,
      y_tunnus: (form.get('y_tunnus') as string) || null,
      address: (form.get('address') as string) || null,
      contact_email: (form.get('contact_email') as string) || null,
      contact_phone: (form.get('contact_phone') as string) || null,
      notes: (form.get('notes') as string) || null,
      km_rate: form.get('km_rate') ? parseFloat(form.get('km_rate') as string) : null,
      pricing_notes: (form.get('pricing_notes') as string) || null,
      active: form.get('active') !== 'false',
    }

    let result

    if (existing) {
      result = await supabase
        .from('asiakkuudet')
        .update(payload)
        .eq('id', existing.id)
    } else {
      result = await supabase.from('asiakkuudet').insert(payload)
    }

    if (result.error) {
      setError('Tallennus epäonnistui')
      console.error(result.error)
      setSubmitting(false)
    } else {
      logAction(existing ? 'update' : 'create', 'asiakkuus', existing?.id, { name: payload.name })
      onSaved()
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={existing ? 'Muokkaa asiakkuutta' : 'Uusi asiakkuus'}
      size="default"
    >
      {error && <ErrorMessage message={error} />}

      <form onSubmit={handleSubmit} className="space-y-3">
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-ink-2">Nimi *</span>
          <input
            name="name"
            required
            autoComplete="organization"
            defaultValue={existing?.name ?? ''}
            className={fieldClass}
            placeholder="Yrityksen nimi"
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-sm font-medium text-ink-2">Y-tunnus</span>
          <input
            name="y_tunnus"
            defaultValue={existing?.y_tunnus ?? ''}
            spellCheck={false}
            className={`${fieldClass} font-mono`}
            placeholder="1234567-8"
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-sm font-medium text-ink-2">Osoite</span>
          <input
            name="address"
            autoComplete="street-address"
            defaultValue={existing?.address ?? ''}
            className={fieldClass}
          />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-ink-2">Sähköposti</span>
            <input
              name="contact_email"
              type="email"
              inputMode="email"
              autoComplete="email"
              spellCheck={false}
              autoCapitalize="none"
              defaultValue={existing?.contact_email ?? ''}
              className={fieldClass}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-ink-2">Puhelin</span>
            <input
              name="contact_phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              defaultValue={existing?.contact_phone ?? ''}
              className={fieldClass}
            />
          </label>
        </div>

        <label className="block">
          <span className="mb-1 block text-sm font-medium text-ink-2">km-hinta (€/km)</span>
          <input
            name="km_rate"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0"
            defaultValue={existing?.km_rate?.toString() ?? ''}
            className={fieldClass}
            placeholder="Tyhjä = käytä oletushinnastoa"
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-sm font-medium text-ink-2">Hinnoittelumuistiinpanot</span>
          <textarea
            name="pricing_notes"
            rows={2}
            defaultValue={existing?.pricing_notes ?? ''}
            className={fieldClass}
            placeholder="Vapaamuotoiset muistiinpanot tämän asiakkaan hinnoittelusta"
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

        {existing && (
          <label className="flex items-center gap-2">
            <span className="text-sm font-medium text-ink-2">Aktiivinen</span>
            <select
              name="active"
              defaultValue={String(existing.active)}
              className={fieldClass}
            >
              <option value="true">Kyllä</option>
              <option value="false">Ei</option>
            </select>
          </label>
        )}

        <div className="flex gap-2 pt-2">
          <Button type="submit" disabled={submitting} className="flex-1">
            {submitting ? 'Tallennetaan…' : existing ? 'Tallenna' : 'Luo asiakkuus'}
          </Button>
          <Button type="button" variant="ghost" onClick={onClose} className="flex-1">
            Peruuta
          </Button>
        </div>
      </form>
    </Modal>
  )
}


function FennoaSyncButton({
  asiakkuus,
  onSynced,
}: {
  asiakkuus: Asiakkuus
  onSynced: () => void
}) {
  const { showToast } = useToast()
  const [syncing, setSyncing] = useState(false)

  async function handleSync() {
    setSyncing(true)
    try {
      await syncCustomerToFennoa(asiakkuus.id)
      logAction('sync_customer', 'fennoa', asiakkuus.id, { name: asiakkuus.name })
      onSynced()
      showToast({ message: 'Fennoa-synkronointi onnistui.' })
    } catch (err) {
      console.error('Fennoa sync failed:', err)
      showToast({ message: 'Fennoa-synkronointi epäonnistui.' })
    }
    setSyncing(false)
  }

  return (
    <Button
      variant="quiet"
      onClick={handleSync}
      disabled={syncing || !asiakkuus.active}
      title={asiakkuus.fennoa_customer_no ? 'Päivitä Fennoassa' : 'Synkronoi Fennoaan'}
      aria-label={asiakkuus.fennoa_customer_no ? 'Päivitä Fennoassa' : 'Synkronoi Fennoaan'}
    >
      <RefreshCw
        size={16}
        aria-hidden="true"
        className={syncing ? 'animate-spin' : ''}
      />
    </Button>
  )
}
