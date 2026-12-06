import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronDown, Download, Plus, RefreshCw, SlidersHorizontal } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/use-auth'
import { useToast } from '@/lib/use-toast'
import type { Profile, Tyoaikakirjaus } from '@/types/database'
import LoadingSpinner from '@/components/LoadingSpinner'
import ErrorMessage from '@/components/ErrorMessage'
import { KpiStrip } from '@/components/KpiCard'
import Button from '@/components/Button'
import { fieldClass } from '@/components/FormField'
import PageHeader from '@/components/PageHeader'
import EmptyState from '@/components/EmptyState'
import TabBar from '@/components/TabBar'
import { logAction } from '@/lib/audit'
import { downloadCsv, formatKm } from '@/lib/format'
import { formatWorkHours, workMinutes } from '@/lib/tyoaika'
import { AdminTyoaikaForm } from './AdminTyoaikaForm'
import { AdminTyoaikaList } from './AdminTyoaikaList'

const PAGE_SIZE = 50
const MENNEET_AFTER_DAYS = 7

type ViewMode = 'aktiiviset' | 'menneet'
const VIEW_MODES: { id: ViewMode; label: string }[] = [
  { id: 'aktiiviset', label: 'Aktiiviset' },
  { id: 'menneet', label: 'Menneet' },
]

function isMennyt(entry: Tyoaikakirjaus, cutoffMs: number): boolean {
  if (!entry.approved || !entry.approved_at) return false
  return new Date(entry.approved_at).getTime() < cutoffMs
}

export default function AdminTyoaikaView() {
  const { user } = useAuth()
  const { showToast } = useToast()
  const [entries, setEntries] = useState<Tyoaikakirjaus[]>([])
  const [drivers, setDrivers] = useState<Profile[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [displayLimit, setDisplayLimit] = useState(PAGE_SIZE)
  const [showCreateForm, setShowCreateForm] = useState(false)
  const [viewMode, setViewMode] = useState<ViewMode>('aktiiviset')
  const [cutoffMs, setCutoffMs] = useState(
    () => Date.now() - MENNEET_AFTER_DAYS * 24 * 60 * 60 * 1000,
  )

  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [driverFilter, setDriverFilter] = useState('all')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const activeFilterCount =
    (dateFrom ? 1 : 0) + (dateTo ? 1 : 0) + (driverFilter !== 'all' ? 1 : 0)

  const fetchDrivers = useCallback(async () => {
    const { data } = await supabase
      .from('profiles')
      .select<string, Profile>('id, full_name')
      .eq('role', 'driver')
      .eq('active', true)
      .order('full_name')
    if (data) setDrivers(data)
  }, [])

  const fetchData = useCallback(async () => {
    setLoading(true)
    setError(null)
    setCutoffMs(Date.now() - MENNEET_AFTER_DAYS * 24 * 60 * 60 * 1000)

    let query = supabase
      .from('tyoaikakirjaukset')
      .select<string, Tyoaikakirjaus>(
        '*, driver:profiles!tyoaikakirjaukset_driver_id_fkey(id, full_name)',
      )
      .order('paivamaara', { ascending: false })

    if (dateFrom) query = query.gte('paivamaara', dateFrom)
    if (dateTo) query = query.lte('paivamaara', dateTo)
    if (driverFilter !== 'all') query = query.eq('driver_id', driverFilter)

    const entriesRes = await query

    if (entriesRes.error) {
      setError('Työaikakirjausten haku epäonnistui')
      console.error(entriesRes.error)
    } else {
      setEntries(entriesRes.data ?? [])
    }

    setLoading(false)
  }, [dateFrom, dateTo, driverFilter])

  useEffect(() => {
    Promise.resolve().then(fetchDrivers)
  }, [fetchDrivers])

  useEffect(() => {
    Promise.resolve().then(fetchData)
  }, [fetchData])

  async function toggleApproval(entry: Tyoaikakirjaus) {
    const newApproved = !entry.approved
    const { error: updateError } = await supabase
      .from('tyoaikakirjaukset')
      .update({
        approved: newApproved,
        approved_by: newApproved ? user!.id : null,
        approved_at: newApproved ? new Date().toISOString() : null,
      })
      .eq('id', entry.id)

    if (updateError) {
      console.error('Tyoaika approval update failed:', updateError)
      showToast({ message: 'Hyväksynnän päivitys epäonnistui.' })
      return
    }
    logAction(newApproved ? 'approve' : 'unapprove', 'tyoaika', entry.id)
    void fetchData()
  }

  const visibleEntries = useMemo(() => {
    if (viewMode === 'menneet') return entries.filter((e) => isMennyt(e, cutoffMs))
    return entries.filter((e) => !isMennyt(e, cutoffMs))
  }, [entries, viewMode, cutoffMs])

  const counts = useMemo(() => {
    let menneet = 0
    for (const e of entries) if (isMennyt(e, cutoffMs)) menneet += 1
    return { aktiiviset: entries.length - menneet, menneet }
  }, [entries, cutoffMs])

  const stats = useMemo(() => {
    let totalMinutes = 0
    let totalKm = 0
    let approvedCount = 0
    for (const e of visibleEntries) {
      totalMinutes += workMinutes(e.start_time, e.end_time, e.break_minutes)
      totalKm += e.total_km ?? 0
      if (e.approved) approvedCount += 1
    }
    return {
      count: visibleEntries.length,
      totalHours: Math.floor(totalMinutes / 60),
      totalMins: totalMinutes % 60,
      totalKm,
      approvedCount,
      pendingCount: visibleEntries.length - approvedCount,
    }
  }, [visibleEntries])

  function exportCSV() {
    if (visibleEntries.length === 0) return

    const headers = [
      'Päivämäärä',
      'Kuljettaja',
      'Aloitus',
      'Lopetus',
      'Tauot (min)',
      'Työaika',
      'Kilometrit',
      'Hyväksytty',
      'Lisätiedot',
    ]

    const rows = visibleEntries.map((e) => [
      e.paivamaara,
      e.driver?.full_name ?? '',
      e.start_time.slice(0, 5),
      e.end_time.slice(0, 5),
      e.break_minutes,
      formatWorkHours(e.start_time, e.end_time, e.break_minutes),
      e.total_km?.toString() ?? '',
      e.approved ? 'Kyllä' : 'Ei',
      e.notes ?? '',
    ])

    downloadCsv(
      `tyoaika_${dateFrom || 'alku'}_${dateTo || 'loppu'}_${new Date().toISOString().split('T')[0]}.csv`,
      headers,
      rows,
    )
  }

  const pendingApproval = entries.filter((e) => !e.approved).length

  return (
    <div>
      <PageHeader
        title="Työaikakirjaukset"
        subtitle={
          pendingApproval > 0
            ? `${pendingApproval} hyväksyttävänä · ${entries.length} yhteensä`
            : `${entries.length} kirjausta`
        }
        actions={
          <>
            <Button
              variant="ghost"
              onClick={() => setFiltersOpen((v) => !v)}
              aria-expanded={filtersOpen}
              title="Suodattimet"
            >
              <SlidersHorizontal size={14} aria-hidden="true" />
              Suodattimet
              {activeFilterCount > 0 && (
                <span className="ml-1 rounded-full bg-ink px-1.5 text-label font-semibold tabular-nums text-white">
                  {activeFilterCount}
                </span>
              )}
              <ChevronDown
                size={12}
                aria-hidden="true"
                className={`transition-transform ${filtersOpen ? 'rotate-180' : ''}`}
              />
            </Button>
            <Button
              variant="icon"
              onClick={fetchData}
              disabled={loading}
              title="Päivitä"
              aria-label="Päivitä"
            >
              <RefreshCw size={16} aria-hidden="true" className={loading ? 'animate-spin' : ''} />
            </Button>
            <Button
              variant="ghost"
              onClick={exportCSV}
              disabled={visibleEntries.length === 0}
            >
              <Download size={14} aria-hidden="true" />
              CSV
            </Button>
            <Button
              variant="primary"
              onClick={() => setShowCreateForm(true)}
              disabled={drivers.length === 0}
            >
              <Plus size={16} aria-hidden="true" />
              Uusi kirjaus
            </Button>
          </>
        }
      />

      <KpiStrip
        items={[
          {
            label: 'Yhteensä tunnit',
            value: `${stats.totalHours}h${stats.totalMins > 0 ? ` ${stats.totalMins}min` : ''}`,
          },
          {
            label: 'Kilometrit',
            value: formatKm(stats.totalKm),
          },
          { label: 'Kirjauksia', value: stats.count },
          { label: 'Odottaa', value: stats.pendingCount, emphasis: 'attention' },
        ]}
      />

      <div className="mb-3">
        <TabBar<ViewMode>
          ariaLabel="Näkymä"
          items={VIEW_MODES.map((m) => ({ value: m.id, label: m.label, count: counts[m.id] }))}
          value={viewMode}
          onChange={(v) => {
            setViewMode(v)
            setDisplayLimit(PAGE_SIZE)
          }}
        />
      </div>

      {filtersOpen && (
        <div className="mb-3 flex flex-wrap items-end gap-3 rounded-lg border border-canvas-border bg-white p-3">
          <label className="block">
            <span className="mb-1 block text-label font-medium text-ink-2">Alkaen</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className={fieldClass}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-label font-medium text-ink-2">Päättyen</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className={fieldClass}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-label font-medium text-ink-2">Kuljettaja</span>
            <select
              value={driverFilter}
              onChange={(e) => setDriverFilter(e.target.value)}
              className={fieldClass}
            >
              <option value="all">Kaikki</option>
              {drivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.full_name}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {loading && <LoadingSpinner />}
      {error && <ErrorMessage message={error} onRetry={fetchData} />}

      {!loading && !error && visibleEntries.length === 0 && (
        <EmptyState
          title={
            viewMode === 'menneet'
              ? 'Ei vanhoja kirjauksia.'
              : `Ei työaikakirjauksia${dateFrom || dateTo ? ' valitulla aikavälillä' : ''}.`
          }
          hint="Kuljettajat kirjaavat työaikansa omalla Työaika-välilehdellään."
        />
      )}

      {!loading && visibleEntries.length > 0 && (
        <AdminTyoaikaList
          entries={visibleEntries.slice(0, displayLimit)}
          onToggleApproval={(entry) => void toggleApproval(entry)}
        />
      )}

      {visibleEntries.length > displayLimit && (
        <Button
          variant="ghost"
          onClick={() => setDisplayLimit((l) => l + PAGE_SIZE)}
          className="mt-4 w-full"
        >
          Näytä lisää ({visibleEntries.length - displayLimit} jäljellä)
        </Button>
      )}

      {showCreateForm && (
        <AdminTyoaikaForm
          drivers={drivers}
          onClose={() => setShowCreateForm(false)}
          onSaved={() => {
            setShowCreateForm(false)
            void fetchData()
          }}
        />
      )}
    </div>
  )
}
