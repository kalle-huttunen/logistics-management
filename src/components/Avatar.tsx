function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

export default function Avatar({
  name,
  size = 32,
}: {
  name: string
  size?: number
}) {
  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-full border border-canvas-border bg-canvas font-semibold text-ink-2"
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.4),
      }}
      aria-hidden="true"
    >
      {initialsFor(name)}
    </div>
  )
}
