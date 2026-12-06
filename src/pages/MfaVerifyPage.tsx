import { useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/use-auth'
import ErrorMessage from '@/components/ErrorMessage'
import { fieldClass } from '@/components/FormField'
import Button from '@/components/Button'

export default function MfaVerifyPage({
  factorId,
  onVerified,
}: {
  factorId: string
  onVerified: () => void
}) {
  const { signOut } = useAuth()
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [verifying, setVerifying] = useState(false)

  async function handleVerify() {
    if (code.length < 6) return
    setVerifying(true)
    setError(null)

    const { data: challengeData, error: challengeError } =
      await supabase.auth.mfa.challenge({ factorId })

    if (challengeError) {
      setError('Haaste epäonnistui: ' + challengeError.message)
      setVerifying(false)
      return
    }

    const { error: verifyError } = await supabase.auth.mfa.verify({
      factorId,
      challengeId: challengeData.id,
      code,
    })

    if (verifyError) {
      setError('Virheellinen koodi. Yritä uudelleen.')
      setCode('')
      setVerifying(false)
      return
    }

    onVerified()
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-xl border border-canvas-border bg-white shadow-card">
            <ShieldCheck size={28} className="text-brand-800" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-bold text-ink">Vahvista kirjautuminen</h1>
          <p className="mt-1 text-center text-sm text-ink-3">
            Syötä koodi autentikaattorisovelluksesta.
          </p>
        </div>

        {error && <ErrorMessage message={error} />}

        <div className="space-y-3">
          <label htmlFor="mfa-verify-code" className="sr-only">
            Kertakäyttöinen koodi
          </label>
          <input
            id="mfa-verify-code"
            name="otp"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            placeholder="000000"
            aria-label="Kertakäyttöinen koodi"
            className={`${fieldClass} text-center text-lg font-mono tracking-widest`}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && code.length === 6) handleVerify()
            }}
          />

          <Button
            variant="primary"
            onClick={handleVerify}
            disabled={code.length < 6 || verifying}
            className="w-full"
          >
            {verifying ? 'Vahvistetaan…' : 'Vahvista'}
          </Button>

          <Button variant="ghost" onClick={signOut} className="w-full">
            Kirjaudu ulos
          </Button>
        </div>
      </div>
    </div>
  )
}
