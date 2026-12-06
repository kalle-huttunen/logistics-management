interface TabItem<T extends string> {
  value: T
  label: string
  count?: number
}

interface TabBarProps<T extends string> {
  items: TabItem<T>[]
  value: T
  onChange: (v: T) => void
  ariaLabel?: string
}

export default function TabBar<T extends string>({ items, value, onChange, ariaLabel }: TabBarProps<T>) {
  return (
    <div role="tablist" aria-label={ariaLabel} className="flex gap-1 border-b border-canvas-border">
      {items.map((t) => {
        const active = t.value === value
        return (
          <button
            key={t.value}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(t.value)}
            className={
              'relative min-h-11 px-3 py-2.5 text-body font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-800 ' +
              (active ? 'text-brand-800' : 'text-ink-3 hover:text-ink')
            }
          >
            {t.label}
            {t.count !== undefined && (
              <span className="ml-1 text-label font-medium tabular-nums text-ink-3">({t.count})</span>
            )}
            {active && (
              <span aria-hidden className="absolute -bottom-px left-0 right-0 h-0.5 bg-brand-800" />
            )}
          </button>
        )
      })}
    </div>
  )
}
