import { supabase } from '@/lib/supabase'
import { logAction } from '@/lib/audit'
import { lookupUnitPrice } from '@/lib/pricing'
import type { Kirjaus, KirjausTyyppi } from '@/types/database'

export type CreateKirjausInput = {
  orderId: string
  driverId: string
  koodi: string
  tyyppi: KirjausTyyppi
  paivamaara: string
  asiakkuusRouteId: string
  truckId?: string | null
  odometerStart?: number | null
  odometerEnd?: number | null
}

export type CreateKirjausResult =
  | { ok: true; id: string | null }
  | { ok: false; message: string }

export async function createKirjaus(
  input: CreateKirjausInput,
): Promise<CreateKirjausResult> {
  const { orderId, driverId, koodi, tyyppi, paivamaara, asiakkuusRouteId } = input
  const unitPrice = await lookupUnitPrice(asiakkuusRouteId, tyyppi)

  const { data: inserted, error: insertError } = await supabase
    .from('kirjaukset')
    .insert({
      order_id: orderId,
      driver_id: driverId,
      koodi,
      tyyppi,
      paivamaara,
      unit_price: unitPrice,
      total_price: unitPrice,
      truck_id: input.truckId ?? null,
      odometer_start: input.odometerStart ?? null,
      odometer_end: input.odometerEnd ?? null,
    })
    .select('id')
    .single()

  if (insertError) {
    console.error('Kirjaus insert failed', insertError)
    return { ok: false, message: 'Kirjauksen tallennus epäonnistui' }
  }

  const { error: statusError } = await supabase
    .from('orders')
    .update({ status: 'kirjattu' })
    .eq('id', orderId)

  if (statusError) {
    console.error('Order status update to kirjattu failed', statusError)
    return {
      ok: false,
      message: 'Kirjaus tallennettu, mutta tilan päivitys epäonnistui',
    }
  }

  logAction('create', 'kirjaus', inserted?.id ?? null, {
    koodi,
    tyyppi,
    order_id: orderId,
    driver_id: driverId,
  })

  return { ok: true, id: inserted?.id ?? null }
}

export async function setKirjausApproval(id: string, approved: boolean) {
  const { error } = await supabase
    .from('kirjaukset')
    .update({ approved })
    .eq('id', id)

  if (error) {
    console.error('Kirjaus approval update failed:', error)
    return { ok: false as const, error }
  }

  logAction(approved ? 'approve' : 'unapprove', 'kirjaus', id)
  return { ok: true as const }
}

export function kmDriven(
  k: Pick<Kirjaus, 'odometer_start' | 'odometer_end'>,
): number | null {
  if (k.odometer_start == null || k.odometer_end == null) return null
  return k.odometer_end - k.odometer_start
}
