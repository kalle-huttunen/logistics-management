import type { ReactNode } from 'react'

/**
 * Empty list: one line saying what is (not) here, an optional hint on what
 * to do next, and the relevant action when one exists.
 */
export default function EmptyState({
  title,
  hint,
  action,
}: {
  title: string
  hint?: string
  action?: ReactNode
}) {
  return (
    <div className="rounded-[var(--radius-card)] border border-dashed border-canvas-border-strong px-4 py-10 text-center">
      <p className="text-body font-medium text-ink-2">{title}</p>
      {hint && <p className="mt-1 text-small text-ink-3">{hint}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  )
}
