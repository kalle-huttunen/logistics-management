import { useCallback, useEffect, useMemo, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { LogOut, Timer, Truck } from 'lucide-react'
import { useAuth } from '@/lib/use-auth'
import { supabase } from '@/lib/supabase'
import { workMinutes } from '@/lib/tyoaika'
import TabBar from '@/components/TabBar'

type DriverTab = 'tilaukset' | 'kirjaukset' | 'tyoaika'

const TAB_PATHS: Record<DriverTab, string> = {
  tilaukset: '/tilaukset',
  kirjaukset: '/kirjaukset',
  tyoaika: '/tyoaika',
}

// Greeting date: capitalized weekday abbrev + d.M.yyyy like every other
// date in the app ("Su 19.4.2026"). Stable in Europe/Helsinki.
const GREETING_DATE_FMT = new Intl.DateTimeFormat('fi-FI', {
  timeZone: 'Europe/Helsinki',
  weekday: 'short',
  day: 'numeric',
  month: 'numeric',
  year: 'numeric',
})

function formatGreetingDate(d: Date): string {
  // Intl returns e.g. "su 19.4.2026"; uppercase the weekday.
  const raw = GREETING_DATE_FMT.format(d)
  return raw.charAt(0).toUpperCase() + raw.slice(1)
}

function firstName(fullName: string | null | undefined): string {
  if (!fullName) return ''
  const trimmed = fullName.trim()
  if (!trimmed) return ''
  return trimmed.split(/\s+/)[0]
}

function formatElapsed(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60)
  const mins = totalMinutes % 60
  return mins > 0 ? `${hours}h ${mins}min` : `${hours}h`
}

export default function DriverTabShell() {
  const { user, profile, signOut } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [keikatToday, setKeikatToday] = useState(0)
  const [tyoaikaMinutes, setTyoaikaMinutes] = useState(0)
  // Drive a once-a-minute re-render so the date subline and the työaika
  // pill stay current without a manual refresh.
  const [now, setNow] = useState(() => new Date())

  const isSubcontractor = profile?.role === 'subcontractor'

  const todayKey = useMemo(
    () => now.toLocaleDateString('en-CA', { timeZone: 'Europe/Helsinki' }),
    [now],
  )

  // Active tab from URL — the only path that should also match arbitrary
  // sub-routes is /tilaukset (detail views), but driver pages are flat today.
  const activeTab: DriverTab = (() => {
    if (location.pathname.startsWith('/kirjaukset')) return 'kirjaukset'
    if (location.pathname.startsWith('/tyoaika')) return 'tyoaika'
    return 'tilaukset'
  })()

  const fetchCounts = useCallback(async () => {
    if (!user) return

    // Today's keikkamäärä — non-archived, non-kirjattu orders assigned to
    // this driver. Same definition the topbar shows in the greeting subline
    // and the Tilaukset tab count.
    const ordersRes = await supabase
      .from('orders')
      .select('id, status', { count: 'exact', head: false })
      .eq('driver_id', user.id)
      .eq('requested_date', todayKey)
      .is('deleted_at', null)
      .neq('status', 'kirjattu')

    if (!ordersRes.error) {
      setKeikatToday(ordersRes.data?.length ?? 0)
    }

    // Sum today's completed työaikakirjaukset for this driver.
    // The schema has no "active session" (no nullable end_time), so the
    // pill displays the sum of today's recorded sessions.
    const tyoaikaRes = await supabase
      .from('tyoaikakirjaukset')
      .select('start_time, end_time, break_minutes')
      .eq('driver_id', user.id)
      .eq('paivamaara', todayKey)

    if (!tyoaikaRes.error && tyoaikaRes.data) {
      const total = tyoaikaRes.data.reduce(
        (sum, row) =>
          sum + workMinutes(row.start_time, row.end_time, row.break_minutes ?? 0),
        0,
      )
      setTyoaikaMinutes(total)
    }
  }, [user, todayKey])

  useEffect(() => {
    Promise.resolve().then(fetchCounts)
  }, [fetchCounts])

  // Refresh once a minute: keeps the keikkamäärä in sync with new status
  // changes (e.g. another tab marks one kirjattu) and updates the date if
  // the user keeps the tab open across midnight.
  useEffect(() => {
    const id = window.setInterval(() => {
      setNow(new Date())
      void fetchCounts()
    }, 60_000)
    return () => window.clearInterval(id)
  }, [fetchCounts])

  const tabItems: { value: DriverTab; label: string; count?: number }[] = [
    { value: 'tilaukset', label: 'Tilaukset', count: keikatToday },
    { value: 'kirjaukset', label: 'Kirjaukset' },
  ]
  if (!isSubcontractor) {
    tabItems.push({ value: 'tyoaika', label: 'Työaika' })
  }

  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      {/* Topbar */}
      <header className="flex items-center gap-3 border-b border-canvas-border bg-white px-4 py-2.5 sm:px-5 sm:py-3">
        <div className="flex shrink-0 items-center gap-1.5">
          <Truck size={20} className="text-brand-800" aria-hidden="true" />
          <span className="hidden font-display text-title font-semibold text-brand-800 sm:inline">
            Example Logistics
          </span>
        </div>
        <span className="hidden h-8 w-px bg-canvas-border sm:block" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-body font-semibold leading-tight text-ink">
            Hei, {firstName(profile?.full_name)}
          </div>
          <div className="truncate text-small tabular-nums text-ink-3">
            {formatGreetingDate(now)} · {keikatToday}{' '}
            {keikatToday === 1 ? 'keikka' : 'keikkaa'} tänään
          </div>
        </div>
        <div
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-canvas-border px-3 py-1 text-small font-semibold tabular-nums text-ink-2"
          aria-label={`Työaika ${formatElapsed(tyoaikaMinutes)}`}
        >
          <Timer size={14} aria-hidden="true" className="text-ink-3" />
          Työaika {formatElapsed(tyoaikaMinutes)}
        </div>
        <button
          type="button"
          onClick={signOut}
          aria-label="Kirjaudu ulos"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-ink-2 hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-800"
        >
          <LogOut size={18} aria-hidden="true" />
        </button>
      </header>

      {/* Tab strip */}
      <div className="border-b border-canvas-border bg-white px-2 sm:px-3">
        <TabBar
          items={tabItems}
          value={activeTab}
          onChange={(v) => navigate(TAB_PATHS[v])}
          ariaLabel="Kuljettajan välilehdet"
        />
      </div>

      <main className="flex-1 overflow-auto p-4">
        <Outlet />
      </main>
    </div>
  )
}
