import { format, isSameDay, isSameMonth } from 'date-fns'
import { fi } from 'date-fns/locale'
import type { Order } from '@/types/database'
import { ORDER_STATUS_EDGE } from '@/types/database'
import TruckPlate from '@/components/TruckPlate'

const BLOCK =
  'rounded-[5px] border border-l-[3px] border-canvas-border bg-white text-left text-ink transition-colors duration-150 hover:border-canvas-border-strong hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-800'

const WEEKDAY_HEADERS = ['Ma', 'Ti', 'Ke', 'To', 'Pe', 'La', 'Su']

export function DayView({
  orders,
  onSelectOrder,
}: {
  orders: Order[]
  onSelectOrder: (o: Order) => void
}) {
  return (
    <div className="rounded-[var(--radius-card)] border border-canvas-border bg-white p-4">
      {orders.length === 0 ? (
        <p className="py-4 text-center text-body text-ink-3">
          Ei kuormia tänä päivänä. Uudet tilaukset luodaan Paneelissa.
        </p>
      ) : (
        <div className="space-y-2">
          {orders.map((order) => (
            <button
              key={order.id}
              onClick={() => onSelectOrder(order)}
              className={`${BLOCK} block w-full px-3 py-2 text-body ${ORDER_STATUS_EDGE[order.status]}`}
            >
              <div className="mb-1 flex items-center gap-2">
                {order.truck ? (
                  <TruckPlate plate={order.truck.rekisterinumero} />
                ) : (
                  <span className="text-small text-ink-3">Ei autoa</span>
                )}
                <span className="font-mono text-label text-ink-3">{order.code}</span>
              </div>
              <div className="font-medium">
                {order.asiakkuus_route?.name ?? '-'} ({order.asiakkuus_route?.pickup_address ?? '-'} → {order.asiakkuus_route?.delivery_address ?? '-'})
              </div>
              <div className="mt-0.5 text-small text-ink-2">
                {order.cargo_description}
                {order.driver && ` • ${order.driver.full_name}`}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function WeekView({
  days,
  ordersForDay,
  onSelectOrder,
}: {
  days: Date[]
  ordersForDay: (d: Date) => Order[]
  onSelectOrder: (o: Order) => void
}) {
  return (
    <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-7">
      {days.map((day) => {
        const dayOrders = ordersForDay(day)
        const isToday = isSameDay(day, new Date())

        return (
          <div
            key={day.toISOString()}
            className={`flex min-w-0 flex-col rounded-[var(--radius-card)] bg-white p-2 ${
              isToday ? 'border-2 border-ink' : 'border border-canvas-border'
            }`}
          >
            <div className="mb-1.5 text-small">
              <div className={`capitalize ${isToday ? 'font-semibold text-ink' : 'font-medium text-ink-2'}`}>
                {format(day, 'EEEE', { locale: fi })}
              </div>
              <div className="tabular-nums text-ink-3">{format(day, 'd.M.', { locale: fi })}</div>
            </div>

            {dayOrders.length === 0 ? (
              <p className="text-label text-ink-3">-</p>
            ) : (
              <div className="space-y-1">
                {dayOrders.map((order) => (
                  <button
                    key={order.id}
                    onClick={() => onSelectOrder(order)}
                    className={`${BLOCK} block min-h-11 w-full px-1.5 py-1 text-label leading-tight ${ORDER_STATUS_EDGE[order.status]}`}
                  >
                    <div className="mb-0.5 truncate">
                      {order.truck ? (
                        <TruckPlate plate={order.truck.rekisterinumero} className="text-label" />
                      ) : (
                        <span className="text-ink-3">Ei autoa</span>
                      )}
                    </div>
                    <div className="truncate font-semibold">
                      {order.asiakkuus_route?.name ?? '-'}
                    </div>
                    <div className="truncate text-ink-3">
                      {order.asiakkuus_route?.pickup_address ?? '-'} → {order.asiakkuus_route?.delivery_address ?? '-'}
                    </div>
                    {order.driver && (
                      <div className="truncate text-ink-2">{order.driver.full_name}</div>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

export function MonthView({
  monthDate,
  days,
  ordersForDay,
  onSelectOrder,
  onSelectDay,
}: {
  monthDate: Date
  days: Date[]
  ordersForDay: (d: Date) => Order[]
  onSelectOrder: (o: Order) => void
  onSelectDay: (d: Date) => void
}) {
  return (
    <div className="flex flex-1 flex-col">
      <div className="grid grid-cols-7 gap-1 pb-1 text-center font-display text-small font-semibold text-ink-3">
        {WEEKDAY_HEADERS.map((label) => (
          <div key={label}>{label}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {days.map((day) => {
          const dayOrders = ordersForDay(day)
          const isToday = isSameDay(day, new Date())
          const inMonth = isSameMonth(day, monthDate)
          const visible = dayOrders.slice(0, 3)
          const overflow = dayOrders.length - visible.length

          return (
            <div
              key={day.toISOString()}
              className={`flex min-h-[5.5rem] min-w-0 flex-col rounded-md bg-white p-1 text-label ${
                isToday ? 'border-2 border-ink' : 'border border-canvas-border'
              } ${inMonth ? '' : 'opacity-50'}`}
            >
              <button
                onClick={() => onSelectDay(day)}
                aria-label={format(day, 'EEEE d.M.yyyy', { locale: fi })}
                className={`mb-0.5 inline-flex min-h-11 min-w-11 items-center justify-center self-start rounded px-1 text-small font-semibold tabular-nums hover:bg-canvas lg:pointer-fine:min-h-0 lg:pointer-fine:min-w-0 ${
                  isToday ? 'text-ink' : 'text-ink-2'
                }`}
              >
                {format(day, 'd')}
              </button>
              <div className="flex-1 space-y-0.5">
                {visible.map((order) => (
                  <button
                    key={order.id}
                    onClick={() => onSelectOrder(order)}
                    className={`${BLOCK} block min-h-11 w-full truncate px-1 text-label leading-tight lg:pointer-fine:min-h-0 ${ORDER_STATUS_EDGE[order.status]}`}
                    title={`${order.asiakkuus_route?.pickup_address ?? '-'} → ${order.asiakkuus_route?.delivery_address ?? '-'}`}
                  >
                    {order.asiakkuus_route?.name ?? order.asiakkuus_route?.delivery_address ?? '-'}
                  </button>
                ))}
                {overflow > 0 && (
                  <button
                    onClick={() => onSelectDay(day)}
                    className="block min-h-11 w-full text-left text-label font-medium text-ink-2 hover:underline lg:pointer-fine:min-h-0"
                  >
                    +{overflow} lisää
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
