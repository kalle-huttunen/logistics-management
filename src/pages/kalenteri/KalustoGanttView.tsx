import { useMemo } from 'react'
import type { Order, Truck } from '@/types/database'
import { ORDER_STATUS_EDGE, ORDER_STATUS_LABELS } from '@/types/database'
import TruckPlate from '@/components/TruckPlate'

const BLOCK =
  'rounded-[5px] border border-l-[3px] border-canvas-border bg-white text-left text-ink transition-colors duration-150 hover:border-canvas-border-strong hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-800'

const KALUSTO_START_HOUR = 6
const KALUSTO_END_HOUR = 20
const KALUSTO_DEFAULT_DURATION_H = 2

type OrderBar = { order: Order; leftPct: number; widthPct: number }

export function KalustoGanttView({
  orders,
  trucks,
  onSelectOrder,
}: {
  orders: Order[]
  trucks: Truck[]
  onSelectOrder: (o: Order) => void
}) {
  const totalHours = KALUSTO_END_HOUR - KALUSTO_START_HOUR

  const ordersByTruck = useMemo(() => {
    const m = new Map<string, Order[]>()
    for (const o of orders) {
      const k = o.truck_id ?? '__no_truck__'
      const list = m.get(k) ?? []
      list.push(o)
      m.set(k, list)
    }
    return m
  }, [orders])

  const lanes: { id: string; label: string; sub?: string; orders: Order[] }[] = []
  const noTruck = ordersByTruck.get('__no_truck__') ?? []
  if (noTruck.length > 0) {
    lanes.push({ id: '__no_truck__', label: 'Ei autoa', orders: noTruck })
  }
  for (const t of trucks) {
    lanes.push({
      id: t.id,
      label: t.rekisterinumero,
      sub: t.merkki,
      orders: ordersByTruck.get(t.id) ?? [],
    })
  }

  const hourCols = Array.from({ length: totalHours }, (_, i) => KALUSTO_START_HOUR + i)

  return (
    <div className="overflow-x-auto rounded-[var(--radius-card)] border border-canvas-border bg-white">
      <div className="min-w-[820px]">
        <div className="flex border-b border-canvas-border bg-canvas">
          <div className="w-32 shrink-0 px-3 py-2 font-display text-small font-semibold text-ink-3">
            Auto
          </div>
          <div className="flex flex-1">
            {hourCols.map((h, i) => (
              <div
                key={h}
                className={`flex-1 px-1 py-2 text-center font-display text-small font-semibold tabular-nums text-ink-3 ${
                  i === 0 ? '' : 'border-l border-canvas-border'
                }`}
              >
                {h}
              </div>
            ))}
          </div>
        </div>
        {lanes.length === 0 ? (
          <p className="px-4 py-8 text-center text-body text-ink-3">
            Ei kalustoa eikä keikkoja tälle päivälle. Autot lisätään Kalusto-välilehdellä.
          </p>
        ) : (
          lanes.map((lane) => (
            <div key={lane.id} className="flex border-b border-canvas-border last:border-b-0">
              <div className="w-32 shrink-0 px-3 py-3">
                {lane.id === '__no_truck__' ? (
                  <div className="text-small font-semibold text-ink-2">{lane.label}</div>
                ) : (
                  <TruckPlate plate={lane.label} />
                )}
                {lane.sub && (
                  <div className="mt-1 text-label text-ink-3">{lane.sub}</div>
                )}
              </div>
              <div className="relative flex-1 border-l border-canvas-border">
                {hourCols.slice(1).map((_, i) => (
                  <div
                    key={i}
                    aria-hidden="true"
                    className="absolute top-0 bottom-0 border-l border-canvas-border/40"
                    style={{ left: `${((i + 1) / totalHours) * 100}%` }}
                  />
                ))}
                {packBarRows(lane.orders, totalHours).map((row, r) => (
                  <div key={r} className="relative h-13 lg:pointer-fine:h-12">
                    {row.map((bar) => renderOrderBar(bar, onSelectOrder))}
                  </div>
                ))}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  )
}

function orderBar(order: Order, totalHours: number): OrderBar {
  const startStr = order.pickup_time ?? '08:00'
  const [hh, mm] = startStr.split(':').map(Number)
  const startFloat = hh + (mm ?? 0) / 60
  const visualStart = Math.max(startFloat, KALUSTO_START_HOUR)
  const visualEnd = Math.min(
    startFloat + KALUSTO_DEFAULT_DURATION_H,
    KALUSTO_END_HOUR,
  )
  const leftPct = ((visualStart - KALUSTO_START_HOUR) / totalHours) * 100
  const widthPct = Math.max(((visualEnd - visualStart) / totalHours) * 100, 4)
  return { order, leftPct, widthPct }
}

function packBarRows(orders: Order[], totalHours: number): OrderBar[][] {
  const bars = orders
    .map((o) => orderBar(o, totalHours))
    .sort((a, b) => a.leftPct - b.leftPct)
  const rows: OrderBar[][] = []
  for (const bar of bars) {
    const row = rows.find((r) => {
      const last = r[r.length - 1]
      return last.leftPct + last.widthPct <= bar.leftPct
    })
    if (row) row.push(bar)
    else rows.push([bar])
  }
  return rows
}

function renderOrderBar(
  { order, leftPct, widthPct }: OrderBar,
  onSelectOrder: (o: Order) => void,
) {
  return (
    <button
      key={order.id}
      onClick={() => onSelectOrder(order)}
      title={`${order.code} · ${order.asiakkuus_route?.name ?? ''} · ${ORDER_STATUS_LABELS[order.status]}`}
      className={`${BLOCK} absolute top-1 bottom-1 overflow-hidden px-2 py-1 text-label leading-tight shadow-card ${ORDER_STATUS_EDGE[order.status]}`}
      style={{
        left: `${leftPct}%`,
        width: `${widthPct}%`,
      }}
    >
      <div className="truncate font-semibold">
        {order.asiakkuus_route?.name ?? order.asiakkuus_route?.delivery_address ?? '-'}
      </div>
      <div className="truncate text-ink-3">
        {order.driver ? order.driver.full_name : 'Ei kuskia'}
      </div>
    </button>
  )
}
