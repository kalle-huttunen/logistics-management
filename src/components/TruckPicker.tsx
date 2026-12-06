import { useEffect, useState } from 'react'
import type { Truck } from '@/types/database'
import { TRUCK_STATUS_LABELS } from '@/types/database'
import { listActiveTrucks } from '@/lib/trucks'
import { fieldClass } from '@/components/FormField'

interface TruckPickerProps {
  value: string | null
  onChange: (truckId: string | null) => void
  /** Render a leading "—" option labelled with this string. */
  emptyLabel?: string
  /** Mark the leading "—" option as required-to-pick (red-ish). v1 keeps trucks optional, so default false. */
  required?: boolean
  disabled?: boolean
  /**
   * If the order's planned truck is currently non-`kaytossa` (e.g. huollossa),
   * pass it here so the option still appears in the list with a status suffix.
   */
  includeIfNotActive?: { id: string; rekisterinumero: string; merkki: string } | null
  className?: string
}

export function TruckPicker({
  value,
  onChange,
  emptyLabel = 'Valitse auto…',
  required = false,
  disabled = false,
  includeIfNotActive = null,
  className,
}: TruckPickerProps) {
  const [trucks, setTrucks] = useState<Truck[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    listActiveTrucks()
      .then((rows) => setTrucks(rows))
      .catch(() => setTrucks([]))
      .finally(() => setLoading(false))
  }, [])

  const options: Truck[] = (() => {
    if (!includeIfNotActive) return trucks
    if (trucks.some((t) => t.id === includeIfNotActive.id)) return trucks
    return [
      ...trucks,
      // synthetic — keep the inactive planned truck visible in the list
      {
        id: includeIfNotActive.id,
        rekisterinumero: includeIfNotActive.rekisterinumero,
        merkki: includeIfNotActive.merkki,
        malli: null,
        vuosi: null,
        hyotykuorma_kg: null,
        status: 'huollossa',
        last_known_odometer: null,
        notes: null,
        created_at: '',
        updated_at: '',
      },
    ]
  })()

  return (
    <select
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value === '' ? null : e.target.value)}
      disabled={disabled || loading}
      className={className ?? fieldClass}
    >
      <option value="" className={required ? 'text-danger' : ''}>
        {emptyLabel}
      </option>
      {options.map((t) => (
        <option key={t.id} value={t.id}>
          {t.rekisterinumero} — {t.merkki}
          {t.status !== 'kaytossa' ? ` (${TRUCK_STATUS_LABELS[t.status]})` : ''}
        </option>
      ))}
    </select>
  )
}
