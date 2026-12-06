import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from '@/lib/auth-context'
import { useAuth } from '@/lib/use-auth'
import { ToastProvider } from '@/lib/toast-context'
import TabShell from '@/components/TabShell'
import DriverTabShell from '@/components/DriverTabShell'
import LoginPage from '@/pages/LoginPage'
import MfaEnrollPage from '@/pages/MfaEnrollPage'
import MfaVerifyPage from '@/pages/MfaVerifyPage'
import ChangePasswordPage from '@/pages/ChangePasswordPage'
import LoadingSpinner from '@/components/LoadingSpinner'
import type { UserRole } from '@/types/database'

const TilauksetPage = lazy(() => import('@/pages/tilaukset/TilauksetPage'))
const KalenteriPage = lazy(() => import('@/pages/kalenteri/KalenteriPage'))
const KirjauksetPage = lazy(() => import('@/pages/kirjaukset/KirjauksetPage'))
const KayttajatPage = lazy(() => import('@/pages/asetukset/KayttajatPage'))
const AsetuksetPage = lazy(() => import('@/pages/asetukset/AsetuksetPage'))
const LokiPage = lazy(() => import('@/pages/loki/LokiPage'))
const AsiakkuudetPage = lazy(() => import('@/pages/asetukset/AsiakkuudetPage'))
const AsiakkuusDetailPage = lazy(() => import('@/pages/asetukset/AsiakkuusDetailPage'))
const KalustoPage = lazy(() => import('@/pages/kalusto/KalustoPage'))
const KalustoDetailPage = lazy(() => import('@/pages/kalusto/KalustoDetailPage'))
const HallintapaneeliPage = lazy(() => import('@/pages/hallintapaneeli/HallintapaneeliPage'))
const ArkistoPage = lazy(() => import('@/pages/arkisto/ArkistoPage'))
const TyoaikaPage = lazy(() => import('@/pages/tyoaika/TyoaikaPage'))
const OmaAsiakkuusPage = lazy(() => import('@/pages/oma-asiakkuus/OmaAsiakkuusPage'))
const TietosuojaPage = lazy(() => import('@/pages/TietosuojaPage'))

// Driver and subcontractor see a dedicated tablet shell (no sidebar, topbar
// with greeting + työaika pill, horizontal tab strip). All other roles
// (admin/dispatcher/customer) stay on the desktop TabShell.
function RoleShell() {
  const { profile } = useAuth()
  if (profile?.role === 'driver' || profile?.role === 'subcontractor') {
    return <DriverTabShell />
  }
  return <TabShell />
}

function ProtectedRoute({
  children,
  allowedRoles,
}: {
  children: React.ReactNode
  allowedRoles: UserRole[]
}) {
  const { profile } = useAuth()
  if (!profile || !allowedRoles.includes(profile.role)) {
    return <Navigate to="/tilaukset" replace />
  }
  return <>{children}</>
}

function AppRoutes() {
  const {
    session,
    loading,
    profile,
    mfaState,
    mfaFactorId,
    passwordState,
    refreshMfaState,
    refreshPasswordState,
  } = useAuth()

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <LoadingSpinner message="Ladataan sovellusta…" />
      </div>
    )
  }

  if (!session || !profile) {
    return (
      <Suspense fallback={<LoadingSpinner />}>
        <Routes>
          <Route path="/tietosuoja" element={<TietosuojaPage />} />
          <Route path="*" element={<LoginPage />} />
        </Routes>
      </Suspense>
    )
  }

  // Gate order: verify existing MFA first (a recovery session must not bypass
  // a previously-enrolled second factor), then force any pending password
  // change, then enroll MFA if required, then app.
  if (mfaState === 'verify' && mfaFactorId) {
    return <MfaVerifyPage factorId={mfaFactorId} onVerified={refreshMfaState} />
  }

  if (passwordState === 'must_change') {
    const mode = profile.must_change_password ? 'forced' : 'recovery'
    return <ChangePasswordPage mode={mode} onChanged={refreshPasswordState} />
  }

  if (mfaState === 'enroll') {
    return <MfaEnrollPage onEnrolled={refreshMfaState} />
  }

  const defaultRoutes: Record<string, string> = {
    admin: '/hallintapaneeli',
    dispatcher: '/hallintapaneeli',
    customer: '/tilaukset',
    driver: '/kirjaukset',
    subcontractor: '/kirjaukset',
  }
  const defaultRoute = defaultRoutes[profile.role] ?? '/tilaukset'

  return (
    <Suspense fallback={<LoadingSpinner />}>
      <Routes>
        <Route element={<RoleShell />}>
          <Route
            path="/hallintapaneeli"
            element={
              <ProtectedRoute allowedRoles={['admin', 'dispatcher']}>
                <HallintapaneeliPage />
              </ProtectedRoute>
            }
          />

          <Route path="/tilaukset" element={<TilauksetPage />} />

          <Route
            path="/kalenteri"
            element={
              <ProtectedRoute allowedRoles={['admin', 'dispatcher']}>
                <KalenteriPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/kirjaukset"
            element={
              <ProtectedRoute
                allowedRoles={['admin', 'dispatcher', 'driver', 'subcontractor']}
              >
                <KirjauksetPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/tyoaika"
            element={
              <ProtectedRoute allowedRoles={['admin', 'dispatcher', 'driver']}>
                <TyoaikaPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/arkisto"
            element={
              <ProtectedRoute allowedRoles={['admin', 'dispatcher']}>
                <ArkistoPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/asiakkuudet"
            element={
              <ProtectedRoute allowedRoles={['admin', 'dispatcher']}>
                <AsiakkuudetPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/asiakkuudet/:id"
            element={
              <ProtectedRoute allowedRoles={['admin', 'dispatcher']}>
                <AsiakkuusDetailPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/kalusto"
            element={
              <ProtectedRoute allowedRoles={['admin', 'dispatcher']}>
                <KalustoPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/kalusto/:truckId"
            element={
              <ProtectedRoute allowedRoles={['admin', 'dispatcher']}>
                <KalustoDetailPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/oma-asiakkuus"
            element={
              <ProtectedRoute allowedRoles={['customer']}>
                <OmaAsiakkuusPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/kayttajat"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <KayttajatPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/asetukset"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AsetuksetPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/loki"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <LokiPage />
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<Navigate to={defaultRoute} replace />} />
        </Route>
        <Route path="/tietosuoja" element={<TietosuojaPage />} />
      </Routes>
    </Suspense>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <AppRoutes />
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}
