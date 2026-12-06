// Work-time math shared by Driver/Admin tyoaika views and the
// employee detail panel. Handles overnight shifts (end < start) by
// rolling 24h forward.
export function workMinutes(start: string, end: string, breakMin: number): number {
  const [sh, sm] = start.split(':').map(Number)
  const [eh, em] = end.split(':').map(Number)
  let totalMin = eh * 60 + em - (sh * 60 + sm) - breakMin
  if (totalMin < 0) totalMin += 24 * 60
  return totalMin
}

export function formatWorkHours(start: string, end: string, breakMin: number): string {
  const totalMin = workMinutes(start, end, breakMin)
  const hours = Math.floor(totalMin / 60)
  const mins = totalMin % 60
  return `${hours}h ${mins > 0 ? `${mins}min` : ''}`
}
