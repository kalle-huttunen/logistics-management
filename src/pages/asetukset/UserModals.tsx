import { useState, type FormEvent } from 'react'
import { supabase } from '@/lib/supabase'
import type { Asiakkuus, Profile, UserRole } from '@/types/database'
import { ROLE_LABELS } from '@/types/database'
import Modal from '@/components/Modal'
import Button from '@/components/Button'
import ErrorMessage from '@/components/ErrorMessage'
import { fieldClass } from '@/components/FormField'
import { logAction } from '@/lib/audit'
import { notifyNewUser } from '@/lib/notifications'

export function CreateUserForm({
  asiakkuudet,
  onClose,
  onCreated,
}: {
  asiakkuudet: Asiakkuus[]
  onClose: () => void
  onCreated: () => void
}) {
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [role, setRole] = useState<UserRole | ''>('')

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSubmitting(true)
    setError(null)

    const form = new FormData(e.currentTarget)
    const email = form.get('email') as string
    const fullName = form.get('full_name') as string
    const formRole = form.get('role') as UserRole
    const phone = (form.get('phone') as string) || null
    const password = form.get('password') as string
    const asiakkuusId = (form.get('asiakkuus_id') as string) || null
    const mfaRequired = form.get('mfa_required') === 'true'

    if (formRole === 'customer' && !asiakkuusId) {
      setError('Asiakas-käyttäjälle on valittava asiakkuus.')
      setSubmitting(false)
      return
    }

    const { data, error: fnError } = await supabase.functions.invoke<{
      user_id?: string
      email?: string
      error?: string
    }>('admin-create-user', {
      body: {
        email,
        password,
        full_name: fullName,
        role: formRole,
        phone,
        asiakkuus_id: asiakkuusId,
        mfa_required: mfaRequired,
        must_change_password: true,
      },
    })

    if (fnError || !data?.user_id) {
      setError(data?.error ?? fnError?.message ?? 'Käyttäjän luonti epäonnistui.')
      setSubmitting(false)
      return
    }

    const newUserId = data.user_id
    logAction('create', 'user', newUserId, { email, role: formRole, mfa_required: mfaRequired })

    const sendWelcome = form.get('send_welcome') === 'true'
    if (sendWelcome) {
      notifyNewUser(newUserId, password).catch(console.error)
    }
    onCreated()
  }

  return (
    <Modal open onClose={onClose} title="Uusi käyttäjä" size="default">
      {error && <ErrorMessage message={error} />}

      <form onSubmit={handleSubmit} className="space-y-3">
        <label className="block">
          <span className="mb-1 block text-small font-medium text-ink-2">Nimi *</span>
          <input
            name="full_name"
            autoComplete="name"
            required
            className={fieldClass}
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-small font-medium text-ink-2">Sähköposti *</span>
          <input
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            spellCheck={false}
            autoCapitalize="none"
            required
            className={fieldClass}
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-small font-medium text-ink-2">Salasana *</span>
          <input
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={12}
            className={fieldClass}
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-small font-medium text-ink-2">Rooli *</span>
          <select
            name="role"
            required
            value={role}
            onChange={(e) => setRole(e.target.value as UserRole)}
            className={fieldClass}
          >
            <option value="" disabled>Valitse rooli…</option>
            {Object.entries(ROLE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-small font-medium text-ink-2">Puhelin</span>
          <input
            name="phone"
            type="tel"
            autoComplete="tel"
            className={fieldClass}
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-small font-medium text-ink-2">
            Asiakkuus {role === 'customer' && <span className="text-danger">*</span>}
          </span>
          <select
            name="asiakkuus_id"
            required={role === 'customer'}
            defaultValue=""
            className={fieldClass}
          >
            <option value="" disabled={role === 'customer'}>
              {role === 'customer' ? 'Valitse asiakkuus…' : 'Ei asiakkuutta'}
            </option>
            {asiakkuudet.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
          <p className="mt-1 text-label text-ink-3">
            {role === 'customer'
              ? 'Asiakas-rooli vaatii asiakkuuden (laskutus).'
              : 'Vapaaehtoinen: voit silti liittää käyttäjän asiakkuuteen.'}
          </p>
        </label>

        <label className="flex items-center gap-2">
          <span className="text-small font-medium text-ink-2">MFA vaadittu</span>
          <select
            name="mfa_required"
            defaultValue="false"
            className={fieldClass}
          >
            <option value="false">Ei</option>
            <option value="true">Kyllä</option>
          </select>
        </label>

        <div className="rounded-lg border border-canvas-border bg-canvas px-3 py-1">
          <label className="flex min-h-11 cursor-pointer items-center gap-2.5">
            <input
              type="checkbox"
              name="send_welcome"
              value="true"
              defaultChecked
              className="h-5 w-5 rounded border-canvas-border accent-brand-800"
            />
            <span className="text-body font-medium text-ink-2">
              Lähetä kirjautumistiedot käyttäjälle
            </span>
          </label>
          <p className="mt-1 ml-6 text-label text-ink-3">
            Lähettää sähköpostilla ja/tai tekstiviestillä tunnukset, salasanan ja MFA-ohjeet
            (ilmoitusasetuksista riippuen).
          </p>
        </div>

        <div className="flex gap-2 pt-2">
          <Button type="submit" disabled={submitting} className="flex-1">
            {submitting ? 'Luodaan…' : 'Luo käyttäjä'}
          </Button>
          <Button type="button" variant="ghost" onClick={onClose} className="flex-1">
            Peruuta
          </Button>
        </div>
      </form>
    </Modal>
  )
}

export function EditUserModal({
  user,
  asiakkuudet,
  onClose,
  onSaved,
}: {
  user: Profile
  asiakkuudet: Asiakkuus[]
  onClose: () => void
  onSaved: () => void
}) {
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [role, setRole] = useState<UserRole>(user.role)

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSubmitting(true)
    setError(null)

    const form = new FormData(e.currentTarget)
    const newRole = form.get('role') as UserRole
    const asiakkuusId = (form.get('asiakkuus_id') as string) || null
    const newFullName = form.get('full_name') as string
    const newPhone = (form.get('phone') as string) || null
    const newMfa = form.get('mfa_required') === 'true'
    const newActive = form.get('active') === 'true'

    if (newRole === 'customer' && !asiakkuusId) {
      setError('Asiakas-käyttäjälle on valittava asiakkuus.')
      setSubmitting(false)
      return
    }

    const { error: updateError } = await supabase
      .from('profiles')
      .update({
        full_name: newFullName,
        role: newRole,
        phone: newPhone,
        asiakkuus_id: asiakkuusId,
        mfa_required: newMfa,
        active: newActive,
      })
      .eq('id', user.id)

    if (updateError) {
      setError('Tallennus epäonnistui: ' + updateError.message)
      setSubmitting(false)
    } else {
      const diff: Record<string, { from: unknown; to: unknown }> = {}
      const candidates: [string, unknown, unknown][] = [
        ['full_name', user.full_name, newFullName],
        ['role', user.role, newRole],
        ['phone', user.phone, newPhone],
        ['asiakkuus_id', user.asiakkuus_id, asiakkuusId],
        ['mfa_required', user.mfa_required, newMfa],
        ['active', user.active, newActive],
      ]
      for (const [k, from, to] of candidates) {
        if ((from ?? null) !== (to ?? null)) diff[k] = { from, to }
      }
      logAction('update', 'user', user.id, diff)
      onSaved()
    }
  }

  return (
    <Modal open onClose={onClose} title="Muokkaa käyttäjää" size="default">
      {error && <ErrorMessage message={error} />}

      <form onSubmit={handleSubmit} className="space-y-3">
        <label className="block">
          <span className="mb-1 block text-small font-medium text-ink-2">Nimi</span>
          <input
            name="full_name"
            autoComplete="name"
            defaultValue={user.full_name}
            required
            className={fieldClass}
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-small font-medium text-ink-2">Sähköposti</span>
          <input
            value={user.email}
            disabled
            className={`${fieldClass} text-ink-3`}
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-small font-medium text-ink-2">Rooli</span>
          <select
            name="role"
            value={role}
            onChange={(e) => setRole(e.target.value as UserRole)}
            className={fieldClass}
          >
            {Object.entries(ROLE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-small font-medium text-ink-2">Puhelin</span>
          <input
            name="phone"
            type="tel"
            autoComplete="tel"
            defaultValue={user.phone ?? ''}
            className={fieldClass}
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-small font-medium text-ink-2">
            Asiakkuus {role === 'customer' && <span className="text-danger">*</span>}
          </span>
          <select
            name="asiakkuus_id"
            required={role === 'customer'}
            defaultValue={user.asiakkuus_id ?? ''}
            className={fieldClass}
          >
            <option value="" disabled={role === 'customer'}>
              {role === 'customer' ? 'Valitse asiakkuus…' : 'Ei asiakkuutta'}
            </option>
            {asiakkuudet.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
          <p className="mt-1 text-label text-ink-3">
            {role === 'customer'
              ? 'Asiakas-rooli vaatii asiakkuuden (laskutus).'
              : 'Vapaaehtoinen: voit silti liittää käyttäjän asiakkuuteen.'}
          </p>
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="flex items-center gap-2">
            <span className="text-small font-medium text-ink-2">Aktiivinen</span>
            <select
              name="active"
              defaultValue={String(user.active)}
              className={fieldClass}
            >
              <option value="true">Kyllä</option>
              <option value="false">Ei</option>
            </select>
          </label>
          <label className="flex items-center gap-2">
            <span className="text-small font-medium text-ink-2">MFA</span>
            <select
              name="mfa_required"
              defaultValue={String(user.mfa_required)}
              className={fieldClass}
            >
              <option value="false">Ei vaadittu</option>
              <option value="true">Vaadittu</option>
            </select>
          </label>
        </div>

        <div className="flex gap-2 pt-2">
          <Button type="submit" disabled={submitting} className="flex-1">
            {submitting ? 'Tallennetaan…' : 'Tallenna'}
          </Button>
          <Button type="button" variant="ghost" onClick={onClose} className="flex-1">
            Peruuta
          </Button>
        </div>
      </form>
    </Modal>
  )
}
