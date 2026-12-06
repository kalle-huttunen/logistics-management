import { supabase } from '@/lib/supabase'
import type { KirjausTyyppi } from '@/types/database'

export async function lookupUnitPrice(
  asiakkuusRouteId: string,
  tyyppi: KirjausTyyppi,
): Promise<number | null> {
  const { data } = await supabase
    .from('asiakkuus_route_prices')
    .select('unit_price')
    .eq('asiakkuus_route_id', asiakkuusRouteId)
    .eq('tyyppi', tyyppi)
    .eq('active', true)
    .maybeSingle()
  return data?.unit_price ?? null
}
