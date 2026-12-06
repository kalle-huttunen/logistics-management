// Supabase Edge Function: Approve (and optionally send) a Fennoa sales invoice
// Used when admin manually triggers approval after review.
//
// POST body: { kirjaus_id: string, send?: boolean }
//
// Deploy: supabase functions deploy fennoa-approve-invoice
// Secrets: FENNOA_USER, FENNOA_API_KEY, FENNOA_BASE_URL (optional), ALLOWED_ORIGINS

import "jsr:@supabase/functions-js/edge-runtime.d.ts"
import { createClient } from "jsr:@supabase/supabase-js@2"
import { fennoaPostForm } from "../_shared/fennoa.ts"
import {
  corsHeaders,
  handlePreflight,
  jsonError,
  jsonOk,
  parseJsonBody,
  requireAdmin,
} from "../_shared/auth.ts"
import { logWarn, serveWithErrors } from "../_shared/errors.ts"

serveWithErrors('fennoa-approve-invoice', async (req) => {
  const preflight = handlePreflight(req)
  if (preflight) return preflight

  const headers = corsHeaders(req)

  if (req.method !== 'POST') {
    return jsonError(405, 'Method not allowed', headers)
  }

  const auth = await requireAdmin(req)
  if (!auth.ok) return jsonError(auth.status, auth.error, headers)

  const payload = await parseJsonBody<{ kirjaus_id?: string; send?: boolean }>(req, headers)
  if (payload instanceof Response) return payload
  const { kirjaus_id, send = false } = payload
  if (!kirjaus_id) {
    return jsonError(400, 'kirjaus_id required', headers)
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  )

  const { data: kirjaus } = await supabase
    .from('kirjaukset')
    .select('fennoa_invoice_id, fennoa_status')
    .eq('id', kirjaus_id)
    .single()

  if (!kirjaus?.fennoa_invoice_id) {
    return jsonError(400, 'No Fennoa invoice linked to this kirjaus', headers)
  }

  if (kirjaus.fennoa_status === 'approved' || kirjaus.fennoa_status === 'sent') {
    return jsonError(409, 'Invoice already approved/sent', headers)
  }

  const approveResult = await fennoaPostForm(
    `/sales_api/do/approve/${kirjaus.fennoa_invoice_id}`,
    {}
  )

  if (!approveResult.ok) {
    await supabase
      .from('kirjaukset')
      .update({
        fennoa_status: 'error',
        fennoa_error: `Approve failed: ${approveResult.error?.substring(0, 300)}`,
      })
      .eq('id', kirjaus_id)

    return jsonError(502, `Fennoa approve failed: ${approveResult.error}`, headers)
  }

  let finalStatus = 'approved'

  if (send) {
    const sendResult = await fennoaPostForm(
      `/sales_api/do/send/${kirjaus.fennoa_invoice_id}`,
      {}
    )

    if (sendResult.ok) {
      finalStatus = 'sent'
    } else {
      logWarn('fennoa-approve-invoice', 'send after approve failed', {
        err: sendResult.error,
        kirjaus_id,
      })
    }
  }

  await supabase
    .from('kirjaukset')
    .update({ fennoa_status: finalStatus, fennoa_error: null })
    .eq('id', kirjaus_id)

  return jsonOk({ success: true, status: finalStatus }, headers)
})
