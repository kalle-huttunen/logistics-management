import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useEffect } from 'react'
import { act, render, waitFor } from '@testing-library/react'
import type { AuthChangeEvent, Session } from '@supabase/supabase-js'
import type { Profile } from '@/types/database'
import { AuthProvider } from '../auth-context'
import { useAuth, type AuthState } from '../use-auth'

// Fake supabase client that keeps the two supabase-js 2.x properties behind
// the startup hang: every Supabase call (getSession, PostgREST, MFA) waits
// until initialize() has finished, and initialize() itself awaits the
// onAuthStateChange subscribers (SIGNED_IN / TOKEN_REFRESHED for a stored
// session). A callback that awaits a Supabase call therefore never returns.

type AuthCallback = (event: AuthChangeEvent, session: Session | null) => unknown

let subscriber: AuthCallback | null = null
let insideCallback = false
let callsInsideCallback: string[] = []
let callbackResults: unknown[] = []
let initialized: Promise<void> = Promise.resolve()
let finishInit: () => void = () => {}
let storedSession: Session | null = null
let profileRow: Profile | null = null
let profileFetches = 0
// Each entry delays one profile response. The row is still read when the
// request is made, like a database read that returns late.
let profileResponseGates: Promise<void>[] = []
let verifiedFactors: { id: string; status: 'verified' }[] = []
let aal = { currentLevel: 'aal1', nextLevel: 'aal1' }

function track(call: string) {
  if (insideCallback) callsInsideCallback.push(call)
}

vi.mock('../supabase', () => ({
  supabase: {
    auth: {
      getSession: () => {
        track('auth.getSession')
        return initialized.then(() => ({ data: { session: storedSession }, error: null }))
      },
      onAuthStateChange: (cb: AuthCallback) => {
        subscriber = cb
        return { data: { subscription: { unsubscribe: () => { subscriber = null } } } }
      },
      signOut: async () => {
        track('auth.signOut')
        await emit('SIGNED_OUT', null)
        return { error: null }
      },
      mfa: {
        getAuthenticatorAssuranceLevel: () => {
          track('auth.mfa.getAuthenticatorAssuranceLevel')
          return initialized.then(() => ({ data: aal, error: null }))
        },
        // A network round trip in supabase-js (GET /auth/v1/user).
        listFactors: () => {
          track('auth.mfa.listFactors')
          return initialized
            .then(() => new Promise((resolve) => setTimeout(resolve, 0)))
            .then(() => ({ data: { totp: verifiedFactors }, error: null }))
        },
      },
    },
    from: (table: string) => {
      track(`from(${table})`)
      return {
        select: () => ({
          eq: () => ({
            single: () => {
              profileFetches++
              const row = profileRow ? { ...profileRow } : null
              const gate = profileResponseGates.shift() ?? Promise.resolve()
              return initialized
                .then(() => gate)
                .then(() =>
                  row
                    ? { data: row, error: null }
                    : { data: null, error: { message: 'not found' } },
                )
            },
          }),
        }),
      }
    },
  },
}))

// Mirrors GoTrueClient._notifyAllSubscribers: the emitter awaits whatever
// the callback returns.
async function emit(event: AuthChangeEvent, session: Session | null) {
  if (!subscriber) throw new Error('no onAuthStateChange subscriber')
  insideCallback = true
  let result: unknown
  try {
    result = subscriber(event, session)
  } finally {
    insideCallback = false
  }
  callbackResults.push(result)
  await result
}

function deferred() {
  let release: () => void = () => {}
  const promise = new Promise<void>((resolve) => { release = resolve })
  return { promise, release }
}

const session = {
  access_token: 'token',
  refresh_token: 'refresh',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: 4_000_000_000,
  user: { id: 'u1', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '' },
} as unknown as Session

function profile(overrides: Partial<Profile> = {}): Profile {
  return {
    id: 'u1',
    email: 'kuski@example.test',
    full_name: 'Kalle Kuski',
    role: 'driver',
    phone: null,
    asiakkuus_id: null,
    active: true,
    mfa_required: false,
    must_change_password: false,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

let latest: AuthState
let history: AuthState[] = []
function Probe() {
  const auth = useAuth()
  useEffect(() => {
    latest = auth
    history.push(auth)
  })
  return null
}

function renderProvider() {
  return render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  )
}

// Lets every queued timer, promise and React update run to completion.
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20))
  })
}

beforeEach(() => {
  history = []
  subscriber = null
  insideCallback = false
  callsInsideCallback = []
  callbackResults = []
  const init = deferred()
  initialized = init.promise
  finishInit = init.release
  storedSession = null
  profileRow = profile()
  profileFetches = 0
  profileResponseGates = []
  verifiedFactors = []
  aal = { currentLevel: 'aal1', nextLevel: 'aal1' }
})

describe('AuthProvider: onAuthStateChange must not block supabase-js', () => {
  // A returning user: supabase-js emits SIGNED_IN (valid stored session) or
  // TOKEN_REFRESHED (expired access token) from inside initialize(). If the
  // callback awaited the profile load, initialize() and the load would wait
  // on each other and the app would stay on "Ladataan sovellusta…".
  it.each(['SIGNED_IN', 'TOKEN_REFRESHED'] as const)(
    'loads the profile when %s is emitted during initialize()',
    async (event) => {
      storedSession = session
      renderProvider()

      const initialize = emit(event, session).then(finishInit)

      await waitFor(() => expect(latest.profile?.id).toBe('u1'))
      await initialize
      expect(latest.loading).toBe(false)
      expect(latest.session).toBe(session)
      expect(callbackResults).toEqual([undefined])
      expect(callsInsideCallback).toEqual([])
    },
  )

  it('loads the profile and the MFA verify gate after a later SIGNED_IN', async () => {
    renderProvider()
    finishInit()
    await waitFor(() => expect(latest.loading).toBe(false))
    expect(latest.profile).toBeNull()

    verifiedFactors = [{ id: 'factor-1', status: 'verified' }]
    aal = { currentLevel: 'aal1', nextLevel: 'aal2' }
    await act(() => emit('SIGNED_IN', session))

    await waitFor(() => expect(latest.profile?.id).toBe('u1'))
    expect(latest.mfaState).toBe('verify')
    expect(latest.mfaFactorId).toBe('factor-1')
    expect(latest.passwordState).toBe('ok')
    expect(callsInsideCallback).toEqual([])
    // App.tsx renders the app for any state with a profile and no MFA gate,
    // so no render may show the profile before its MFA state is known.
    expect(history.filter((a) => a.profile && a.mfaState !== 'verify')).toEqual([])
  })
})

describe('AuthProvider: must_change password gate', () => {
  async function recoverySession() {
    renderProvider()
    finishInit()
    await waitFor(() => expect(latest.loading).toBe(false))
    await act(() => emit('PASSWORD_RECOVERY', session))
    await waitFor(() => expect(latest.passwordState).toBe('must_change'))
  }

  it('keeps a recovery session in must_change through TOKEN_REFRESHED', async () => {
    await recoverySession()
    const fetchesBefore = profileFetches

    await act(() => emit('TOKEN_REFRESHED', session))
    await waitFor(() => expect(profileFetches).toBe(fetchesBefore + 1))
    await settle()

    // The refreshed profile says must_change_password = false; the recovery
    // gate must still hold until the user has actually set a new password.
    expect(latest.passwordState).toBe('must_change')
  })

  it('a recovery session with an enrolled factor needs MFA verify as well', async () => {
    verifiedFactors = [{ id: 'factor-1', status: 'verified' }]
    aal = { currentLevel: 'aal1', nextLevel: 'aal2' }
    await recoverySession()
    await settle()

    // App.tsx shows MfaVerifyPage before ChangePasswordPage when both hold.
    expect(latest.mfaState).toBe('verify')
    expect(latest.passwordState).toBe('must_change')
  })

  it('refreshPasswordState() clears must_change once the profile flag is cleared', async () => {
    await recoverySession()

    await act(() => latest.refreshPasswordState())

    expect(latest.passwordState).toBe('ok')
  })

  it('signOut() clears must_change and the profile', async () => {
    await recoverySession()

    await act(() => latest.signOut())
    await settle()

    expect(latest.passwordState).toBe('ok')
    expect(latest.profile).toBeNull()
    expect(latest.session).toBeNull()
  })

  // Forced password change: updateUser() emits USER_UPDATED, whose profile
  // reload can read must_change_password = true just before
  // ChangePasswordPage clears the flag and calls refreshPasswordState().
  // The late reload must not put the user back on the password page.
  it('refreshPasswordState() lands after a USER_UPDATED reload that read the old flag', async () => {
    profileRow = profile({ must_change_password: true })
    storedSession = session
    renderProvider()
    finishInit()
    await waitFor(() => expect(latest.passwordState).toBe('must_change'))
    await settle()

    const slowReload = deferred()
    profileResponseGates = [slowReload.promise]
    await act(() => emit('USER_UPDATED', session))
    await waitFor(() => expect(profileResponseGates).toHaveLength(0))

    profileRow = profile({ must_change_password: false })
    let refreshed = false
    const refresh = latest.refreshPasswordState().then(() => { refreshed = true })
    await settle()
    slowReload.release()
    await act(() => refresh)
    await settle()

    expect(refreshed).toBe(true)
    expect(latest.passwordState).toBe('ok')
  })
})

describe('AuthProvider: event order', () => {
  it('a slow SIGNED_IN profile load cannot outlive a later SIGNED_OUT', async () => {
    renderProvider()
    finishInit()
    await waitFor(() => expect(latest.loading).toBe(false))

    profileRow = profile({ must_change_password: true })
    const slowLoad = deferred()
    profileResponseGates = [slowLoad.promise]
    await act(() => emit('SIGNED_IN', session))
    await waitFor(() => expect(profileResponseGates).toHaveLength(0))
    await act(() => emit('SIGNED_OUT', null))
    await settle()
    slowLoad.release()
    await settle()

    // Otherwise the next person to sign in on this device would inherit the
    // previous user's profile and forced password change.
    expect(latest.session).toBeNull()
    expect(latest.profile).toBeNull()
    expect(latest.passwordState).toBe('ok')
  })
})
