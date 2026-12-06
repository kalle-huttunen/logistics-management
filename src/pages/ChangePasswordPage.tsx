import { useState, type FormEvent } from 'react'
import { KeyRound } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/use-auth'
import ErrorMessage from '@/components/ErrorMessage'
import { fieldClass } from '@/components/FormField'
import Button from '@/components/Button'
import { logAction } from '@/lib/audit'

type Mode = 'forced' | 'recovery'

export default function ChangePasswordPage({
  mode,
  onChanged,
}: {
  mode: Mode
  onChanged: () => void
}) {
  const { user, signOut } = useAuth()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)

    if (password.length < 12) {
      setError('Salasanan tulee olla vähintään 12 merkkiä')
      return
    }
    if (password !== confirm) {
      setError('Salasanat eivät täsmää')
      return
    }

    setSubmitting(true)

    const { error: updateError } = await supabase.auth.updateUser({ password })
    if (updateError) {
      setError('Salasanan päivitys epäonnistui: ' + updateError.message)
      setSubmitting(false)
      return
    }

    if (user) {
      // RLS on profiles is admin-only for UPDATE; use the SECURITY DEFINER
      // RPC (migration 013) so self-service password change can clear its
      // own flag without broadening the UPDATE policy.
      const { error: rpcError } = await supabase.rpc('clear_my_must_change_password')
      if (rpcError) {
        console.error('Failed to clear must_change_password:', rpcError)
      }
      logAction('update', 'user', user.id, {
        action: 'password_changed',
        mode,
      })
    }

    setSubmitting(false)
    onChanged()
  }

  const heading =
    mode === 'forced'
      ? 'Vaihda salasana'
      : 'Aseta uusi salasana'
  const intro =
    mode === 'forced'
      ? 'Tilisi on luotu ylläpitäjän toimesta. Aseta oma salasana jatkaaksesi.'
      : 'Syötä uusi salasana tilillesi.'

  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-xl border border-canvas-border bg-white shadow-card">
            <KeyRound size={28} className="text-brand-800" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-bold text-ink">{heading}</h1>
          <p className="mt-1 text-center text-sm text-ink-3">{intro}</p>
        </div>

        {error && <ErrorMessage message={error} />}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label htmlFor="cpp-new-password" className="mb-1 block text-sm font-medium text-ink-2">
              Uusi salasana
            </label>
            <input
              id="cpp-new-password"
              name="new-password"
              type="password"
              autoComplete="new-password"
              required
              minLength={12}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={fieldClass}
            />
          </div>

          <div>
            <label htmlFor="cpp-confirm-password" className="mb-1 block text-sm font-medium text-ink-2">
              Vahvista salasana
            </label>
            <input
              id="cpp-confirm-password"
              name="confirm-password"
              type="password"
              autoComplete="new-password"
              required
              minLength={12}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className={fieldClass}
            />
          </div>

          <Button
            type="submit"
            variant="primary"
            disabled={submitting}
            className="w-full"
          >
            {submitting ? 'Tallennetaan…' : 'Tallenna salasana'}
          </Button>

          <Button variant="ghost" onClick={signOut} className="w-full">
            Kirjaudu ulos
          </Button>
        </form>
      </div>
    </div>
  )
}
