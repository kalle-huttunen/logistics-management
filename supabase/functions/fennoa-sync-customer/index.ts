// Supabase Edge Function: Sync asiakkuus → Fennoa customer
// Creates or updates a customer in Fennoa based on asiakkuus data.
//
// POST body: { asiakkuus_id: string }
//
// Deploy: supabase functions deploy fennoa-sync-customer
// Secrets: FENNOA_USER, FENNOA_API_KEY, FENNOA_BASE_URL (optional), ALLOWED_ORIGINS

import "jsr:@supabase/functions-js/edge-runtime.d.ts"
import { createClient } from "jsr:@supabase/supabase-js@2"
import { fennoaPostForm, fennoaPut } from "../_shared/fennoa.ts"
import {
  corsHeaders,
  handlePreflight,
  jsonError,
  jsonOk,
  parseJsonBody,
  requireAdmin,
} from "../_shared/auth.ts"
import { serveWithErrors } from "../_shared/errors.ts"

serveWithErrors('fennoa-sync-customer', async (req) => {
  const preflight = handlePreflight(req)
  if (preflight) return preflight

  const headers = corsHeaders(req)

  if (req.method !== 'POST') {
    return jsonError(405, 'Method not allowed', headers)
  }

  const auth = await requireAdmin(req)
  if (!auth.ok) return jsonError(auth.status, auth.error, headers)

  const payload = await parseJsonBody<{ asiakkuus_id?: string }>(req, headers)
  if (payload instanceof Response) return payload
  const { asiakkuus_id } = payload
  if (!asiakkuus_id) {
    return jsonError(400, 'asiakkuus_id required', headers)
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  )

  const { data: asiakkuus, error: fetchError } = await supabase
    .from('asiakkuudet')
    .select('*')
    .eq('id', asiakkuus_id)
    .single()

  if (fetchError || !asiakkuus) {
    return jsonError(404, 'Asiakkuus not found', headers)
  }

  const customerData: Record<string, string> = {
    name: asiakkuus.name,
    address: asiakkuus.address || '',
    postalcode: '',
    city: '',
    country_id: 'FI',
  }

  if (asiakkuus.y_tunnus) {
    customerData.business_id = asiakkuus.y_tunnus
  }
  if (asiakkuus.contact_email) {
    customerData.email = asiakkuus.contact_email
  }
  if (asiakkuus.contact_phone) {
    customerData.phone = asiakkuus.contact_phone
  }

  let fennoaCustomerId: number | null = null
  let fennoaCustomerNo: string | null = null

  if (asiakkuus.fennoa_customer_no) {
    const result = await fennoaPut(
      `/customer_api/${asiakkuus.fennoa_customer_no}`,
      customerData as unknown as Record<string, unknown>
    )

    if (!result.ok) {
      await supabase
        .from('asiakkuudet')
        .update({ fennoa_synced_at: null })
        .eq('id', asiakkuus_id)

      return jsonError(502, `Fennoa update failed: ${result.error}`, headers)
    }

    fennoaCustomerId = asiakkuus.fennoa_customer_id
    fennoaCustomerNo = asiakkuus.fennoa_customer_no
  } else {
    const result = await fennoaPostForm('/customer_api/add', customerData)

    if (!result.ok) {
      return jsonError(502, `Fennoa create failed: ${result.error}`, headers)
    }

    fennoaCustomerId = (result.data?.id as number) ?? null
    fennoaCustomerNo = (result.data?.customer_no as string) ?? null
  }

  await supabase
    .from('asiakkuudet')
    .update({
      fennoa_customer_id: fennoaCustomerId,
      fennoa_customer_no: fennoaCustomerNo,
      fennoa_synced_at: new Date().toISOString(),
    })
    .eq('id', asiakkuus_id)

  return jsonOk(
    {
      success: true,
      fennoa_customer_id: fennoaCustomerId,
      fennoa_customer_no: fennoaCustomerNo,
    },
    headers,
  )
})
