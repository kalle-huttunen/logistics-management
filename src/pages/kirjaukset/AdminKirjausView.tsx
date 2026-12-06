import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronDown, Download, Plus, RefreshCw, SlidersHorizontal } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import type { AsiakkuusRef, Kirjaus, KirjausTyyppi, Profile } from '@/types/database'
import { KIRJAUS_TYYPPI_LABELS } from '@/types/database'
import LoadingSpinner from '@/components/LoadingSpinner'
import ErrorMessage from '@/components/ErrorMessage'
import { KpiStrip } from '@/components/KpiCard'
import ConfirmDialog from '@/components/ConfirmDialog'
import Button from '@/components/Button'
import { fieldClass } from '@/components/FormField'
import PageHeader from '@/components/PageHeader'
import EmptyState from '@/components/EmptyState'
import TabBar from '@/components/TabBar'
import { downloadCsv, formatEuro } from '@/lib/format'
import { setKirjausApproval } from '@/lib/kirjaukset'
import { archiveOrder as archiveOrderLib, unarchiveOrder as unarchiveOrderLib } from '@/lib/orders'
import { useToast } from '@/lib/use-toast'
import {
  AdminKirjausForm,
  EditKirjausModal,
  type EligibleOrderRef,
} from './AdminKirjausModals'
import { KirjausCard, KirjausTableRow } from './AdminKirjausRow'

const PAGE_SIZE = 50
const MENNEET_AFTER_DAYS = 7

type ViewMode = 'aktiiviset' | 'menneet'
const VIEW_MODES: { id: ViewMode; label: string }[] = [
  { id: 'aktiiviset', label: 'Aktiiviset' },
  { id: 'menneet', label: 'Menneet' },
]

function isMennyt(k: Kirjaus, cutoffMs: number): boolean {
  if (!k.approved) return false
  if (k.fennoa_status !== 'sent' && k.fennoa_status !== 'approved') return false
  const ts = k.fennoa_synced_at ?? k.created_at
  return new Date(ts).getTime() < cutoffMs
}

export default function AdminKirjausView() {
  const { showToast } = useToast()
  const [kirjaukset, setKirjaukset] = useState<Kirjaus[]>([])
  const [eligibleOrders, setEligibleOrders] = useState<EligibleOrderRef[]>([])
  const [drivers, setDrivers] = useState<Profile[]>([])
  const [asiakkuudet, setAsiakkuudet] = useState<AsiakkuusRef[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [displayLimit, setDisplayLimit] = useState(PAGE_SIZE)
  const [showCreateForm, setShowCreateForm] = useState(false)
  const [editTarget, setEditTarget] = useState<Kirjaus | null>(null)
  const [unapproveTarget, setUnapproveTarget] = useState<Kirjaus | null>(null)

  const [viewMode, setViewMode] = useState<ViewMode>('aktiiviset')
  const [cutoffMs, setCutoffMs] = useState(
    () => Date.now() - MENNEET_AFTER_DAYS * 24 * 60 * 60 * 1000,
  )
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [driverFilter, setDriverFilter] = useState('all')
  const [asiakkuusFilter, setAsiakkuusFilter] = useState('all')
  const [tyyppiFilter, setTyyppiFilter] = useState<'all' | KirjausTyyppi>('all')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const activeFilterCount =
    (dateFrom ? 1 : 0) +
    (dateTo ? 1 : 0) +
    (driverFilter !== 'all' ? 1 : 0) +
    (asiakkuusFilter !== 'all' ? 1 : 0) +
    (tyyppiFilter !== 'all' ? 1 : 0)

  const fetchKirjaukset = useCallback(async () => {
    setLoading(true)
    setError(null)
    setCutoffMs(Date.now() - MENNEET_AFTER_DAYS * 24 * 60 * 60 * 1000)

    const [kirjauksetRes, ordersRes, driversRes, asiakkuudetRes] = await Promise.all([
      supabase
        .from('kirjaukset')
        .select<string, Kirjaus>(
          '*, order:orders(id, code, cargo_description, customer_id, archived, deleted_at, truck_id, asiakkuus_id, asiakkuus_route_id, asiakkuus_route:asiakkuus_routes(name, pickup_address, delivery_address), asiakkuus:asiakkuudet(id, name), customer:profiles!orders_customer_id_fkey(full_name), truck:trucks(id, rekisterinumero, merkki)), driver:profiles!kirjaukset_driver_id_fkey(id, full_name), truck:trucks(id, rekisterinumero, merkki)',
        )
        .order('created_at', { ascending: false }),
      supabase
        .from('orders')
        .select<string, EligibleOrderRef>(
          'id, code, requested_date, driver_id, truck_id, asiakkuus_route_id, asiakkuus_route:asiakkuus_routes(name, pickup_address, delivery_address), driver:profiles!orders_driver_id_fkey(id, full_name), truck:trucks(id, rekisterinumero, merkki)',
        )
        .eq('archived', false)
        .is('deleted_at', null)
        .not('driver_id', 'is', null)
        .order('requested_date', { ascending: false }),
      supabase
        .from('profiles')
        .select<string, Profile>('id, full_name')
        .in('role', ['driver', 'subcontractor'])
        .eq('active', true)
        .order('full_name'),
      supabase
        .from('asiakkuudet')
        .select<string, AsiakkuusRef>('id, name')
        .eq('active', true)
        .order('name'),
    ])

    if (kirjauksetRes.error) {
      setError('Kirjausten haku epäonnistui')
      console.error(kirjauksetRes.error)
    } else {
      const allKirjaukset = kirjauksetRes.data ?? []
      const active = allKirjaukset.filter(
        (k) => !k.order?.archived && !k.order?.deleted_at,
      )
      setKirjaukset(active)

      if (ordersRes.data) {
        const kirjattuOrderIds = new Set(allKirjaukset.map((k) => k.order_id))
        const eligible = ordersRes.data.filter((o) => !kirjattuOrderIds.has(o.id))
        setEligibleOrders(eligible)
      }
    }

    if (driversRes.data) setDrivers(driversRes.data)
    if (asiakkuudetRes.data) setAsiakkuudet(asiakkuudetRes.data)
    setLoading(false)
  }, [])

  useEffect(() => {
    Promise.resolve().then(fetchKirjaukset)
  }, [fetchKirjaukset])

  async function executeToggleApproval(id: string, currentApproved: boolean) {
    const res = await setKirjausApproval(id, !currentApproved)
    if (!res.ok) {
      showToast({ message: 'Hyväksynnän päivitys epäonnistui.' })
      return
    }
    fetchKirjaukset()
  }

  function requestToggleApproval(k: Kirjaus) {
    if (k.approved && k.fennoa_invoice_id) {
      setUnapproveTarget(k)
      return
    }
    void executeToggleApproval(k.id, k.approved)
  }

  async function archiveOrder(orderId: string) {
    const res = await archiveOrderLib(orderId)
    if (!res.ok) {
      showToast({ message: 'Tilauksen arkistointi epäonnistui.' })
      return
    }
    fetchKirjaukset()
    showToast({
      message: 'Tilaus arkistoitu.',
      action: {
        label: 'Kumoa',
        onClick: async () => {
          const undo = await unarchiveOrderLib(orderId)
          if (!undo.ok) {
            showToast({ message: 'Tilauksen palautus epäonnistui.' })
            return
          }
          fetchKirjaukset()
        },
      },
    })
  }

  const filtered = useMemo(() => {
    return kirjaukset.filter((k) => {
      if (dateFrom && k.paivamaara < dateFrom) return false
      if (dateTo && k.paivamaara > dateTo) return false
      if (driverFilter !== 'all' && k.driver_id !== driverFilter) return false
      if (asiakkuusFilter !== 'all' && k.order?.asiakkuus_id !== asiakkuusFilter) {
        return false
      }
      if (tyyppiFilter !== 'all' && k.tyyppi !== tyyppiFilter) return false
      return true
    })
  }, [kirjaukset, dateFrom, dateTo, driverFilter, asiakkuusFilter, tyyppiFilter])

  const visibleKirjaukset = useMemo(() => {
    return viewMode === 'menneet'
      ? filtered.filter((k) => isMennyt(k, cutoffMs))
      : filtered.filter((k) => !isMennyt(k, cutoffMs))
  }, [filtered, viewMode, cutoffMs])

  const counts = useMemo(() => {
    let menneet = 0
    for (const k of filtered) if (isMennyt(k, cutoffMs)) menneet += 1
    return { aktiiviset: filtered.length - menneet, menneet }
  }, [filtered, cutoffMs])

  const stats = useMemo(() => {
    let totalE = 0
    let pending = 0
    let inFennoa = 0
    for (const k of visibleKirjaukset) {
      totalE += k.total_price ?? 0
      if (!k.approved) pending += 1
      if (k.fennoa_status === 'sent' || k.fennoa_status === 'approved') {
        inFennoa += 1
      }
    }
    return {
      totalE,
      count: visibleKirjaukset.length,
      pending,
      inFennoa,
    }
  }, [visibleKirjaukset])

  function exportCSV() {
    const approved = visibleKirjaukset.filter((k) => k.approved)
    if (approved.length === 0) return

    const headers = [
      'Päivämäärä',
      'Koodi',
      'Tyyppi',
      'Kuski',
      'Asiakkuus',
      'Reitti',
      'Nouto',
      'Toimitus',
      'Rahti',
      'Yksikköhinta',
      'Hinta yhteensä',
      'Fennoa lasku',
    ]

    const rows = approved.map((k) => [
      k.paivamaara,
      k.koodi,
      KIRJAUS_TYYPPI_LABELS[k.tyyppi],
      k.driver?.full_name ?? '',
      k.order?.asiakkuus?.name ?? '',
      k.order?.asiakkuus_route?.name ?? '',
      k.order?.asiakkuus_route?.pickup_address ?? '',
      k.order?.asiakkuus_route?.delivery_address ?? '',
      k.order?.cargo_description ?? '',
      k.unit_price?.toFixed(2) ?? '',
      k.total_price?.toFixed(2) ?? '',
      k.fennoa_invoice_no ?? '',
    ])

    downloadCsv(
      `kirjaukset_${new Date().toISOString().split('T')[0]}.csv`,
      headers,
      rows,
    )
  }

  const pendingCount = kirjaukset.filter((k) => !k.approved).length

  return (
    <div>
      <PageHeader
        title="Kirjaukset"
        subtitle={
          loading
            ? ' '
            : pendingCount > 0
              ? `${pendingCount} hyväksyttävänä · ${kirjaukset.length} yhteensä`
              : `${kirjaukset.length} kirjausta`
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
              onClick={fetchKirjaukset}
              disabled={loading}
              title="Päivitä"
              aria-label="Päivitä kirjaukset"
            >
              <RefreshCw size={16} aria-hidden="true" className={loading ? 'animate-spin' : ''} />
            </Button>
            <Button
              variant="ghost"
              onClick={exportCSV}
              disabled={visibleKirjaukset.filter((k) => k.approved).length === 0}
            >
              <Download size={16} aria-hidden="true" />
              CSV
            </Button>
            <Button
              variant="primary"
              onClick={() => setShowCreateForm(true)}
              disabled={eligibleOrders.length === 0}
              title={eligibleOrders.length === 0 ? 'Ei kirjattavia keikkoja' : undefined}
            >
              <Plus size={16} aria-hidden="true" />
              Uusi kirjaus
            </Button>
          </>
        }
      />

      <KpiStrip
        items={[
          { label: 'Yhteensä', value: formatEuro(stats.totalE) },
          { label: 'Kirjauksia', value: stats.count },
          { label: 'Hyväksyttävänä', value: stats.pending, emphasis: 'attention' },
          { label: 'Fennoassa', value: stats.inFennoa },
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
                <option key={d.id} value={d.id}>{d.full_name}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-label font-medium text-ink-2">Asiakkuus</span>
            <select
              value={asiakkuusFilter}
              onChange={(e) => setAsiakkuusFilter(e.target.value)}
              className={fieldClass}
            >
              <option value="all">Kaikki</option>
              {asiakkuudet.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-label font-medium text-ink-2">Tyyppi</span>
            <select
              value={tyyppiFilter}
              onChange={(e) => setTyyppiFilter(e.target.value as 'all' | KirjausTyyppi)}
              className={fieldClass}
            >
              <option value="all">Kaikki</option>
              {Object.entries(KIRJAUS_TYYPPI_LABELS).map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
          </label>
        </div>
      )}

      {loading && <LoadingSpinner />}
      {error && <ErrorMessage message={error} onRetry={fetchKirjaukset} />}

      {!loading && !error && visibleKirjaukset.length === 0 && (
        <EmptyState
          title={viewMode === 'menneet' ? 'Ei vanhoja kirjauksia.' : 'Ei kirjauksia.'}
          hint={
            activeFilterCount > 0
              ? 'Suodattimet rajaavat näkymää. Tyhjennä ne nähdäksesi kaikki.'
              : 'Kirjaukset syntyvät, kun kuljettaja kirjaa puretun keikan.'
          }
          action={
            viewMode !== 'menneet' && eligibleOrders.length > 0 ? (
              <Button onClick={() => setShowCreateForm(true)}>
                <Plus size={16} aria-hidden="true" />
                Uusi kirjaus
              </Button>
            ) : undefined
          }
        />
      )}

      {!loading && visibleKirjaukset.length > 0 && (
        <>
          <div className="hidden overflow-x-auto rounded-[var(--radius-card)] border border-canvas-border bg-white xl:block">
            <table className="w-full text-small">
              <thead>
                <tr className="border-b border-canvas-border text-left font-display text-small font-semibold text-ink-3">
                  <th className="px-4 py-2">Päivämäärä</th>
                  <th className="px-4 py-2">Asiakkuus</th>
                  <th className="px-4 py-2">Reitti</th>
                  <th className="px-4 py-2">Kuski</th>
                  <th className="px-4 py-2">Tyyppi</th>
                  <th className="px-4 py-2 text-right">€</th>
                  <th className="px-4 py-2">Tila</th>
                  <th className="px-4 py-2"><span className="sr-only">Toiminnot</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-canvas-border">
                {visibleKirjaukset.slice(0, displayLimit).map((k) => (
                  <KirjausTableRow
                    key={k.id}
                    kirjaus={k}
                    onRequestToggleApproval={requestToggleApproval}
                    onRefresh={fetchKirjaukset}
                    onArchive={archiveOrder}
                    onEdit={setEditTarget}
                    onShowToast={(msg) => showToast({ message: msg })}
                  />
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-3 xl:hidden">
            {visibleKirjaukset.slice(0, displayLimit).map((k) => (
              <KirjausCard
                key={k.id}
                kirjaus={k}
                onRequestToggleApproval={requestToggleApproval}
                onRefresh={fetchKirjaukset}
                onArchive={archiveOrder}
                onEdit={setEditTarget}
                onShowToast={(msg) => showToast({ message: msg })}
              />
            ))}
          </div>
        </>
      )}

      {visibleKirjaukset.length > displayLimit && (
        <Button
          variant="ghost"
          onClick={() => setDisplayLimit((l) => l + PAGE_SIZE)}
          className="mt-4 w-full"
        >
          Näytä lisää ({visibleKirjaukset.length - displayLimit} jäljellä)
        </Button>
      )}

      {showCreateForm && (
        <AdminKirjausForm
          orders={eligibleOrders}
          drivers={drivers}
          onClose={() => setShowCreateForm(false)}
          onCreated={() => {
            setShowCreateForm(false)
            fetchKirjaukset()
          }}
        />
      )}

      {editTarget && (
        <EditKirjausModal
          kirjaus={editTarget}
          onClose={() => setEditTarget(null)}
          onSaved={() => {
            setEditTarget(null)
            fetchKirjaukset()
          }}
        />
      )}

      <ConfirmDialog
        open={!!unapproveTarget}
        title="Peruuta hyväksyntä?"
        message={
          unapproveTarget
            ? `Tämä kirjaus on jo lähetetty Fennoaan${unapproveTarget.fennoa_invoice_no ? ` (lasku #${unapproveTarget.fennoa_invoice_no})` : ''}. Hyväksynnän peruutus ei poista laskua Fennoasta, vaan se on käsiteltävä siellä erikseen. Jatketaanko?`
            : ''
        }
        confirmLabel="Peruuta hyväksyntä"
        cancelLabel="Älä peruuta"
        variant="danger"
        onConfirm={() => {
          if (unapproveTarget) {
            void executeToggleApproval(unapproveTarget.id, unapproveTarget.approved)
          }
          setUnapproveTarget(null)
        }}
        onCancel={() => setUnapproveTarget(null)}
      />
    </div>
  )
}
