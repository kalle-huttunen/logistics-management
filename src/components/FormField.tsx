import type { ReactNode } from 'react'

// min-h-11 keeps the 44 px touch target on phones and tablets (Safety Rule
// 11). A fine pointer at lg+ (mouse-driven laptops) shrinks to 32 px so
// filter rows + Asetukset forms don't bloat; an iPad in landscape keeps 44.
export const fieldClass =
  'w-full rounded-[var(--radius-input)] border border-canvas-border bg-white min-h-11 px-3 py-2.5 text-body text-ink placeholder:text-ink-3 transition-colors duration-150 hover:border-canvas-border-strong focus:border-brand-800 focus:ring-2 focus:ring-brand-800/20 focus:outline-none lg:pointer-fine:min-h-8 lg:pointer-fine:px-2.5 lg:pointer-fine:py-1 lg:pointer-fine:text-small'

export function FormField({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-small font-medium text-ink-2">
        {label}
      </span>
      {children}
    </label>
  )
}
