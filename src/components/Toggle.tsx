import { useId } from 'react'

interface ToggleProps {
  checked: boolean
  onChange: (next: boolean) => void
  label: string
  description?: string
  disabled?: boolean
}

/**
 * Toggle switch matching UI spec:
 *   track 34×20 (radius 999), on = brand-800 (brand oxblood), off = canvas-border-strong
 *   knob  16×16 white, 1px shadow, 2px inset; slides from left=2 to left=16
 *
 * The visible track is 34×20 by design, while the clickable button is
 * full-height (min-h-11) to satisfy the ≥44px touch-target rule. The label
 * and description (if any) sit to the left and form a single clickable row.
 */
export default function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled,
}: ToggleProps) {
  const id = useId()
  return (
    <div className="flex min-h-11 items-center justify-between gap-3">
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="block cursor-pointer text-sm text-ink">
          {label}
        </label>
        {description && (
          <div className="mt-0.5 text-label text-ink-3">{description}</div>
        )}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className="group -mr-1.5 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
      >
        {/* Visible 34×20 track inside the 44 px hit area. */}
        <span
          aria-hidden
          className={
            'relative inline-flex h-5 w-[34px] items-center rounded-full transition-colors duration-150 group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-brand-800 ' +
            (checked ? 'bg-brand-800' : 'bg-canvas-border-strong')
          }
        >
          <span
            className={
              'pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-knob transition-transform duration-150 ' +
              (checked ? 'translate-x-4' : 'translate-x-0.5')
            }
          />
        </span>
      </button>
    </div>
  )
}
