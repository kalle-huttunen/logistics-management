import { Link, useInRouterContext } from 'react-router-dom'
import Card from './Card'

export interface KpiItem {
  label: string
  value: string | number
  /** Colour the value when it asks for action (e.g. items waiting for approval). */
  emphasis?: 'default' | 'attention'
  /** Optional click filter toggle. */
  onClick?: () => void
  /** Optional active filter highlight when onClick is used. */
  active?: boolean
  /** Optional route link (e.g. '/kirjaukset'). */
  href?: string
}

export default function KpiCard({
  label,
  value,
  emphasis = 'default',
  active = false,
}: Pick<KpiItem, 'label' | 'value' | 'emphasis' | 'active'>) {
  return (
    <Card
      className={
        'px-3 py-2 transition-colors duration-150 ' +
        (active ? 'border-brand-800 bg-brand-50/70 ring-1 ring-brand-800' : '')
      }
    >
      <div className="text-label font-medium text-ink-3">{label}</div>
      <div
        className={
          'font-display text-title font-semibold tabular-nums ' +
          (emphasis === 'attention' ? 'text-warning' : active ? 'text-brand-800' : 'text-ink')
        }
      >
        {value}
      </div>
    </Card>
  )
}

/**
 * Strip layout for KPI rows on laptops. Falls back to a 2/4-col grid of
 * full KpiCard tiles on phones + tablets, then collapses to an inline
 * pill row at lg+. Supports interactive quick-filter buttons and route links.
 */
export function KpiStrip({ items }: { items: KpiItem[] }) {
  return (
    <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3 lg:flex lg:flex-wrap lg:items-center lg:gap-x-5 lg:gap-y-1 lg:rounded-[var(--radius-card)] lg:border lg:border-canvas-border lg:bg-white lg:px-4 lg:py-2">
      {items.map((it) => (
        <KpiCounter key={it.label} {...it} />
      ))}
    </div>
  )
}

function KpiCounter({
  label,
  value,
  emphasis = 'default',
  onClick,
  active = false,
  href,
}: KpiItem) {
  const inRouter = useInRouterContext()

  const desktopContent = (
    <span
      className={
        'hidden lg:inline-flex lg:items-baseline lg:gap-2 ' +
        (onClick || href
          ? 'rounded-md px-2 py-1 transition-colors duration-150 ' +
            (active
              ? 'bg-brand-50 font-medium text-brand-800 ring-1 ring-brand-800'
              : 'hover:bg-canvas')
          : '')
      }
    >
      <span className={active ? 'text-small text-brand-800' : 'text-small text-ink-3'}>
        {label}
      </span>
      <span
        className={
          'font-display text-title font-semibold leading-none tabular-nums ' +
          (emphasis === 'attention' ? 'text-warning' : active ? 'text-brand-800' : 'text-ink')
        }
      >
        {value}
      </span>
    </span>
  )

  const mobileContent = (
    <div className="lg:hidden">
      <KpiCard label={label} value={value} emphasis={emphasis} active={active} />
    </div>
  )

  if (href) {
    const linkCls =
      'block rounded-[var(--radius-card)] text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-800'
    return inRouter ? (
      <Link to={href} className={linkCls}>
        {mobileContent}
        {desktopContent}
      </Link>
    ) : (
      <a href={href} className={linkCls}>
        {mobileContent}
        {desktopContent}
      </a>
    )
  }

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-pressed={active}
        className="block min-h-11 rounded-[var(--radius-card)] text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-800 lg:pointer-fine:min-h-0"
      >
        {mobileContent}
        {desktopContent}
      </button>
    )
  }

  return (
    <>
      {mobileContent}
      {desktopContent}
    </>
  )
}
