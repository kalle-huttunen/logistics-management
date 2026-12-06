import { supabase } from './supabase'
import { logAction, AUDIT_ASSIGN_TRUCK, AUDIT_CHANGE_TRUCK, AUDIT_CLEAR_TRUCK } from './audit'
import type { Truck, TruckStatus } from '@/types/database'

export interface NewTruck {
  rekisterinumero: string
  merkki: string
  malli: string | null
  vuosi: number | null
  hyotykuorma_kg: number | null
  status: TruckStatus
  notes: string | null
}

export interface TruckUpdate {
  rekisterinumero?: string
  merkki?: string
  malli?: string | null
  vuosi?: number | null
  hyotykuorma_kg?: number | null
  status?: TruckStatus
  notes?: string | null
}

export interface ConflictInput {
  truckId: string
  requestedDate: string
  excludeOrderId?: string
}

export interface ConflictRow {
  id: string
  code: string
  asiakkuus_route: {
    name: string
    pickup_address: string
    delivery_address: string
  } | null
}

export async function listTrucks(): Promise<Truck[]> {
  const { data, error } = await supabase
    .from('trucks')
    .select('*')
    .order('rekisterinumero')
  if (error) throw error
  return (data ?? []) as Truck[]
}

export async function listActiveTrucks(): Promise<Truck[]> {
  const { data, error } = await supabase
    .from('trucks')
    .select('*')
    .eq('status', 'kaytossa')
    .order('rekisterinumero')
  if (error) throw error
  return (data ?? []) as Truck[]
}

export async function getTruck(id: string): Promise<Truck | null> {
  const { data, error } = await supabase
    .from('trucks')
    .select('*')
    .eq('id', id)
    .single()
  if (error) return null
  return data as Truck
}

export async function createTruck(
  input: NewTruck,
): Promise<{ ok: true; id: string } | { ok: false; message: string }> {
  const { data, error } = await supabase
    .from('trucks')
    .insert(input)
    .select('id')
    .single()
  if (error) {
    console.error('Truck insert failed', error)
    return { ok: false, message: error.message }
  }
  return { ok: true, id: (data as { id: string }).id }
}

export async function updateTruck(
  id: string,
  patch: TruckUpdate,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const { error } = await supabase.from('trucks').update(patch).eq('id', id)
  if (error) {
    console.error('Truck update failed', error)
    return { ok: false, message: error.message }
  }
  return { ok: true }
}

export async function findTruckConflicts(
  input: ConflictInput,
): Promise<ConflictRow[]> {
  let q = supabase
    .from('orders')
    .select<string, ConflictRow>(
      'id, code, asiakkuus_route:asiakkuus_routes(name, pickup_address, delivery_address)',
    )
    .eq('truck_id', input.truckId)
    .eq('requested_date', input.requestedDate)
    .neq('status', 'kirjattu')
    .is('deleted_at', null)
    .limit(5)
  if (input.excludeOrderId) q = q.neq('id', input.excludeOrderId)
  const { data, error } = await q
  if (error) throw error
  return data ?? []
}

// Audit row for a change of an order's planned truck: assign, change or
// clear, by the stored truck before the write and the new one. `plateOf`
// resolves a truck id to its plate for the Loki page. No row when nothing
// changed.
export function logTruckChange(
  orderId: string,
  previousTruckId: string | null,
  newTruckId: string | null,
  plateOf: (truckId: string | null) => string | undefined,
  warnedConflictWith: string[] = [],
) {
  if (!previousTruckId && newTruckId) {
    logAction(AUDIT_ASSIGN_TRUCK, 'order', orderId, {
      truck_id: newTruckId,
      rekisterinumero: plateOf(newTruckId),
      warned_conflict_with: warnedConflictWith,
    })
  } else if (previousTruckId && newTruckId && previousTruckId !== newTruckId) {
    logAction(AUDIT_CHANGE_TRUCK, 'order', orderId, {
      from_truck_id: previousTruckId,
      to_truck_id: newTruckId,
      from_rekisterinumero: plateOf(previousTruckId),
      to_rekisterinumero: plateOf(newTruckId),
      warned_conflict_with: warnedConflictWith,
    })
  } else if (previousTruckId && !newTruckId) {
    logAction(AUDIT_CLEAR_TRUCK, 'order', orderId, {
      from_truck_id: previousTruckId,
      from_rekisterinumero: plateOf(previousTruckId),
    })
  }
}
