import type { Tyoaikakirjaus } from '@/types/database'
import Avatar from '@/components/Avatar'
import Button from '@/components/Button'
import StatusPill from '@/components/StatusPill'
import { formatDate, formatKm } from '@/lib/format'
import { formatWorkHours } from '@/lib/tyoaika'

export function AdminTyoaikaList({
  entries,
  onToggleApproval,
}: {
  entries: Tyoaikakirjaus[]
  onToggleApproval: (entry: Tyoaikakirjaus) => void
}) {
  return (
    <>
      <div className="hidden overflow-x-auto rounded-[var(--radius-card)] border border-canvas-border bg-white xl:block">
        <table className="w-full text-small">
          <thead>
            <tr className="border-b border-canvas-border text-left font-display text-small font-semibold text-ink-3">
              <th className="px-4 py-2">Päivämäärä</th>
              <th className="px-4 py-2">Kuljettaja</th>
              <th className="px-4 py-2">Työaika</th>
              <th className="px-4 py-2">Tauko</th>
              <th className="px-4 py-2">Km</th>
              <th className="px-4 py-2">Tila</th>
              <th className="px-4 py-2"><span className="sr-only">Toiminto</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-canvas-border">
            {entries.map((entry) => (
              <tr key={entry.id} className="hover:bg-canvas">
                <td className="whitespace-nowrap px-4 py-2 tabular-nums text-ink-2">
                  {formatDate(entry.paivamaara)}
                </td>
                <td className="px-4 py-2">
                  <div className="flex items-center gap-2">
                    <Avatar name={entry.driver?.full_name ?? ''} size={24} />
                    <div className="min-w-0">
                      <div className="truncate font-medium text-ink">
                        {entry.driver?.full_name}
                      </div>
                      {entry.notes && (
                        <div className="truncate text-label italic text-ink-3">
                          {entry.notes}
                        </div>
                      )}
                    </div>
                  </div>
                </td>
                <td className="whitespace-nowrap px-4 py-2">
                  <span className="font-medium tabular-nums text-ink">
                    {formatWorkHours(entry.start_time, entry.end_time, entry.break_minutes)}
                  </span>{' '}
                  <span className="tabular-nums text-ink-3">
                    ({entry.start_time.slice(0, 5)}–{entry.end_time.slice(0, 5)})
                  </span>
                </td>
                <td className="whitespace-nowrap px-4 py-2 tabular-nums text-ink-3">
                  {entry.break_minutes > 0 ? `${entry.break_minutes} min` : '-'}
                </td>
                <td className="whitespace-nowrap px-4 py-2 tabular-nums text-ink-2">
                  {entry.total_km != null ? formatKm(entry.total_km) : '-'}
                </td>
                <td className="px-4 py-2">
                  {entry.approved ? (
                    <StatusPill tone="ok" label="Hyväksytty" />
                  ) : (
                    <StatusPill tone="warn" label="Odottaa" />
                  )}
                </td>
                <td className="px-4 py-2 text-right">
                  <Button
                    variant={entry.approved ? 'ghost' : 'primary'}
                    onClick={() => onToggleApproval(entry)}
                  >
                    {entry.approved ? 'Peruuta' : 'Hyväksy'}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="space-y-2 xl:hidden">
        {entries.map((entry) => (
          <div
            key={entry.id}
            className={`rounded-[var(--radius-card)] border bg-white p-3 ${
              entry.approved ? 'border-success/30' : 'border-canvas-border'
            }`}
          >
            <div className="flex items-start gap-3">
              <Avatar name={entry.driver?.full_name ?? ''} size={32} />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="min-w-0 truncate text-small font-semibold text-ink">
                    {entry.driver?.full_name}
                  </div>
                  <span className="shrink-0 text-label tabular-nums text-ink-3">
                    {formatDate(entry.paivamaara)}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-small text-ink-2">
                  <span className="tabular-nums">
                    {entry.start_time.slice(0, 5)}–{entry.end_time.slice(0, 5)}
                  </span>
                  <span aria-hidden="true" className="text-ink-3">·</span>
                  <span className="font-medium tabular-nums text-ink">
                    {formatWorkHours(entry.start_time, entry.end_time, entry.break_minutes)}
                  </span>
                  {entry.break_minutes > 0 && (
                    <>
                      <span aria-hidden="true" className="text-ink-3">·</span>
                      <span className="tabular-nums text-ink-3">
                        tauko {entry.break_minutes} min
                      </span>
                    </>
                  )}
                  {entry.total_km != null && (
                    <>
                      <span aria-hidden="true" className="text-ink-3">·</span>
                      <span className="whitespace-nowrap tabular-nums text-ink-3">
                        {formatKm(entry.total_km)}
                      </span>
                    </>
                  )}
                </div>
                {entry.notes && (
                  <div className="mt-1 truncate text-label italic text-ink-3">
                    {entry.notes}
                  </div>
                )}
              </div>
            </div>
            <div className="mt-2 flex items-center justify-between gap-2 border-t border-canvas-border pt-2">
              {entry.approved ? (
                <StatusPill tone="ok" label="Hyväksytty" />
              ) : (
                <StatusPill tone="warn" label="Odottaa" />
              )}
              <Button
                variant={entry.approved ? 'ghost' : 'primary'}
                onClick={() => onToggleApproval(entry)}
              >
                {entry.approved ? 'Peruuta' : 'Hyväksy'}
              </Button>
            </div>
          </div>
        ))}
      </div>
    </>
  )
}
