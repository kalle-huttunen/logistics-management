import { supabase } from './supabase'
import { logAction } from './audit'
import { notifyDriverAssigned } from './notifications'
import { logTruckChange } from './trucks'
import type { Order } from '@/types/database'

// Case-insensitive substring match across the fields users typically search
// in order lists (Kanban / Arkisto). Empty/whitespace query matches everything.
export function matchesOrderSearch(order: Order, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  return (
    (order.asiakkuus_route?.name ?? '').toLowerCase().includes(q) ||
    (order.asiakkuus_route?.pickup_address ?? '').toLowerCase().includes(q) ||
    (order.asiakkuus_route?.delivery_address ?? '').toLowerCase().includes(q) ||
    order.cargo_description.toLowerCase().includes(q) ||
    (order.customer?.full_name ?? '').toLowerCase().includes(q) ||
    (order.driver?.full_name ?? '').toLowerCase().includes(q) ||
    (order.asiakkuus?.name ?? '').toLowerCase().includes(q) ||
    (order.notes ?? '').toLowerCase().includes(q)
  )
}

// The step between 'tilattu' and 'kuski_maaritetty' follows driver_id and is
// taken by the database (trigger orders_sync_assignment_status, migration
// 008), from the row as it is when written. This conditional update repeats
// that rule for a database the migration has not reached yet. Its filter is
// evaluated against the current row, never the caller's copy, so a stale
// board cannot regress progress; with the trigger in place it matches no row.
export async function syncAssignmentStatus(orderId: string, driverSet: boolean) {
  const { error } = driverSet
    ? await supabase
        .from('orders')
        .update({ status: 'kuski_maaritetty' })
        .eq('id', orderId)
        .eq('status', 'tilattu')
        .not('driver_id', 'is', null)
    : await supabase
        .from('orders')
        .update({ status: 'tilattu' })
        .eq('id', orderId)
        .eq('status', 'kuski_maaritetty')
        .is('driver_id', null)
  // The driver write already succeeded; the trigger owns the status once
  // migration 008 is applied, so a failure here is logged, not surfaced.
  if (error) console.error('Order status sync failed:', error)
}

// The order's driver and truck as stored now. Assignment decisions (ask
// before replacing a driver, notify the replaced one, the truck audit verb)
// read this rather than a board that may be out of date. null when the read
// fails or the order is gone; the error is logged.
export async function fetchAssignment(orderId: string) {
  const { data, error } = await supabase
    .from('orders')
    .select('driver_id, truck_id')
    .eq('id', orderId)
    .maybeSingle()
  if (error) console.error('Order assignment read failed:', error)
  return (data as { driver_id: string | null; truck_id: string | null } | null) ?? null
}

// Unassign the driver from an order. A 'kuski_maaritetty' order goes back to
// 'tilattu'; later statuses keep their progress. The driver who is told and
// audited is the stored one, not a possibly stale copy's. Audits the change so
// /loki shows it.
export async function clearDriver(orderId: string) {
  const current = await fetchAssignment(orderId)
  if (!current) return { ok: false as const, error: new Error('Order assignment read failed') }
  const oldDriverId = current.driver_id
  if (!oldDriverId) return { ok: true as const }
  const { error } = await supabase.from('orders').update({ driver_id: null }).eq('id', orderId)
  if (error) {
    console.error('Driver clear failed:', error)
    return { ok: false as const, error }
  }
  await syncAssignmentStatus(orderId, false)
  logAction('clear_driver', 'order', orderId, { previous_driver_id: oldDriverId })
  notifyDriverAssigned(orderId, oldDriverId, 'unassigned').catch(console.error)
  return { ok: true as const }
}

// Soft-delete an order (set deleted_at + deleted_by).
// Reversible via restoreOrder. RLS enforces who may call this.
export async function softDeleteOrder(orderId: string, userId: string) {
  const { error } = await supabase
    .from('orders')
    .update({
      deleted_at: new Date().toISOString(),
      deleted_by: userId,
    })
    .eq('id', orderId)

  if (error) {
    console.error('Order delete failed:', error)
    return { ok: false as const, error }
  }
  logAction('delete', 'order', orderId)
  return { ok: true as const }
}

// Assign or change a driver. A 'tilattu' order moves to 'kuski_maaritetty';
// later statuses are preserved. Notifies the new driver and (if replacing)
// the previous driver, taken from the stored row rather than the caller's
// copy. Caller decides whether to confirm a driver change first (read the
// stored driver with fetchAssignment for that, too).
export async function assignDriver(
  orderId: string,
  driverId: string,
  knownDriverName?: string | null,
) {
  const current = await fetchAssignment(orderId)
  if (!current) return { ok: false as const, error: new Error('Order assignment read failed') }
  const oldDriverId = current.driver_id
  const { error } = await supabase.from('orders').update({ driver_id: driverId }).eq('id', orderId)
  if (error) {
    console.error('Driver assignment failed:', error)
    return { ok: false as const, error }
  }
  await syncAssignmentStatus(orderId, true)

  // Resolve the driver name into the audit metadata so the Loki page can
  // render 'määritti kuskin Jari Kettunen' instead of an opaque short id.
  let resolvedName: string | null = knownDriverName ?? null
  if (resolvedName === null) {
    const { data: driverRow } = await supabase
      .from('profiles')
      .select('full_name')
      .eq('id', driverId)
      .maybeSingle()
    resolvedName = driverRow?.full_name ?? null
  }
  logAction('assign_driver', 'order', orderId, {
    driver_id: driverId,
    driver_name: resolvedName,
    previous_driver_id: oldDriverId,
  })

  notifyDriverAssigned(orderId, driverId, 'assigned').catch(console.error)
  if (oldDriverId && oldDriverId !== driverId) {
    notifyDriverAssigned(orderId, oldDriverId, 'unassigned').catch(console.error)
  }

  return { ok: true as const }
}

// Assign or clear a truck against the stored order row and record the audit verb.
export async function assignOrderTruck(
  orderId: string,
  newTruckId: string | null,
  resolvePlate: (id: string | null) => string | undefined,
  warnedConflictWith: string[] = [],
) {
  const current = await fetchAssignment(orderId)
  if (!current) return { ok: false as const, error: new Error('Order assignment read failed') }
  if (current.truck_id === newTruckId) return { ok: true as const, unchanged: true as const }

  const { error } = await supabase.from('orders').update({ truck_id: newTruckId }).eq('id', orderId)
  if (error) {
    console.error('Truck assignment failed:', error)
    return { ok: false as const, error }
  }

  logTruckChange(orderId, current.truck_id, newTruckId, resolvePlate, warnedConflictWith)
  return { ok: true as const, unchanged: false as const }
}

// Archive a completed order (reversible via unarchiveOrder).
export async function archiveOrder(orderId: string) {
  const { error } = await supabase.from('orders').update({ archived: true }).eq('id', orderId)
  if (error) {
    console.error('Order archive failed:', error)
    return { ok: false as const, error }
  }
  logAction('archive', 'order', orderId)
  return { ok: true as const }
}

// Unarchive an archived order back to active views.
export async function unarchiveOrder(orderId: string) {
  const { error } = await supabase.from('orders').update({ archived: false }).eq('id', orderId)
  if (error) {
    console.error('Order unarchive failed:', error)
    return { ok: false as const, error }
  }
  logAction('unarchive', 'order', orderId)
  return { ok: true as const }
}

// Restore a soft-deleted order.
export async function restoreOrder(orderId: string) {
  const { error } = await supabase
    .from('orders')
    .update({ deleted_at: null, deleted_by: null })
    .eq('id', orderId)

  if (error) {
    console.error('Order restore failed:', error)
    return { ok: false as const, error }
  }
  logAction('restore', 'order', orderId)
  return { ok: true as const }
}
