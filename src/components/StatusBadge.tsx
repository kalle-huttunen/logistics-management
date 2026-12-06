import type { OrderStatus } from '@/types/database'
import StatusPill from '@/components/StatusPill'

/**
 * @deprecated Use <StatusPill /> directly.
 * Kept so existing call-sites (CustomerOrderView, KalenteriPage) keep working
 * while the codebase migrates to the new primitive per audit CC1.
 */
export default function StatusBadge({ status }: { status: OrderStatus }) {
  return <StatusPill status={status} />
}
