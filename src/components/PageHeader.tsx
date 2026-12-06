import type { ReactNode } from 'react'

interface PageHeaderProps {
  title: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
}

// Standard header for app pages: title + optional subtitle on the left,
// optional actions slot on the right. On mobile the actions stack below
// the title (and may wrap) so the title doesn't have to truncate to make
// room — important when the action slot has 2-3 buttons.
export default function PageHeader({ title, subtitle, actions }: PageHeaderProps) {
  return (
    <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
      <div className="min-w-0">
        <h1 className="text-title font-semibold tracking-[-0.01em] text-ink sm:truncate">{title}</h1>
        {subtitle && (
          <p className="text-small text-ink-3 sm:truncate">{subtitle}</p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:flex-nowrap">
          {actions}
        </div>
      )}
    </div>
  )
}
