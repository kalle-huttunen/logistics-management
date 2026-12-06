import { createContext, useContext } from 'react'
import type { User, Session } from '@supabase/supabase-js'
import type { Profile } from '@/types/database'

export type MfaState = 'none' | 'enroll' | 'verify'
export type PasswordState = 'ok' | 'must_change'

export interface AuthState {
  user: User | null
  profile: Profile | null
  session: Session | null
  loading: boolean
  mfaState: MfaState
  mfaFactorId: string | null
  passwordState: PasswordState
  signIn: (email: string, password: string) => Promise<{ error: string | null }>
  signOut: () => Promise<void>
  refreshProfile: () => Promise<void>
  refreshMfaState: () => Promise<void>
  refreshPasswordState: () => Promise<void>
}

export const AuthContext = createContext<AuthState | undefined>(undefined)

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider')
  return context
}
