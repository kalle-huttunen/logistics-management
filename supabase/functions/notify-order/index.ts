// Supabase Edge Function: Notify dispatchers when a customer creates an order.
// Caller must be authenticated. Recipients are derived server-side (all active
// admin+dispatcher email addresses) so the function cannot be used as an open
// email relay.
//
// Deploy: supabase functions deploy notify-order
//   (verify-jwt is ON by default; we also enforce authenticated role)
// Secrets: RESEND_API_KEY, ALLOWED_ORIGINS

import "jsr:@supabase/functions-js/edge-runtime.d.ts"
import { createClient } from "jsr:@supabase/supabase-js@2"
import {
  corsHeaders,
  handlePreflight,
  jsonError,
  jsonOk,
  parseJsonBody,
  requireAuthenticated,
} from "../_shared/auth.ts"
import { logError, serveWithErrors } from "../_shared/errors.ts"
import { buildEmailHtml, type OrderWithJoins } from "./email.ts"

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')
const FROM_EMAIL = Deno.env.get('FROM_EMAIL') ?? 'Example Logistics <noreply@example.com>'

interface NotifyPayload {
  order_id: string
}

serveWithErrors('notify-order', async (req) => {
  const preflight = handlePreflight(req)
  if (preflight) return preflight

  const headers = corsHeaders(req)

  if (req.method !== 'POST') {
    return jsonError(405, 'Method not allowed', headers)
  }

  const auth = await requireAuthenticated(req)
  if (!auth.ok) return jsonError(auth.status, auth.error, headers)

  if (!RESEND_API_KEY) {
    logError('notify-order', 'RESEND_API_KEY not configured')
    return jsonError(500, 'Email service not configured', headers)
  }

  const payload = await parseJsonBody<NotifyPayload>(req, headers)
  if (payload instanceof Response) return payload
  if (!payload.order_id) {
    return jsonError(400, 'order_id required', headers)
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  )

  // Fetch order + customer name + dispatcher/admin recipients server-side so
  // the caller cannot spoof the destination.
  const [{ data: order, error: orderErr }, { data: dispatchers, error: recipErr }] =
    await Promise.all([
      supabase
        .from('orders')
        .select(`
          id,
          cargo_description,
          requested_date,
          notes,
          asiakkuus_route:asiakkuus_routes(name, pickup_address, delivery_address),
          customer:profiles!orders_customer_id_fkey(full_name)
        `)
        .eq('id', payload.order_id)
        .single<OrderWithJoins>(),
      supabase
        .from('profiles')
        .select('email')
        .in('role', ['admin', 'dispatcher'])
        .eq('active', true),
    ])

  if (orderErr || !order) return jsonError(404, 'Order not found', headers)
  if (recipErr) {
    logError('notify-order', 'failed to load dispatchers', { err: recipErr.message })
    return jsonError(500, 'Could not resolve recipients', headers)
  }

  const recipients = (dispatchers ?? [])
    .map((d) => d.email as string | null)
    .filter((e): e is string => !!e)

  if (recipients.length === 0) {
    return jsonOk({ skipped: true, reason: 'No dispatchers to notify' }, headers)
  }

  const subject = `Uusi tilaus: ${order.asiakkuus_route?.name ?? '—'}`
  const html = buildEmailHtml(order)

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: FROM_EMAIL,
      to: recipients,
      subject,
      html,
    }),
  })

  if (!res.ok) {
    const error = await res.text()
    logError('notify-order', 'resend send failed', { err: error })
    return jsonError(502, 'Email sending failed', headers)
  }

  const data = await res.json()
  return jsonOk({ success: true, id: data.id, recipient_count: recipients.length }, headers)
})
