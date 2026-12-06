import type { AsiakkuusRouteRef } from '@/types/database'

/**
 * Format an ISO date string (yyyy-MM-dd) to Finnish format (d.M.yyyy).
 */
export function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return ''
  const parts = dateStr.split('-')
  if (parts.length !== 3) return dateStr
  return `${parseInt(parts[2])}.${parseInt(parts[1])}.${parts[0]}`
}

// Finnish number formatting: decimal comma and a (no-break) space as the
// thousands separator, e.g. 2 120,5. The no-break space also keeps a value
// and its unit on one line.
const NBSP = '\u00a0'
const numberFormats = new Map<string, Intl.NumberFormat>()

function numberFormat(minDigits: number, maxDigits: number): Intl.NumberFormat {
  const key = `${minDigits}-${maxDigits}`
  let fmt = numberFormats.get(key)
  if (!fmt) {
    fmt = new Intl.NumberFormat('fi-FI', {
      minimumFractionDigits: minDigits,
      maximumFractionDigits: maxDigits,
    })
    numberFormats.set(key, fmt)
  }
  return fmt
}

/** Format a number the Finnish way with a fixed number of decimals. */
export function formatNumber(value: number, fractionDigits = 0): string {
  return numberFormat(fractionDigits, fractionDigits).format(value)
}

/** Money in euros, always two decimals: 1 268,40 €. */
export function formatEuro(value: number): string {
  return `${formatNumber(value, 2)}${NBSP}€`
}

/** Distance in kilometres, at most one decimal: 2 120,5 km / 412 350 km. */
export function formatKm(value: number): string {
  return `${numberFormat(0, 1).format(value)}${NBSP}km`
}

export type CsvCell = string | number | boolean | null | undefined

// Build a UTF-8 BOM-prefixed, semicolon-delimited CSV from headers + rows
// and trigger a browser download. Excel-friendly defaults (BOM + ; delimiter
// match Finnish locale conventions).
export function downloadCsv(
  filename: string,
  headers: string[],
  rows: CsvCell[][],
): void {
  const escape = (cell: CsvCell) =>
    `"${String(cell ?? '').replace(/"/g, '""')}"`
  const csv = [headers, ...rows]
    .map((row) => row.map(escape).join(';'))
    .join('\n')
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export function formatRoute(
  route: AsiakkuusRouteRef | null | undefined,
): string {
  if (!route) return '—'
  return `${route.pickup_address} → ${route.delivery_address}`
}

export function routeTitle(
  route: AsiakkuusRouteRef | null | undefined,
): string {
  return route?.name ?? '—'
}
