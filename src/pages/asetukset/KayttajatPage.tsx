import { useCallback, useEffect, useMemo, useState } from 'react'
import { Eye, KeyRound, Plus, ShieldCheck, UserCog } from 'lucide-react'
import Button from '@/components/Button'
import TabBar from '@/components/TabBar'
import { supabase } from '@/lib/supabase'
import type { Asiakkuus, Profile, UserRole } from '@/types/database'
import { ROLE_LABELS } from '@/types/database'
import LoadingSpinner from '@/components/LoadingSpinner'
import ErrorMessage from '@/components/ErrorMessage'
import ConfirmDialog from '@/components/ConfirmDialog'
import Avatar from '@/components/Avatar'
import PageHeader from '@/components/PageHeader'
import EmptyState from '@/components/EmptyState'
import { logAction } from '@/lib/audit'
import { useToast } from '@/lib/use-toast'
import { EmployeeDetailModal } from './EmployeeDetailModal'
import { CreateUserForm, EditUserModal } from './UserModals'

const SCHEDULE_ROLES: ReadonlySet<UserRole> = new Set(['driver', 'subcontractor'])

type RoleFilter = 'all' | UserRole

const ROLE_TABS: { value: RoleFilter; label: string }[] = [
  { value: 'all', label: 'Kaikki' },
  { value: 'admin', label: 'Ylläpitäjät' },
  { value: 'dispatcher', label: 'Ajojärjestelijät' },
  { value: 'customer', label: 'Asiakkaat' },
  { value: 'driver', label: 'Kuljettajat' },
  { value: 'subcontractor', label: 'Alihankkijat' },
]

const ROW_GRID =
  'grid grid-cols-[minmax(220px,1.4fr)_minmax(200px,1.5fr)_140px_minmax(160px,1fr)_120px_140px] gap-3'

export default function KayttajatPage() {
  const { showToast } = useToast()
  const [users, setUsers] = useState<Profile[]>([])
  const [asiakkuudet, setAsiakkuudet] = useState<Asiakkuus[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [editingUser, setEditingUser] = useState<Profile | null>(null)
  const [resettingId, setResettingId] = useState<string | null>(null)
  const [confirmReset, setConfirmReset] = useState<Profile | null>(null)
  const [activeRole, setActiveRole] = useState<RoleFilter>('all')
  const [viewingEmployee, setViewingEmployee] = useState<Profile | null>(null)

  const counts = useMemo(() => {
    const c: Record<RoleFilter, number> = {
      all: users.length,
      admin: 0,
      dispatcher: 0,
      customer: 0,
      driver: 0,
      subcontractor: 0,
    }
    for (const u of users) c[u.role]++
    return c
  }, [users])

  const visibleUsers = useMemo(
    () => (activeRole === 'all' ? users : users.filter((u) => u.role === activeRole)),
    [users, activeRole],
  )

  function sendPasswordReset(u: Profile) {
    setConfirmReset(u)
  }

  async function executePasswordReset() {
    const u = confirmReset
    if (!u) return
    setConfirmReset(null)
    setResettingId(u.id)
    const redirectTo = `${window.location.origin}/`
    const { error: resetErr } = await supabase.auth.resetPasswordForEmail(u.email, { redirectTo })
    setResettingId(null)
    if (resetErr) {
      showToast({ message: 'Nollauslinkin lähetys epäonnistui.' })
      console.error(resetErr)
      return
    }
    logAction('update', 'user', u.id, { action: 'password_reset_sent' })
    showToast({ message: `Nollauslinkki lähetetty osoitteeseen ${u.email}.` })
  }

  const fetchUsers = useCallback(async () => {
    setLoading(true)
    setError(null)

    const { data, error: fetchErr } = await supabase
      .from('profiles')
      .select<string, Profile>('*, asiakkuus:asiakkuudet(id, name)')
      .order('full_name')

    if (fetchErr) {
      setError('Käyttäjien haku epäonnistui')
      console.error(fetchErr)
    } else {
      setUsers(data ?? [])
    }
    setLoading(false)
  }, [])

  const fetchAsiakkuudet = useCallback(async () => {
    const { data } = await supabase
      .from('asiakkuudet')
      .select<string, Asiakkuus>('*')
      .eq('active', true)
      .order('name')
    if (data) setAsiakkuudet(data)
  }, [])

  useEffect(() => {
    Promise.resolve().then(() => {
      void fetchUsers()
      void fetchAsiakkuudet()
    })
  }, [fetchUsers, fetchAsiakkuudet])

  return (
    <div>
      <PageHeader
        title="Käyttäjät"
        subtitle={`${users.length} käyttäjää`}
        actions={
          <Button onClick={() => setShowForm(true)}>
            <Plus size={16} aria-hidden="true" />
            Uusi käyttäjä
          </Button>
        }
      />

      {showForm && (
        <CreateUserForm
          asiakkuudet={asiakkuudet}
          onClose={() => setShowForm(false)}
          onCreated={() => {
            setShowForm(false)
            void fetchUsers()
          }}
        />
      )}

      {editingUser && (
        <EditUserModal
          user={editingUser}
          asiakkuudet={asiakkuudet}
          onClose={() => setEditingUser(null)}
          onSaved={() => {
            setEditingUser(null)
            void fetchUsers()
          }}
        />
      )}

      <div className="mb-4 overflow-x-auto">
        <TabBar
          ariaLabel="Käyttäjäryhmät"
          items={ROLE_TABS.map((t) => ({ ...t, count: counts[t.value] }))}
          value={activeRole}
          onChange={setActiveRole}
        />
      </div>

      {loading && <LoadingSpinner />}
      {error && <ErrorMessage message={error} onRetry={fetchUsers} />}

      {!loading && !error && visibleUsers.length === 0 && (
        <EmptyState
          title="Ei käyttäjiä tässä ryhmässä."
          action={
            <Button variant="ghost" onClick={() => setShowForm(true)}>
              <Plus size={16} aria-hidden="true" />
              Uusi käyttäjä
            </Button>
          }
        />
      )}

      {!loading && !error && visibleUsers.length > 0 && (
        <>
          <div className="hidden overflow-x-auto xl:block">
            <div className="min-w-[980px]">
              <div
                className={`${ROW_GRID} mb-2 px-3 font-display text-small font-semibold text-ink-3`}
              >
                <div>Nimi</div>
                <div>Sähköposti</div>
                <div>Rooli</div>
                <div>Asiakkuus</div>
                <div>Tila</div>
                <div className="text-right">Toiminnot</div>
              </div>

              <div className="space-y-1.5">
                {visibleUsers.map((u) => (
                  <div
                    key={u.id}
                    className={`${ROW_GRID} items-center rounded-lg border border-canvas-border bg-white px-3 py-2 ${
                      u.active ? '' : 'opacity-60'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar name={u.full_name} size={32} />
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate text-small font-medium text-ink">
                          {u.full_name}
                        </span>
                        {u.mfa_required && (
                          <span
                            title="MFA pakollinen"
                            aria-label="MFA pakollinen"
                            className="inline-flex shrink-0 items-center text-ink-3"
                          >
                            <ShieldCheck size={12} aria-hidden="true" />
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="truncate text-small text-ink-2">{u.email}</div>

                    <div className="text-small text-ink-2">{ROLE_LABELS[u.role]}</div>

                    <div className="truncate text-small text-ink-2">
                      {u.asiakkuus?.name ?? <span className="text-ink-3">-</span>}
                    </div>

                    <div>
                      <ActiveStatusDot active={u.active} />
                    </div>

                    <UserRowActions
                      user={u}
                      isResetting={resettingId === u.id}
                      onView={() => setViewingEmployee(u)}
                      onEdit={() => setEditingUser(u)}
                      onResetPassword={() => sendPasswordReset(u)}
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-2 xl:hidden">
            {visibleUsers.map((u) => (
              <div
                key={u.id}
                className={`rounded-lg border border-canvas-border bg-white p-3 ${
                  u.active ? '' : 'opacity-60'
                }`}
              >
                <div className="flex items-start gap-3">
                  <Avatar name={u.full_name} size={36} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-small font-semibold text-ink">
                        {u.full_name}
                      </span>
                      {u.mfa_required && (
                        <span
                          title="MFA pakollinen"
                          aria-label="MFA pakollinen"
                          className="inline-flex shrink-0 items-center text-ink-3"
                        >
                          <ShieldCheck size={12} aria-hidden="true" />
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 truncate text-label text-ink-3">{u.email}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-label text-ink-2">
                      <span>{ROLE_LABELS[u.role]}</span>
                      {u.asiakkuus?.name && (
                        <>
                          <span aria-hidden="true" className="text-ink-3">·</span>
                          <span className="truncate">{u.asiakkuus.name}</span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="shrink-0">
                    <ActiveStatusDot active={u.active} />
                  </div>
                </div>
                <div className="mt-2 flex items-center justify-end gap-0.5 border-t border-canvas-border pt-2">
                  <UserRowActions
                    user={u}
                    isResetting={resettingId === u.id}
                    onView={() => setViewingEmployee(u)}
                    onEdit={() => setEditingUser(u)}
                    onResetPassword={() => sendPasswordReset(u)}
                  />
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <ConfirmDialog
        open={!!confirmReset}
        title="Salasanan nollaus"
        message={`Lähetetäänkö salasanan nollauslinkki osoitteeseen ${confirmReset?.email ?? ''}?`}
        confirmLabel="Lähetä"
        onConfirm={executePasswordReset}
        onCancel={() => setConfirmReset(null)}
      />

      {viewingEmployee && (
        <EmployeeDetailModal
          employee={viewingEmployee}
          onClose={() => setViewingEmployee(null)}
        />
      )}
    </div>
  )
}

function ActiveStatusDot({ active }: { active: boolean }) {
  if (active) {
    return (
      <span className="inline-flex items-center gap-1.5 text-label font-medium text-success">
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-success" />
        Aktiivinen
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-label font-medium text-ink-3">
      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-canvas-border-strong" />
      Poissa
    </span>
  )
}

function UserRowActions({
  user: u,
  isResetting,
  onView,
  onEdit,
  onResetPassword,
}: {
  user: Profile
  isResetting: boolean
  onView: () => void
  onEdit: () => void
  onResetPassword: () => void
}) {
  return (
    <div className="flex shrink-0 items-center justify-end gap-0.5">
      {SCHEDULE_ROLES.has(u.role) && (
        <button
          onClick={onView}
          className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-ink-3 hover:bg-canvas hover:text-ink-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
          title="Näytä aikataulu"
          aria-label={`Näytä käyttäjän ${u.full_name} aikataulu`}
        >
          <Eye size={16} aria-hidden="true" />
        </button>
      )}
      <button
        onClick={onEdit}
        className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-ink-3 hover:bg-canvas hover:text-ink-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
        title="Muokkaa"
        aria-label={`Muokkaa käyttäjää ${u.full_name}`}
      >
        <UserCog size={16} aria-hidden="true" />
      </button>
      <button
        onClick={onResetPassword}
        disabled={isResetting || !u.active}
        className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-ink-3 hover:bg-canvas hover:text-ink-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 disabled:opacity-40"
        title="Lähetä salasanan nollauslinkki"
        aria-label={`Lähetä salasanan nollauslinkki käyttäjälle ${u.full_name}`}
      >
        <KeyRound size={16} aria-hidden="true" />
      </button>
    </div>
  )
}
