import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowRight, ChevronDown, Download, RefreshCw, Search, SlidersHorizontal } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import type { Order, Kirjaus, Profile, Asiakkuus } from '@/types/database'
import {
  ORDER_STATUS_LABELS,
  KIRJAUS_TYYPPI_LABELS,
} from '@/types/database'
import LoadingSpinner from '@/components/LoadingSpinner'
import ErrorMessage from '@/components/ErrorMessage'
import Button from '@/components/Button'
import TabBar from '@/components/TabBar'
import OrderDetailModal from '@/components/OrderDetailModal'
import PageHeader from '@/components/PageHeader'
import EmptyState from '@/components/EmptyState'
import { fieldClass } from '@/components/FormField'
import { matchesOrderSearch, restoreOrder, unarchiveOrder as unarchiveOrderLib } from '@/lib/orders'
import { useToast } from '@/lib/use-toast'
import { downloadCsv, formatDate, formatEuro } from '@/lib/format'

type FennoaStatusLabel = 'Luonnos' | 'Hyväksytty' | 'Lähetetty' | 'Virhe'

const FENNOA_STATUS_LABELS: Record<string, FennoaStatusLabel> = {
  draft: 'Luonnos',
  approved: 'Hyväksytty',
  sent: 'Lähetetty',
  error: 'Virhe',
}

type ArkistoMode = 'archived' | 'deleted'

const PAGE_SIZE = 50

const TAB_ITEMS: { value: ArkistoMode; label: string }[] = [
  { value: 'archived', label: 'Arkistoidut' },
  { value: 'deleted', label: 'Poistetut' },
]

export default function ArkistoPage() {
  const { showToast } = useToast()
  const [mode, setMode] = useState<ArkistoMode>('archived')
  const [orders, setOrders] = useState<Order[]>([])
  const [kirjaukset, setKirjaukset] = useState<Kirjaus[]>([])
  const [drivers, setDrivers] = useState<Profile[]>([])
  const [asiakkuudet, setAsiakkuudet] = useState<Asiakkuus[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null)

  // Filters
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [driverFilter, setDriverFilter] = useState('all')
  const [customerFilter, setCustomerFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [displayLimit, setDisplayLimit] = useState(PAGE_SIZE)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const activeFilterCount =
    (search ? 1 : 0) +
    (dateFrom ? 1 : 0) +
    (dateTo ? 1 : 0) +
    (driverFilter !== 'all' ? 1 : 0) +
    (customerFilter !== 'all' ? 1 : 0)

  const fetchRefs = useCallback(async () => {
    const [driversRes, asiakkuudetRes] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, full_name')
        .in('role', ['driver', 'subcontractor'])
        .order('full_name'),
      supabase
        .from('asiakkuudet')
        .select('id, name')
        .eq('active', true)
        .order('name'),
    ])
    if (driversRes.data) setDrivers(driversRes.data as Profile[])
    if (asiakkuudetRes.data) setAsiakkuudet(asiakkuudetRes.data as Asiakkuus[])
  }, [])

  const fetchData = useCallback(async () => {
    setLoading(true)
    setError(null)

    let query = supabase
      .from('orders')
      .select(
        '*, customer:profiles!orders_customer_id_fkey(id, full_name), driver:profiles!orders_driver_id_fkey(id, full_name), asiakkuus:asiakkuudet(id, name), asiakkuus_route:asiakkuus_routes(name, pickup_address, delivery_address)'
      )
      .order('requested_date', { ascending: false })

    if (mode === 'archived') {
      query = query.eq('archived', true).is('deleted_at', null)
    } else {
      query = query.not('deleted_at', 'is', null)
    }

    if (dateFrom) query = query.gte('requested_date', dateFrom)
    if (dateTo) query = query.lte('requested_date', dateTo)

    const [ordersRes, kirjauksetRes] = await Promise.all([
      query,
      supabase
        .from('kirjaukset')
        .select('*, driver:profiles!kirjaukset_driver_id_fkey(id, full_name)')
        .order('created_at', { ascending: false }),
    ])

    if (ordersRes.error) {
      setError('Arkiston haku epäonnistui')
      console.error(ordersRes.error)
    } else {
      setOrders(ordersRes.data as Order[])
    }

    if (kirjauksetRes.data) setKirjaukset(kirjauksetRes.data as Kirjaus[])

    setLoading(false)
  }, [dateFrom, dateTo, mode])

  useEffect(() => {
    Promise.resolve().then(fetchRefs)
  }, [fetchRefs])

  useEffect(() => {
    Promise.resolve().then(fetchData)
  }, [fetchData])

  // Map kirjaukset by order_id
  const kirjausByOrder = useMemo(() => {
    const map = new Map<string, Kirjaus>()
    for (const k of kirjaukset) map.set(k.order_id, k)
    return map
  }, [kirjaukset])

  // Apply client-side filters
  const filteredOrders = useMemo(() => {
    let result = orders
    if (driverFilter !== 'all') {
      result = result.filter((o) => o.driver_id === driverFilter)
    }
    if (customerFilter !== 'all') {
      result = result.filter((o) => o.asiakkuus?.id === customerFilter)
    }
    if (search.trim()) {
      result = result.filter((o) => matchesOrderSearch(o, search))
    }
    return result
  }, [orders, driverFilter, customerFilter, search])

  async function unarchiveOrder(orderId: string) {
    const res = await unarchiveOrderLib(orderId)
    if (!res.ok) {
      showToast({ message: 'Tilauksen palautus epäonnistui.' })
      return
    }
    fetchData()
    showToast({ message: 'Tilaus palautettu arkistosta.' })
  }

  async function restoreDeletedOrder(orderId: string) {
    const res = await restoreOrder(orderId)
    if (!res.ok) {
      showToast({ message: 'Tilauksen palautus epäonnistui.' })
      return
    }
    fetchData()
    showToast({ message: 'Tilaus palautettu.' })
  }

  function exportCSV() {
    if (filteredOrders.length === 0) return

    const headers = [
      'Päivämäärä',
      'Reitti',
      'Nouto',
      'Toimitus',
      'Rahti',
      'Asiakas',
      'Asiakkuus',
      'Kuski',
      'Tila',
      'Koodi',
      'Tyyppi',
      'Yksikköhinta',
      'Hinta yhteensä',
      'Fennoa lasku',
      'Fennoa tila',
    ]

    const rows = filteredOrders.map((o) => {
      const k = kirjausByOrder.get(o.id)

      return [
        o.requested_date,
        o.asiakkuus_route?.name ?? '',
        o.asiakkuus_route?.pickup_address ?? '',
        o.asiakkuus_route?.delivery_address ?? '',
        o.cargo_description,
        o.customer?.full_name ?? '',
        o.asiakkuus?.name ?? '',
        o.driver?.full_name ?? '',
        ORDER_STATUS_LABELS[o.status],
        k?.koodi ?? '',
        k ? KIRJAUS_TYYPPI_LABELS[k.tyyppi] : '',
        k?.unit_price?.toFixed(2) ?? '',
        k?.total_price?.toFixed(2) ?? '',
        k?.fennoa_invoice_no ?? '',
        k?.fennoa_status ? FENNOA_STATUS_LABELS[k.fennoa_status] ?? '' : '',
      ]
    })

    downloadCsv(
      `arkisto_${dateFrom || 'alku'}_${dateTo || 'loppu'}_${new Date().toISOString().split('T')[0]}.csv`,
      headers,
      rows,
    )
  }

  const visibleOrders = filteredOrders.slice(0, displayLimit)

  return (
    <div>
      <PageHeader
        title={mode === 'archived' ? 'Arkisto' : 'Poistetut'}
        subtitle={
          loading
            ? ' '
            : `${filteredOrders.length} ${
                mode === 'archived' ? 'arkistoitua' : 'poistettua'
              } ${filteredOrders.length === 1 ? 'tilaus' : 'tilausta'}`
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
              aria-label="Päivitä lista"
            >
              <RefreshCw size={16} aria-hidden="true" className={loading ? 'animate-spin' : ''} />
            </Button>
            <Button
              variant="ghost"
              onClick={exportCSV}
              disabled={filteredOrders.length === 0}
            >
              <Download size={14} aria-hidden="true" />
              CSV
            </Button>
          </>
        }
      />

      <TabBar items={TAB_ITEMS} value={mode} onChange={setMode} ariaLabel="Arkiston tila" />

      {/* Filters — collapsed by default */}
      {filtersOpen && (
      <div className="mt-3 mb-3 flex flex-wrap items-end gap-3 rounded-lg border border-canvas-border bg-white p-3">
        <label className="block flex-1 min-w-[180px]">
          <span className="mb-1 block text-xs font-medium text-ink-2">Haku</span>
          <div className="relative">
            <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Osoite, rahti, asiakas…"
              className={`${fieldClass} pl-9 lg:pointer-fine:pl-9`}
            />
          </div>
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-ink-2">Alkaen</span>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className={`${fieldClass} w-auto`}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-ink-2">Päättyen</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className={`${fieldClass} w-auto`}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-ink-2">Kuski</span>
          <select
            value={driverFilter}
            onChange={(e) => setDriverFilter(e.target.value)}
            className={`${fieldClass} w-auto`}
          >
            <option value="all">Kaikki</option>
            {drivers.map((d) => (
              <option key={d.id} value={d.id}>
                {d.full_name}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-ink-2">Asiakkuus</span>
          <select
            value={customerFilter}
            onChange={(e) => setCustomerFilter(e.target.value)}
            className={`${fieldClass} w-auto`}
          >
            <option value="all">Kaikki</option>
            {asiakkuudet.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      )}

      {loading && <LoadingSpinner />}
      {error && <ErrorMessage message={error} onRetry={fetchData} />}

      {!loading && !error && filteredOrders.length === 0 && (
        <EmptyState
          title={`${mode === 'archived' ? 'Ei arkistoituja tilauksia' : 'Ei poistettuja tilauksia'}${
            dateFrom || dateTo ? ' valitulla aikavälillä' : ''
          }.`}
          hint={
            mode === 'archived'
              ? 'Kirjatut tilaukset arkistoidaan Paneelista, kun kirjaus on hyväksytty.'
              : 'Poistetut tilaukset voi palauttaa täältä.'
          }
        />
      )}

      {!loading && !error && visibleOrders.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-canvas-border bg-white">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-canvas-border bg-canvas/50">
                <th className="px-3 py-2 text-left text-small font-display font-semibold text-ink-3">Tilaus</th>
                <th className="px-3 py-2 text-left text-small font-display font-semibold text-ink-3">Asiakas</th>
                <th className="px-3 py-2 text-left text-small font-display font-semibold text-ink-3">Reitti</th>
                <th className="px-3 py-2 text-left text-small font-display font-semibold text-ink-3">Kuljettaja</th>
                <th className="px-3 py-2 text-left text-small font-display font-semibold text-ink-3">
                  {mode === 'archived' ? 'Arkistoitu' : 'Poistettu'}
                </th>
                <th className="px-3 py-2 text-right text-small font-display font-semibold text-ink-3">Summa</th>
                <th className="px-3 py-2 text-right text-small font-display font-semibold text-ink-3">
                  <span className="sr-only">Palauta</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visibleOrders.map((o) => {
                const driver = o.driver
                const asiakkuus = o.asiakkuus
                const customer = o.customer
                const k = kirjausByOrder.get(o.id)
                // Archived: updated_at is when archived (last touch). Deleted: deleted_at.
                const archivedAt = mode === 'archived' ? o.updated_at : o.deleted_at

                return (
                  <tr key={o.id} className="border-b border-canvas-border last:border-b-0 hover:bg-canvas">
                    <td className="px-3 py-2 align-top">
                      <button
                        onClick={() => setSelectedOrderId(o.id)}
                        className="inline-flex min-h-11 items-center whitespace-nowrap font-mono text-small font-semibold text-ink hover:underline lg:pointer-fine:min-h-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-800"
                      >
                        {o.code}
                      </button>
                    </td>
                    <td className="px-3 py-2 align-top text-ink">
                      <div className="font-medium">{customer?.full_name ?? '—'}</div>
                      {asiakkuus && (
                        <div className="text-label text-ink-2">{asiakkuus.name}</div>
                      )}
                    </td>
                    <td className="px-3 py-2 align-top text-ink-2">
                      <div className="font-medium text-ink">
                        {o.asiakkuus_route?.name ?? '—'}
                      </div>
                      <div className="flex items-center gap-1.5 text-label text-ink-3">
                        <span className="truncate">
                          {o.asiakkuus_route?.pickup_address ?? '—'}
                        </span>
                        <ArrowRight size={12} aria-hidden="true" className="shrink-0" />
                        <span className="truncate">
                          {o.asiakkuus_route?.delivery_address ?? '—'}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-2 align-top text-ink-2">
                      {driver ? (
                        driver.full_name
                      ) : (
                        <span className="italic text-ink-3">Ei määritetty</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 align-top text-small tabular-nums text-ink-2">
                      {archivedAt ? formatDate(archivedAt) : '—'}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right align-top font-medium tabular-nums text-ink">
                      {k?.total_price != null ? formatEuro(k.total_price) : '—'}
                    </td>
                    <td className="px-3 py-2 text-right align-top">
                      <button
                        onClick={() =>
                          mode === 'archived'
                            ? unarchiveOrder(o.id)
                            : restoreDeletedOrder(o.id)
                        }
                        className="inline-flex min-h-11 items-center rounded px-2 font-medium text-brand-800 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-800 lg:pointer-fine:min-h-8"
                        title={
                          mode === 'archived'
                            ? 'Palauta arkistosta'
                            : 'Palauta poistetuista'
                        }
                      >
                        Palauta
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {filteredOrders.length > displayLimit && (
        <Button
          variant="ghost"
          onClick={() => setDisplayLimit((l) => l + PAGE_SIZE)}
          className="mt-4 w-full"
        >
          Näytä lisää ({filteredOrders.length - displayLimit} jäljellä)
        </Button>
      )}

      {selectedOrderId && (() => {
        const current = orders.find((o) => o.id === selectedOrderId)
        if (!current) return null
        return (
          <OrderDetailModal
            order={current}
            kirjaus={kirjausByOrder.get(current.id)}
            drivers={drivers}
            onAssignDriver={() => {
              // Archived/deleted orders are read-only — assignment is disabled
              // by `canAssign` inside the modal when status === 'kirjattu', but
              // most archived items will already be kirjattu, so this is a
              // no-op in practice. We pass a stub to satisfy the prop.
            }}
            onClose={() => setSelectedOrderId(null)}
          />
        )
      })()}
    </div>
  )
}
