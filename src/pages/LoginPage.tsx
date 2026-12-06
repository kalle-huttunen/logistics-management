import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Truck, ArrowLeft } from 'lucide-react'
import { useAuth } from '@/lib/use-auth'
import { supabase } from '@/lib/supabase'
import { fieldClass } from '@/components/FormField'
import Button from '@/components/Button'

type View = 'login' | 'forgot'

export default function LoginPage() {
  const { signIn } = useAuth()
  const [view, setView] = useState<View>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function handleLogin(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setInfo(null)
    setLoading(true)

    const { error } = await signIn(email, password)
    if (error) {
      setError('Virheellinen sähköposti tai salasana')
    }
    setLoading(false)
  }

  async function handleForgot(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setInfo(null)
    setLoading(true)

    const redirectTo = `${window.location.origin}/`
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo })
    setLoading(false)

    if (error) {
      // Do not leak whether the email exists. Show the same confirmation either way.
      console.error(error)
    }
    setInfo(
      'Jos osoite on rekisteröity, lähetimme sinne nollauslinkin. Tarkista sähköpostisi.'
    )
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-xl border border-canvas-border bg-white shadow-card">
            <Truck size={28} className="text-brand-800" aria-hidden="true" />
          </div>
          <h1 className="font-display text-title-lg font-semibold text-brand-800">Example Logistics</h1>
          <p className="mt-0.5 text-body text-ink-3">
            {view === 'login' ? 'Kuljetushallinta' : 'Salasanan palautus'}
          </p>
        </div>

        <div className="rounded-[var(--radius-modal)] border border-canvas-border bg-white p-5 shadow-card sm:p-6">
          {error && (
            <div role="alert" aria-live="polite" className="mb-3 rounded-lg bg-danger-bg p-3 text-sm text-danger">
              {error}
            </div>
          )}
          {info && (
            <div role="status" aria-live="polite" className="mb-3 rounded-lg bg-info-bg p-3 text-sm text-info">
              {info}
            </div>
          )}

          {view === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label htmlFor="email" className="mb-1 block text-small font-medium text-ink-2">
                  Sähköposti
                </label>
                <input
                  id="email"
                  type="email"
                  name="email"
                  autoComplete="email"
                  inputMode="email"
                  spellCheck={false}
                  autoCapitalize="none"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={fieldClass}
                  placeholder="nimi@example.com"
                />
              </div>

              <div>
                <label htmlFor="password" className="mb-1 block text-small font-medium text-ink-2">
                  Salasana
                </label>
                <input
                  id="password"
                  type="password"
                  name="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={fieldClass}
                />
              </div>

              <Button
                type="submit"
                variant="primary"
                disabled={loading}
                className="w-full lg:pointer-fine:min-h-11"
              >
                {loading ? 'Kirjaudutaan…' : 'Kirjaudu sisään'}
              </Button>

              <Button
                variant="ghost"
                onClick={() => {
                  setView('forgot')
                  setError(null)
                  setInfo(null)
                }}
                className="w-full lg:pointer-fine:min-h-11"
              >
                Unohditko salasanasi?
              </Button>
            </form>
          ) : (
            <form onSubmit={handleForgot} className="space-y-4">
              <p className="text-sm text-ink-2">
                Syötä sähköpostiosoitteesi, niin lähetämme sinulle linkin salasanan palauttamiseksi.
              </p>
              <div>
                <label htmlFor="reset-email" className="mb-1 block text-small font-medium text-ink-2">
                  Sähköposti
                </label>
                <input
                  id="reset-email"
                  type="email"
                  name="email"
                  autoComplete="email"
                  inputMode="email"
                  spellCheck={false}
                  autoCapitalize="none"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={fieldClass}
                  placeholder="nimi@example.com"
                />
              </div>

              <Button
                type="submit"
                variant="primary"
                disabled={loading}
                className="w-full lg:pointer-fine:min-h-11"
              >
                {loading ? 'Lähetetään…' : 'Lähetä palautuslinkki'}
              </Button>

              <Button
                variant="ghost"
                onClick={() => {
                  setView('login')
                  setError(null)
                  setInfo(null)
                }}
                className="w-full"
              >
                <ArrowLeft size={14} />
                Takaisin kirjautumiseen
              </Button>
            </form>
          )}

        </div>

        <div className="mt-6 text-center">
          <Link
            to="/tietosuoja"
            className="inline-flex min-h-11 items-center rounded px-2 text-small text-ink-3 hover:text-ink-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-800"
          >
            Tietosuojaseloste
          </Link>
        </div>
      </div>
    </div>
  )
}
