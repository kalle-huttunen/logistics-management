import { useEffect, useState, type FormEvent } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '@/lib/use-auth'
import { supabase } from '@/lib/supabase'
import type { UserRole } from '@/types/database'
import {
  LayoutDashboard,
  ClipboardList,
  CalendarDays,
  FileText,
  Settings,
  Users,
  LogOut,
  Truck,
  Building2,
  Archive,
  Timer,
  ChevronDown,
  KeyRound,
  ScrollText,
  Menu,
  X,
} from 'lucide-react'
import ErrorMessage from '@/components/ErrorMessage'
import Modal from '@/components/Modal'
import Avatar from '@/components/Avatar'
import Button from '@/components/Button'
import { fieldClass } from '@/components/FormField'
import { ROLE_LABELS } from '@/types/database'

interface TabDef {
  path: string
  label: string
  icon: React.ReactNode
  roles: UserRole[]
}

const TABS: TabDef[] = [
  {
    path: '/hallintapaneeli',
    label: 'Paneeli',
    icon: <LayoutDashboard size={20} />,
    roles: ['admin', 'dispatcher'],
  },
  {
    path: '/tilaukset',
    label: 'Tilaukset',
    icon: <ClipboardList size={20} />,
    roles: ['customer', 'driver', 'subcontractor'],
  },
  {
    path: '/kalenteri',
    label: 'Kalenteri',
    icon: <CalendarDays size={20} />,
    roles: ['admin', 'dispatcher'],
  },
  {
    path: '/kirjaukset',
    label: 'Kirjaukset',
    icon: <FileText size={20} />,
    roles: ['admin', 'dispatcher', 'driver', 'subcontractor'],
  },
  {
    path: '/tyoaika',
    label: 'Työaika',
    icon: <Timer size={20} />,
    roles: ['admin', 'dispatcher', 'driver'],
  },
  {
    path: '/arkisto',
    label: 'Arkisto',
    icon: <Archive size={20} />,
    roles: ['admin', 'dispatcher'],
  },
  {
    path: '/asiakkuudet',
    label: 'Asiakkuudet',
    icon: <Building2 size={20} />,
    roles: ['admin', 'dispatcher'],
  },
  {
    path: '/oma-asiakkuus',
    label: 'Yritys',
    icon: <Building2 size={20} />,
    roles: ['customer'],
  },
  {
    path: '/kalusto',
    label: 'Kalusto',
    icon: <Truck size={20} />,
    roles: ['admin', 'dispatcher'],
  },
  {
    path: '/kayttajat',
    label: 'Käyttäjät',
    icon: <Users size={20} />,
    roles: ['admin'],
  },
  {
    path: '/loki',
    label: 'Loki',
    icon: <ScrollText size={20} />,
    roles: ['admin'],
  },
  {
    path: '/asetukset',
    label: 'Asetukset',
    icon: <Settings size={20} />,
    roles: ['admin'],
  },
]

// Active nav item: 2 px oxblood bar on the left edge (colour set per state).
const NAV_ACTIVE_BAR =
  "before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:content-['']"

export default function TabShell() {
  const { profile, signOut } = useAuth()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [passwordOpen, setPasswordOpen] = useState(false)

  const visibleTabs = TABS.filter(
    (tab) => profile && tab.roles.includes(profile.role)
  )

  const currentTab = visibleTabs.find((t) =>
    location.pathname.startsWith(t.path)
  )

  // Close drawer or user menu on Escape; lock body scroll while drawer is open.
  useEffect(() => {
    if (!drawerOpen && !menuOpen) return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setDrawerOpen(false)
        setMenuOpen(false)
      }
    }
    const prevOverflow = document.body.style.overflow
    if (drawerOpen) document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      if (drawerOpen) document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [drawerOpen, menuOpen])

  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      {/* Top bar: white with a hairline; the wordmark carries the brand. */}
      <header className="flex items-center justify-between gap-2 border-b border-canvas-border bg-white px-3 py-1">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Avaa valikko"
            className="-ml-1 inline-flex h-11 w-11 items-center justify-center rounded-lg text-ink-2 hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-800 sm:hidden"
          >
            <Menu size={20} aria-hidden="true" />
          </button>
          <Truck size={20} className="shrink-0 text-brand-800" aria-hidden="true" />
          <span className="font-display text-title font-semibold tracking-[0.01em] text-brand-800">Example Logistics</span>
          {currentTab && (
            <>
              <span className="h-4 w-px bg-canvas-border-strong" aria-hidden="true" />
              <span className="truncate text-body text-ink-3">
                {currentTab.label}
              </span>
            </>
          )}
        </div>
        <div className="relative shrink-0">
          <button
            onClick={() => setMenuOpen(!menuOpen)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label="Käyttäjävalikko"
            className="flex min-h-11 items-center gap-2 rounded-lg px-2 py-1 text-ink-2 hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-800"
          >
            {profile && <Avatar name={profile.full_name} size={28} />}
            <span className="hidden flex-col items-start leading-tight sm:flex">
              <span className="max-w-[160px] truncate text-small font-semibold text-ink">
                {profile?.full_name}
              </span>
              {profile && (
                <span className="text-label text-ink-3">
                  {ROLE_LABELS[profile.role]}
                </span>
              )}
            </span>
            <ChevronDown size={14} aria-hidden="true" className="text-ink-3" />
          </button>
          {menuOpen && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setMenuOpen(false)}
              />
              <div role="menu" className="absolute right-0 top-full z-50 mt-1 w-52 rounded-lg border border-canvas-border bg-white py-1 shadow-raised">
                <button
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false)
                    setPasswordOpen(true)
                  }}
                  className="flex min-h-11 w-full items-center gap-2 px-3 py-2.5 text-body text-ink-2 hover:bg-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-800"
                >
                  <KeyRound size={14} aria-hidden="true" />
                  Vaihda salasana
                </button>
                <button
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false)
                    signOut()
                  }}
                  className="flex min-h-11 w-full items-center gap-2 px-3 py-2.5 text-body text-danger hover:bg-danger-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-800"
                >
                  <LogOut size={14} aria-hidden="true" />
                  Kirjaudu ulos
                </button>
              </div>
            </>
          )}
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar: stacked icon + 12px label on tablets/small laptops (sm-xl) so touch
            devices like iPad never rely on hover tooltips; inline row at xl+. */}
        <aside className="hidden w-20 shrink-0 flex-col border-r border-canvas-border bg-white sm:flex xl:w-44">
          <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-1.5 py-2 xl:px-2 xl:py-3">
            {visibleTabs.map((tab) => (
              <NavLink
                key={tab.path}
                to={tab.path}
                className={({ isActive }) =>
                  `relative flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-md px-1 py-1.5 text-center transition-colors duration-150 xl:min-h-11 xl:flex-row xl:justify-start xl:gap-2.5 xl:px-3 xl:py-0 xl:text-left xl:text-body lg:pointer-fine:xl:min-h-9 ${NAV_ACTIVE_BAR} ${
                    isActive
                      ? 'bg-brand-50 font-semibold text-brand-800 before:bg-brand-800'
                      : 'text-ink-2 hover:bg-canvas hover:text-ink'
                  }`
                }
              >
                {tab.icon}
                <span className="max-w-full truncate text-label leading-tight xl:text-body">
                  {tab.label}
                </span>
              </NavLink>
            ))}
          </nav>
        </aside>

        <main className="flex-1 overflow-auto p-3 xl:p-4">
          <Outlet />
        </main>
      </div>

      {/* Mobile drawer — slides in from left */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 sm:hidden">
          <div
            className="absolute inset-0 bg-black/50"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Päävalikko"
            className="safe-area-bottom absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-white shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-canvas-border px-4 py-2">
              <div className="flex items-center gap-2">
                <Truck size={22} className="text-brand-800" aria-hidden="true" />
                <span className="font-display text-title font-semibold text-brand-800">Example Logistics</span>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Sulje valikko"
                className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-ink-2 hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-800"
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto p-2">
              {visibleTabs.map((tab) => (
                <NavLink
                  key={tab.path}
                  to={tab.path}
                  onClick={() => setDrawerOpen(false)}
                  className={({ isActive }) =>
                    `relative flex min-h-11 items-center gap-2.5 rounded-md px-3 text-body transition-colors duration-150 ${NAV_ACTIVE_BAR} ${
                      isActive
                        ? 'bg-brand-50 font-semibold text-brand-800 before:bg-brand-800'
                        : 'text-ink-2 hover:bg-canvas hover:text-ink'
                    }`
                  }
                >
                  {tab.icon}
                  <span className="truncate">{tab.label}</span>
                </NavLink>
              ))}
            </nav>
            {profile && (
              <div className="flex items-center gap-2.5 border-t border-canvas-border px-3 py-3">
                <Avatar name={profile.full_name} size={32} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-body font-semibold text-ink">
                    {profile.full_name}
                  </div>
                  <div className="truncate text-small text-ink-3">
                    {ROLE_LABELS[profile.role]}
                  </div>
                </div>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Password change modal */}
      {passwordOpen && (
        <PasswordChangeModal onClose={() => setPasswordOpen(false)} />
      )}
    </div>
  )
}

function PasswordChangeModal({ onClose }: { onClose: () => void }) {
  const [password, setPassword] = useState('')
  const [confirmPw, setConfirmPw] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [success, setSuccess] = useState(false)
  const newPwId = 'tabshell-new-password'
  const confirmPwId = 'tabshell-confirm-password'

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)

    if (password.length < 12) {
      setError('Salasanan tulee olla vähintään 12 merkkiä')
      return
    }
    if (password !== confirmPw) {
      setError('Salasanat eivät täsmää')
      return
    }

    setSubmitting(true)
    const { error: updateError } = await supabase.auth.updateUser({ password })
    setSubmitting(false)

    if (updateError) {
      setError('Salasanan päivitys epäonnistui: ' + updateError.message)
      return
    }

    setSuccess(true)
    setTimeout(onClose, 1500)
  }

  return (
    <Modal open onClose={onClose} title="Vaihda salasana" size="sm">
      {success ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg bg-success-bg p-4 text-center text-body text-success"
        >
          Salasana vaihdettu onnistuneesti!
        </div>
      ) : (
        <>
          {error && <ErrorMessage message={error} />}

          <form onSubmit={handleSubmit} className="mt-1 space-y-3">
            <div>
              <label
                htmlFor={newPwId}
                className="mb-1 block text-small font-medium text-ink-2"
              >
                Uusi salasana
              </label>
              <input
                id={newPwId}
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
              <label
                htmlFor={confirmPwId}
                className="mb-1 block text-small font-medium text-ink-2"
              >
                Vahvista salasana
              </label>
              <input
                id={confirmPwId}
                name="confirm-password"
                type="password"
                autoComplete="new-password"
                required
                minLength={12}
                value={confirmPw}
                onChange={(e) => setConfirmPw(e.target.value)}
                className={fieldClass}
              />
            </div>

            <Button type="submit" disabled={submitting} className="w-full lg:pointer-fine:min-h-11">
              {submitting ? 'Tallennetaan…' : 'Tallenna salasana'}
            </Button>
          </form>
        </>
      )}
    </Modal>
  )
}
