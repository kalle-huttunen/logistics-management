interface SegItem<T extends string> {
  value: T
  label: string
}

interface SegmentedControlProps<T extends string> {
  items: SegItem<T>[]
  value: T
  onChange: (v: T) => void
  ariaLabel?: string
}

export default function SegmentedControl<T extends string>({ items, value, onChange, ariaLabel }: SegmentedControlProps<T>) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className="inline-flex gap-0.5 rounded-[var(--radius-button)] border border-canvas-border bg-canvas p-0.5">
      {items.map((it) => {
        const active = it.value === value
        return (
          <button
            key={it.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(it.value)}
            className={
              'min-h-11 lg:pointer-fine:min-h-8 rounded-[5px] px-3 text-body font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-800 lg:pointer-fine:text-small ' +
              (active ? 'bg-white text-ink shadow-card ring-1 ring-canvas-border' : 'text-ink-3 hover:text-ink')
            }
          >
            {it.label}
          </button>
        )
      })}
    </div>
  )
}
