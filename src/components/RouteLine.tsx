import type { OrderStatus } from '@/types/database'
import { ORDER_STATUS_LABELS, ORDER_STATUS_SEQUENCE as ROUTE_STAGES } from '@/types/database'

// The order lifecycle, drawn as a transit line with five stops.

const STOP_RING: Record<OrderStatus, string> = {
  tilattu: 'border-status-tilattu',
  kuski_maaritetty: 'border-status-kuski-maaritetty',
  lastattu: 'border-status-lastattu',
  purettu: 'border-status-purettu',
  kirjattu: 'border-status-kirjattu',
}

// Fill ends at the centre of the current stop. Stops sit at the centres of
// five equal cells (10 %, 30 %, …, 90 %), so each step adds a fifth.
const FILL_WIDTH = ['w-0', 'w-1/5', 'w-2/5', 'w-3/5', 'w-4/5']

type RouteLineProps =
  | {
      /** Dispatcher board: one stop per kanban column, with its order count. */
      variant: 'board'
      counts: Record<OrderStatus, number>
      /** Grid template + gap; must match the board columns so stops align. */
      className: string
    }
  | {
      /** Driver card: progress rail filled up to the current stage. */
      variant: 'rail'
      current: OrderStatus
      className?: string
    }

export default function RouteLine(props: RouteLineProps) {
  return props.variant === 'board' ? (
    <BoardLine counts={props.counts} className={props.className} />
  ) : (
    <RailLine current={props.current} className={props.className} />
  )
}

function BoardLine({
  counts,
  className,
}: {
  counts: Record<OrderStatus, number>
  className: string
}) {
  return (
    <ol aria-label="Tilausten vaiheet" className={`grid ${className}`}>
      {ROUTE_STAGES.map((status, i) => (
        <li key={status} className="relative flex flex-col items-center pt-1 pb-2">
          {/* Two half-segments per stop. They reach 8 px into the column gap,
              so neighbours overlap and the line reads as one continuous bar
              at any gap up to 16 px. */}
          {i > 0 && (
            <span aria-hidden="true" className="absolute top-2.5 -left-2 right-1/2 h-1 bg-ink-2" />
          )}
          {i < ROUTE_STAGES.length - 1 && (
            <span aria-hidden="true" className="absolute top-2.5 left-1/2 -right-2 h-1 bg-ink-2" />
          )}
          <span
            aria-hidden="true"
            className={`relative h-4 w-4 rounded-full border-[3px] bg-white ring-2 ring-canvas ${STOP_RING[status]}`}
          />
          <span className="mt-1.5 flex items-baseline gap-1.5 whitespace-nowrap font-display font-semibold">
            <span className="text-small text-ink-2">{ORDER_STATUS_LABELS[status]}</span>
            <span className="text-title leading-none tabular-nums text-ink">{counts[status]}</span>
          </span>
        </li>
      ))}
    </ol>
  )
}

function RailLine({ current, className }: { current: OrderStatus; className?: string }) {
  const currentIndex = ROUTE_STAGES.indexOf(current)
  return (
    <div className={`relative ${className ?? ''}`}>
      <span aria-hidden="true" className="absolute top-2.5 right-[10%] left-[10%] h-1 rounded-full bg-canvas-border" />
      {/* The fill travels to the next stop when the driver advances the
          status: motion that answers the action. */}
      <span
        aria-hidden="true"
        className={`absolute top-2.5 left-[10%] h-1 rounded-full bg-ink transition-[width] duration-400 ease-route motion-reduce:transition-none ${FILL_WIDTH[currentIndex]}`}
      />
      <ol aria-label="Keikan eteneminen" className="relative grid grid-cols-5">
        {ROUTE_STAGES.map((status, i) => {
          const reached = i < currentIndex
          const isCurrent = i === currentIndex
          const stop = isCurrent
            ? `bg-white ${STOP_RING[status]}`
            : reached
              ? 'border-ink bg-ink'
              : 'border-canvas-border-strong bg-white'
          return (
            <li
              key={status}
              aria-current={isCurrent ? 'step' : undefined}
              className="flex flex-col items-center gap-1.5 pt-1"
            >
              <span
                aria-hidden="true"
                className={`h-4 w-4 rounded-full border-[3px] ring-2 ring-white transition-colors duration-200 delay-300 motion-reduce:transition-none ${stop}`}
              />
              <span
                className={
                  'text-center text-label leading-tight ' +
                  (isCurrent ? 'font-semibold text-ink' : 'sr-only text-ink-3 sm:not-sr-only')
                }
              >
                {ORDER_STATUS_LABELS[status]}
              </span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
