import type { OrderStatus } from '@/types/database'
import { ORDER_STATUS_DOT, ORDER_STATUS_LABELS } from '@/types/database'

/** Semantic tones for non-order-status pills (approval state, etc.). */
export type StatusPillTone = 'ok' | 'warn' | 'info'

/** Semantic tones use the semantic feedback tokens, not the order palette. */
const TONE_DOT: Record<StatusPillTone, string> = {
  ok: 'bg-success',
  warn: 'bg-warning',
  info: 'bg-info',
}

type StatusPillProps =
  | { status: OrderStatus; tone?: never; label?: never; className?: string }
  | { tone: StatusPillTone; label: string; status?: never; className?: string }

export default function StatusPill(props: StatusPillProps) {
  const cls =
    'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-canvas-border bg-white px-2.5 py-0.5 text-label font-semibold text-ink-2 transition-colors duration-200' +
    (props.className ? ' ' + props.className : '')
  const dotClass =
    'status' in props && props.status
      ? ORDER_STATUS_DOT[props.status]
      : TONE_DOT[(props as { tone: StatusPillTone }).tone]
  const text =
    'status' in props && props.status
      ? ORDER_STATUS_LABELS[props.status]
      : (props as { label: string }).label
  return (
    <span className={cls}>
      <span aria-hidden="true" className={'h-2 w-2 shrink-0 rounded-full transition-colors duration-200 ' + dotClass} />
      {text}
    </span>
  )
}
