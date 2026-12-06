import { useEffect, useRef, useState, useCallback, type ReactNode } from 'react'
import type {
  AuthChangeEvent,
  AuthenticatorAssuranceLevels,
  Factor,
  User,
  Session,
} from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { Profile } from '@/types/database'
import { AuthContext, type MfaState, type PasswordState } from './use-auth'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [mfaState, setMfaState] = useState<MfaState>('none')
  const [mfaFactorId, setMfaFactorId] = useState<string | null>(null)
  const [passwordState, setPasswordState] = useState<PasswordState>('ok')
  // Auth-event handling and refreshPasswordState() run one at a time, in the
  // order they were requested (see onAuthStateChange below).
  const authQueue = useRef<Promise<void>>(Promise.resolve())

  function runInAuthOrder(work: () => Promise<void>): Promise<void> {
    authQueue.current = authQueue.current
      .then(work)
      .catch((err) => console.error('Auth state update failed:', err))
    return authQueue.current
  }

  async function fetchProfile(userId: string) {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single()

    if (error) {
      console.error('Failed to fetch profile:', error)
      return null
    }
    return data as Profile
  }

  const checkMfaState = useCallback(async (p: Profile | null) => {
    if (!p) {
      setMfaState('none')
      setMfaFactorId(null)
      return
    }

    const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
    if (error) {
      console.error('Failed to get AAL:', error)
      setMfaState('none')
      return
    }

    const { currentLevel, nextLevel } = data as {
      currentLevel: AuthenticatorAssuranceLevels
      nextLevel: AuthenticatorAssuranceLevels
    }

    // Get verified TOTP factors
    const { data: factorsData } = await supabase.auth.mfa.listFactors()
    const verifiedFactors: Factor[] = factorsData?.totp?.filter(
      (f: Factor) => f.status === 'verified'
    ) ?? []

    if (verifiedFactors.length > 0 && currentLevel === 'aal1' && nextLevel === 'aal2') {
      // Has enrolled factor but hasn't verified this session
      setMfaState('verify')
      setMfaFactorId(verifiedFactors[0].id)
    } else if (verifiedFactors.length === 0 && p.mfa_required) {
      // MFA required by admin but not yet enrolled
      setMfaState('enroll')
      setMfaFactorId(null)
    } else {
      // Either no MFA needed or already at aal2
      setMfaState('none')
      setMfaFactorId(null)
    }
  }, [])

  async function refreshProfile() {
    if (!user) return
    const p = await fetchProfile(user.id)
    if (p) {
      setProfile(p)
      await checkMfaState(p)
      if (p.must_change_password) setPasswordState('must_change')
    }
  }

  async function refreshMfaState() {
    await checkMfaState(profile)
  }

  function refreshPasswordState() {
    // Called after a successful password change. Re-fetch the profile so we
    // pick up must_change_password = false and mirror it in passwordState.
    // Queued behind the USER_UPDATED reload, which may have read the flag
    // before ChangePasswordPage cleared it.
    return runInAuthOrder(async () => {
      if (!user) {
        setPasswordState('ok')
        return
      }
      const p = await fetchProfile(user.id)
      if (p) {
        setProfile(p)
        setPasswordState(p.must_change_password ? 'must_change' : 'ok')
      } else {
        setPasswordState('ok')
      }
    })
  }

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      setSession(session)
      setUser(session?.user ?? null)
      if (session?.user) {
        const p = await fetchProfile(session.user.id)
        setProfile(p)
        await checkMfaState(p)
        if (p?.must_change_password) setPasswordState('must_change')
      }
      setLoading(false)
    })

    async function handleAuthChange(event: AuthChangeEvent, session: Session | null) {
      setSession(session)
      setUser(session?.user ?? null)

      // Supabase fires PASSWORD_RECOVERY when the user clicks the reset-email
      // link. Flip into must_change so the app gates them into
      // ChangePasswordPage until they pick a new one. Once set, keep it
      // sticky through subsequent auth events (e.g. TOKEN_REFRESHED); only
      // refreshPasswordState() or sign-out clears it.
      const isRecovery = event === 'PASSWORD_RECOVERY'

      if (session?.user) {
        const p = await fetchProfile(session.user.id)
        // Set the profile only once its MFA state is known: App.tsx renders
        // the app for a profile with mfaState 'none', before MFA verify.
        await checkMfaState(p)
        setProfile(p)
        if (isRecovery || p?.must_change_password) {
          setPasswordState('must_change')
        } else {
          setPasswordState((prev) => (prev === 'must_change' ? prev : 'ok'))
        }
      } else {
        setProfile(null)
        setMfaState('none')
        setMfaFactorId(null)
        setPasswordState('ok')
      }
      setLoading(false)
    }

    // supabase-js awaits this callback while it holds its auth lock: inside
    // initialize() for a stored session, and inside updateUser() and
    // mfa.verify(). Awaiting a Supabase call here (fetchProfile needs
    // getSession()) deadlocks them, e.g. a returning user stuck on
    // "Ladataan sovellusta…". So the callback stays synchronous and only
    // queues the work, which runs after it returns. The queue keeps events in
    // arrival order, as supabase-js did when it awaited each callback.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      void runInAuthOrder(() => handleAuthChange(event, session))
    })

    return () => subscription.unsubscribe()
  }, [checkMfaState])

  async function signIn(email: string, password: string) {
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) return { error: error.message }
    return { error: null }
  }

  async function signOut() {
    await supabase.auth.signOut()
    setUser(null)
    setProfile(null)
    setSession(null)
    setMfaState('none')
    setMfaFactorId(null)
    setPasswordState('ok')
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        session,
        loading,
        mfaState,
        mfaFactorId,
        passwordState,
        signIn,
        signOut,
        refreshProfile,
        refreshMfaState,
        refreshPasswordState,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
