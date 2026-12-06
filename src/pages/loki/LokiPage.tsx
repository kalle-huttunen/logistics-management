import { useCallback, useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import type { AuditLogEntry } from '@/types/database'
import { ORDER_STATUS_LABELS } from '@/types/database'
import LoadingSpinner from '@/components/LoadingSpinner'
import PageHeader from '@/components/PageHeader'
import Button from '@/components/Button'
import { fieldClass } from '@/components/FormField'
import { formatDate } from '@/lib/format'

const ENTITY_LABELS: Record<string, string> = {
  order: 'Tilaus',
  kirjaus: 'Kirjaus',
  tyoaika: 'Työaika',
  user: 'Käyttäjä',
  asiakkuus: 'Asiakkuus',
  asiakkuus_route: 'Reitti',
  asiakkuus_route_price: 'Reittihinta',
  truck: 'Auto',
  fennoa: 'Fennoa',
  config: 'Asetus',
}

const STATUS_VERB: Record<string, string> = {
  tilattu: 'palautti tilatuksi',
  kuski_maaritetty: 'kumosi merkinnän',
  lastattu: 'merkitsi lastatuksi',
  purettu: 'merkitsi purretuksi',
  kirjattu: 'merkitsi kirjatuksi',
}

const PHRASES: Record<string, string> = {
  'create+order': 'loi tilauksen',
  'create+tyoaika': 'loi työaikakirjauksen',
  'create+kirjaus': 'loi kirjauksen',
  'create+user': 'loi käyttäjän',
  'create+asiakkuus': 'loi asiakkuuden',
  'create+asiakkuus_route': 'lisäsi reitin',
  'create+truck': 'lisäsi auton',
  'update+order': 'muokkasi tilausta',
  'update+tyoaika': 'muokkasi työaikaa',
  'update+user': 'muokkasi käyttäjää',
  'update+asiakkuus': 'muokkasi asiakkuuden tietoja',
  'update+asiakkuus_route': 'muokkasi reittiä',
  'update+truck': 'muokkasi autoa',
  'update+config': 'muokkasi asetuksia',
  'update+kirjaus': 'muokkasi kirjausta',
  'approve+kirjaus': 'hyväksyi kirjauksen',
  'approve+tyoaika': 'hyväksyi työaikakirjauksen',
  'unapprove+kirjaus': 'peruutti hyväksynnän',
  'unapprove+tyoaika': 'peruutti hyväksynnän',
  'archive+order': 'arkistoi tilauksen',
  'unarchive+order': 'palautti arkistosta',
  'delete+order': 'poisti tilauksen',
  'delete+asiakkuus_route_price': 'poisti reittihinnan',
  'restore+order': 'palautti tilauksen',
  'assign_driver+order': 'määritti kuskin',
  'assign_truck+order': 'määritti auton',
  'change_truck+order': 'vaihtoi auton',
  'clear_truck+order': 'poisti auton tilaukselta',
  'clear_driver+order': 'poisti kuskin tilaukselta',
  'activate+asiakkuus_route': 'aktivoi reitin',
  'deactivate+asiakkuus_route': 'passivoi reitin',
  'status_change+truck': 'vaihtoi auton tilan',
  'create_invoice+fennoa': 'loi Fennoa-laskun',
  'approve_invoice+fennoa': 'hyväksyi Fennoa-laskun',
  'approve_and_send_invoice+fennoa': 'lähetti Fennoa-laskun',
  'sync_customer+asiakkuus': 'synkronoi asiakkaan',
}

function shortId(id: string | null): string {
  return (id ?? '').slice(0, 4).toUpperCase() || '????'
}

function actionPhrase(log: AuditLogEntry): string {
  const meta = log.metadata as Record<string, unknown>

  // status_change carries the new status in metadata.status.to OR
  // (newer truck callers) metadata.to. Try both shapes.
  if (log.action === 'status_change') {
    const status = log.metadata.status as { to?: string } | undefined
    const to =
      status?.to ??
      (typeof meta.to === 'string' ? (meta.to as string) : undefined)
    if (to) {
      if (log.entity_type === 'truck') {
        const plate = typeof meta.rekisterinumero === 'string' ? ` ${meta.rekisterinumero}` : ''
        return `vaihtoi auton${plate} tilaksi ${to}`
      }
      return (
        STATUS_VERB[to] ??
        `vaihtoi tilan ${ORDER_STATUS_LABELS[to as keyof typeof ORDER_STATUS_LABELS] ?? to}`
      )
    }
  }

  // Action-specific enrichment from metadata
  if (log.action === 'assign_driver' && typeof meta.driver_name === 'string') {
    return `määritti kuskin ${meta.driver_name}`
  }
  if (log.action === 'assign_truck' && typeof meta.rekisterinumero === 'string') {
    return `määritti auton ${meta.rekisterinumero}`
  }
  if (log.action === 'change_truck') {
    const from = typeof meta.from_rekisterinumero === 'string' ? meta.from_rekisterinumero : null
    const to = typeof meta.to_rekisterinumero === 'string' ? meta.to_rekisterinumero : null
    if (from && to) return `vaihtoi auton ${from} → ${to}`
    if (to) return `vaihtoi auton → ${to}`
  }
  if ((log.action === 'create_invoice' || log.action === 'approve_invoice' ||
       log.action === 'approve_and_send_invoice') &&
      (typeof meta.invoice_no === 'string' || typeof meta.invoice_no === 'number')) {
    const verb = log.action === 'create_invoice' ? 'loi Fennoa-laskun'
      : log.action === 'approve_invoice' ? 'hyväksyi Fennoa-laskun'
      : 'lähetti Fennoa-laskun'
    return `${verb} #${meta.invoice_no}`
  }

  return (
    PHRASES[`${log.action}+${log.entity_type}`] ??
    `${log.action} (${ENTITY_LABELS[log.entity_type] ?? log.entity_type})`
  )
}

function entityRef(log: AuditLogEntry): string {
  const meta = log.metadata
  const short = shortId(log.entity_id)
  switch (log.entity_type) {
    case 'order':
      return `K-${short}`
    case 'tyoaika':
      if (typeof meta.paivamaara === 'string') return formatDate(meta.paivamaara)
      return `T-${short}`
    case 'asiakkuus':
      if (typeof meta.name === 'string') return meta.name
      return `A-${short}`
    case 'user':
      if (typeof meta.full_name === 'string') return meta.full_name
      if (typeof meta.email === 'string') return meta.email
      return `U-${short}`
    case 'kirjaus':
      return `Kirjaus #${short}`
    case 'fennoa':
      if (typeof meta.invoice_no === 'string' || typeof meta.invoice_no === 'number') {
        return `Lasku ${meta.invoice_no}`
      }
      return `Lasku #${short}`
    case 'config':
      return 'Asetukset'
    case 'truck':
      if (typeof meta.rekisterinumero === 'string') return meta.rekisterinumero
      return `Auto #${short}`
    case 'asiakkuus_route':
      if (typeof meta.name === 'string') return meta.name
      return `Reitti #${short}`
    case 'asiakkuus_route_price':
      return `Hinta #${short}`
    default:
      return short
  }
}

const TIME_FMT = new Intl.DateTimeFormat('fi-FI', {
  timeZone: 'Europe/Helsinki',
  hour: '2-digit',
  minute: '2-digit',
})
const DATE_TIME_FMT_THIS_YEAR = new Intl.DateTimeFormat('fi-FI', {
  timeZone: 'Europe/Helsinki',
  day: 'numeric',
  month: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})
const DATE_TIME_FMT_DATED = new Intl.DateTimeFormat('fi-FI', {
  timeZone: 'Europe/Helsinki',
  day: 'numeric',
  month: 'numeric',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

function formatTimestamp(iso: string, todayKey: string, currentYear: number): string {
  const date = new Date(iso)
  const dateKey = date.toLocaleDateString('en-CA', { timeZone: 'Europe/Helsinki' })
  if (dateKey === todayKey) return TIME_FMT.format(date)
  // Drop the year only for entries in the same calendar year — older entries
  // get a full date so "27.11. 14:32" can't be ambiguous across years.
  const entryYear = parseInt(dateKey.slice(0, 4), 10)
  return entryYear === currentYear
    ? DATE_TIME_FMT_THIS_YEAR.format(date)
    : DATE_TIME_FMT_DATED.format(date)
}

function shortName(full: string | null | undefined): string {
  if (!full) return 'Järjestelmä'
  const parts = full.trim().split(/\s+/)
  if (parts.length === 1) return parts[0]
  return `${parts[0]} ${parts[parts.length - 1].charAt(0)}.`
}

export default function LokiPage() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')

  const fetchLogs = useCallback(async () => {
    setLoading(true)
    setError(false)

    let query = supabase
      .from('audit_log')
      .select('*, actor:profiles!audit_log_actor_id_fkey(id, full_name)')
      .order('created_at', { ascending: false })
      .limit(100)

    if (filter !== 'all') {
      query = query.eq('entity_type', filter)
    }

    const { data, error: queryError } = await query
    if (queryError) {
      console.error(queryError)
      setError(true)
    } else if (data) {
      setLogs(data as AuditLogEntry[])
    }
    setLoading(false)
  }, [filter])

  useEffect(() => {
    Promise.resolve().then(fetchLogs)
  }, [fetchLogs])

  const todayKey = useMemo(
    () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Helsinki' }),
    [],
  )
  const currentYear = useMemo(() => parseInt(todayKey.slice(0, 4), 10), [todayKey])

  const rows = useMemo(
    () =>
      logs.map((log) => ({
        log,
        actor: shortName(log.actor?.full_name ?? null),
        phrase: actionPhrase(log),
        ref: entityRef(log),
        time: formatTimestamp(log.created_at, todayKey, currentYear),
      })),
    [logs, todayKey, currentYear],
  )

  const visibleRows = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return rows
    return rows.filter(
      (r) =>
        r.actor.toLowerCase().includes(q) ||
        r.phrase.toLowerCase().includes(q) ||
        r.ref.toLowerCase().includes(q),
    )
  }, [rows, search])

  return (
    <div>
      <PageHeader
        title="Loki"
        subtitle="Viimeiset 100 tapahtumaa"
        actions={
          <>
            <label className="relative block">
              <span className="sr-only">Hae lokista</span>
              <Search
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Hae lokista…"
                className={`${fieldClass} w-56 pl-9 lg:pointer-fine:pl-9`}
              />
            </label>
            <label className="block">
              <span className="sr-only">Suodata kohdetyypin mukaan</span>
              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                className={`${fieldClass} w-auto`}
              >
              <option value="all">Kaikki kohdetyypit</option>
              {Object.entries(ENTITY_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>
          </>
        }
      />

      {loading && <LoadingSpinner />}

      {!loading && error && (
        <div className="rounded-lg border border-danger/25 bg-danger-bg p-4 text-center">
          <p className="mb-2 text-body text-danger">
            Lokin lataus epäonnistui — yritä uudelleen
          </p>
          <Button variant="ghost" onClick={fetchLogs}>
            Yritä uudelleen
          </Button>
        </div>
      )}

      {!loading && !error && visibleRows.length === 0 && (
        <div className="py-10 text-center">
          <p className="text-body text-ink-2">
            {search ? `Ei osumia haulle ”${search}”.` : 'Ei tapahtumia.'}
          </p>
          <p className="mt-1 text-small text-ink-3">
            {search
              ? 'Kokeile kuskin, tilauksen tai asiakkuuden nimeä.'
              : 'Jokainen muutos tilauksiin, kirjauksiin ja käyttäjiin kirjautuu tänne.'}
          </p>
        </div>
      )}

      {!loading && !error && visibleRows.length > 0 && (
        <div className="overflow-x-auto rounded-[var(--radius-card)] border border-canvas-border bg-white">
          <ul className="min-w-[640px] divide-y divide-canvas-border">
            {visibleRows.map(({ log, actor, phrase, ref, time }) => (
              <li
                key={log.id}
                className="grid grid-cols-[7.5rem_8rem_minmax(0,1fr)_auto] items-center gap-3 px-3 py-1.5 text-small"
              >
                <span className="whitespace-nowrap tabular-nums text-ink-3">{time}</span>
                <span className="truncate font-medium text-ink">{actor}</span>
                <div className="min-w-0 truncate text-ink-2">{phrase}</div>
                <span className="shrink-0 truncate text-right font-mono text-label font-medium text-ink-2">
                  {ref}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
