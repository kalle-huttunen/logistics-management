import { useEffect, useState } from 'react'
import { ShieldCheck, Copy, Check } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import ErrorMessage from '@/components/ErrorMessage'
import { fieldClass } from '@/components/FormField'
import Button from '@/components/Button'
import { useAuth } from '@/lib/use-auth'

export default function MfaEnrollPage({ onEnrolled }: { onEnrolled: () => void }) {
  const { signOut } = useAuth()
  const [qrCode, setQrCode] = useState<string | null>(null)
  const [secret, setSecret] = useState<string | null>(null)
  const [factorId, setFactorId] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [verifying, setVerifying] = useState(false)
  const [copied, setCopied] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function enroll() {
      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: 'Example Logistics',
      })

      if (error) {
        setError('MFA-rekisteröinti epäonnistui: ' + error.message)
        setLoading(false)
        return
      }

      setQrCode(data.totp.qr_code)
      setSecret(data.totp.secret)
      setFactorId(data.id)
      setLoading(false)
    }

    enroll()
  }, [])

  async function handleVerify() {
    if (!factorId || code.length < 6) return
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

    onEnrolled()
  }

  function copySecret() {
    if (secret) {
      navigator.clipboard.writeText(secret)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-canvas px-4">
        <div className="text-sm text-ink-3">Valmistellaan MFA-asetuksia…</div>
      </div>
    )
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-xl border border-canvas-border bg-white shadow-card">
            <ShieldCheck size={28} className="text-brand-800" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-bold text-ink">
            Kaksivaiheinen tunnistautuminen
          </h1>
          <p className="mt-1 text-center text-sm text-ink-3">
            Tilisi vaatii kaksivaiheisen tunnistautumisen. Skannaa QR-koodi
            autentikaattorisovelluksella (esim. Google Authenticator).
          </p>
        </div>

        {error && <ErrorMessage message={error} />}

        {qrCode && (
          <div className="mb-4 rounded-lg border border-canvas-border bg-white p-4">
            <div className="flex justify-center">
              <img src={qrCode} alt="MFA QR Code" className="h-48 w-48" />
            </div>

            {secret && (
              <div className="mt-3">
                <p className="mb-1 text-xs text-ink-3">
                  Tai syötä koodi manuaalisesti:
                </p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 break-all rounded bg-canvas px-2 py-1.5 text-xs text-ink-2">
                    {secret}
                  </code>
                  <Button
                    variant="icon"
                    onClick={copySecret}
                    title="Kopioi"
                    aria-label="Kopioi koodi"
                  >
                    {copied ? <Check size={16} className="text-success" /> : <Copy size={16} />}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="space-y-3">
          <div>
            <label htmlFor="mfa-enroll-code" className="mb-1 block text-sm font-medium text-ink-2">
              Syötä 6-numeroinen koodi
            </label>
            <input
              id="mfa-enroll-code"
              name="otp"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              placeholder="000000"
              className={`${fieldClass} text-center text-lg font-mono tracking-widest`}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && code.length === 6) handleVerify()
              }}
            />
          </div>

          <Button
            variant="primary"
            onClick={handleVerify}
            disabled={code.length < 6 || verifying}
            className="w-full"
          >
            {verifying ? 'Vahvistetaan…' : 'Vahvista ja ota käyttöön'}
          </Button>

          <Button variant="ghost" onClick={signOut} className="w-full">
            Kirjaudu ulos
          </Button>
        </div>
      </div>
    </div>
  )
}
