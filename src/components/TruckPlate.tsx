/**
 * A truck identifier (TRK-101 …) rendered as a small Finnish licence plate:
 * white, 1 px ink border, 3 px radius, Semi Condensed figures and a thin EU
 * blue strip on the left edge. Use wherever a truck id is shown as a value.
 */
export default function TruckPlate({ plate, className }: { plate: string; className?: string }) {
  return (
    <span
      className={
        'inline-flex shrink-0 items-stretch overflow-hidden rounded-[var(--radius-plate)] border border-ink bg-white font-display text-small font-semibold leading-none tracking-[0.04em] text-ink' +
        (className ? ' ' + className : '')
      }
    >
      <span aria-hidden="true" className="w-1 shrink-0 bg-plate-eu" />
      <span className="px-1.5 py-[3px] whitespace-nowrap tabular-nums">{plate}</span>
    </span>
  )
}
