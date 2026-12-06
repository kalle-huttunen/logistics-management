import { supabase } from './supabase'

type EntityType = 'order' | 'kirjaus' | 'tyoaika' | 'user' | 'asiakkuus' | 'asiakkuus_route' | 'asiakkuus_route_price' | 'fennoa' | 'config' | 'truck'

export const AUDIT_ASSIGN_TRUCK = 'assign_truck'
export const AUDIT_CHANGE_TRUCK = 'change_truck'
export const AUDIT_CLEAR_TRUCK = 'clear_truck'

/**
 * Log an action to the audit trail.
 * Fire-and-forget — does not throw on failure.
 */
export async function logAction(
  action: string,
  entityType: EntityType,
  entityId?: string,
  metadata?: Record<string, unknown>
) {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return

  await supabase.from('audit_log').insert({
    actor_id: user.id,
    action,
    entity_type: entityType,
    entity_id: entityId ?? null,
    metadata: metadata ?? {},
  })
}
