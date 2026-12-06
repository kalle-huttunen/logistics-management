// Supabase Edge Function: Notify driver via email + SMS when assigned (or unassigned)
// Reads notification_config from DB to determine which channels are enabled.
// Caller must be admin or dispatcher; driver contact info is derived server-side
// to prevent the function from acting as an open mail/SMS relay.
//
// Deploy: supabase functions deploy notify-driver-assigned
//   (verify-jwt is ON by default; we also enforce role via requireRole)
// Secrets:
//   supabase secrets set RESEND_API_KEY=re_xxxxx
//   supabase secrets set TWILIO_ACCOUNT_SID=ACxxxxx
//   supabase secrets set TWILIO_AUTH_TOKEN=xxxxx
//   supabase secrets set ALLOWED_ORIGINS=https://app.example.com,...

import "jsr:@supabase/functions-js/edge-runtime.d.ts"
import { createClient } from "jsr:@supabase/supabase-js@2"
import type { ServiceClient } from "../_shared/auth.ts"
import {
  corsHeaders,
  handlePreflight,
  jsonError,
  jsonOk,
  parseJsonBody,
  requireRole,
} from "../_shared/auth.ts"
import { logError, serveWithErrors } from "../_shared/errors.ts"
import { buildEmailHtml, type NotifyType, type OrderData } from "./email.ts"

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')
const FROM_EMAIL = Deno.env.get('FROM_EMAIL') ?? 'Example Logistics <noreply@example.com>'
const TWILIO_ACCOUNT_SID = Deno.env.get('TWILIO_ACCOUNT_SID')
const TWILIO_AUTH_TOKEN = Deno.env.get('TWILIO_AUTH_TOKEN')

interface AssignPayload {
  type?: NotifyType
  order_id: string
  driver_id: string
}

interface DriverData {
  email: string
  phone: string | null
  full_name: string
}

interface NotificationConfig {
  email_enabled: boolean
  sms_enabled: boolean
  sms_provider: string
  sms_sender: string
  notify_on_assign: boolean
}

async function getConfig(
  supabase: ServiceClient,
): Promise<NotificationConfig | null> {
  const { data, error } = await supabase
    .from('notification_config')
    .select('*')
    .limit(1)
    .single()
  if (error) {
    logError('notify-driver-assigned', 'failed to read notification_config', { err: error.message })
    return null
  }
  return data as unknown as NotificationConfig
}

async function sendEmail(
  driver: DriverData,
  order: OrderData,
  type: NotifyType,
): Promise<{ ok: boolean; error?: string }> {
  if (!RESEND_API_KEY) return { ok: false, error: 'RESEND_API_KEY not configured' }

  const routeName = order.asiakkuus_route?.name ?? ''

  const subject =
    type === 'unassigned'
      ? `Keikka poistettu sinulta: ${routeName}`
      : `Uusi keikka: ${routeName}`

  const html = buildEmailHtml(driver.full_name, order, type)

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: FROM_EMAIL,
      to: [driver.email],
      subject,
      html,
    }),
  })

  if (!res.ok) {
    const error = await res.text()
    logError('notify-driver-assigned', 'resend send failed', { err: error })
    return { ok: false, error }
  }
  return { ok: true }
}

async function sendSmsTwilio(
  phone: string,
  message: string,
  sender: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN) {
    return { ok: false, error: 'Twilio credentials not configured' }
  }

  const url = `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Messages.json`
  const encoded = btoa(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`)

  const body = new URLSearchParams({ To: phone, From: sender, Body: message })
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Authorization': `Basic ${encoded}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  })

  if (!res.ok) {
    const error = await res.text()
    logError('notify-driver-assigned', 'twilio send failed', { err: error })
    return { ok: false, error }
  }
  return { ok: true }
}

function sendSms(
  phone: string,
  message: string,
  provider: string,
  sender: string,
): Promise<{ ok: boolean; error?: string }> {
  switch (provider) {
    case 'twilio':
      return sendSmsTwilio(phone, message, sender)
    default:
      return Promise.resolve({ ok: false, error: `Unknown SMS provider: ${provider}` })
  }
}

serveWithErrors('notify-driver-assigned', async (req) => {
  const preflight = handlePreflight(req)
  if (preflight) return preflight

  const headers = corsHeaders(req)

  if (req.method !== 'POST') {
    return jsonError(405, 'Method not allowed', headers)
  }

  // Only admin/dispatcher may trigger driver notifications.
  const auth = await requireRole(req, ['admin', 'dispatcher'])
  if (!auth.ok) return jsonError(auth.status, auth.error, headers)

  const payload = await parseJsonBody<AssignPayload>(req, headers)
  if (payload instanceof Response) return payload

  if (!payload.order_id || !payload.driver_id) {
    return jsonError(400, 'order_id and driver_id required', headers)
  }

  const type: NotifyType = payload.type === 'unassigned' ? 'unassigned' : 'assigned'
  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  )

  // Derive order + driver server-side so callers can't spoof recipients.
  const [{ data: order, error: orderError }, { data: driver, error: driverError }] =
    await Promise.all([
      supabase
        .from('orders')
        .select('id, cargo_description, requested_date, notes, asiakkuus_route:asiakkuus_routes(name, pickup_address, delivery_address), truck:trucks(rekisterinumero, merkki)')
        .eq('id', payload.order_id)
        .single(),
      supabase
        .from('profiles')
        .select('email, phone, full_name, role, active')
        .eq('id', payload.driver_id)
        .single(),
    ])

  if (orderError || !order) return jsonError(404, 'Order not found', headers)
  if (driverError || !driver) return jsonError(404, 'Driver not found', headers)
  if (!driver.active) return jsonError(400, 'Driver is not active', headers)
  if (!['driver', 'subcontractor'].includes(driver.role as string)) {
    return jsonError(400, 'Target user is not a driver', headers)
  }

  const config = await getConfig(supabase)
  if (!config) return jsonError(500, 'Notification config not found', headers)

  if (!config.notify_on_assign) {
    return jsonOk({ skipped: true, reason: 'notify_on_assign disabled' }, headers)
  }

  const driverData: DriverData = {
    email: driver.email as string,
    phone: (driver.phone as string | null) ?? null,
    full_name: driver.full_name as string,
  }
  const orderData = order as unknown as OrderData

  const results: Record<string, unknown> = {}

  if (config.email_enabled) {
    results.email = await sendEmail(driverData, orderData, type)
  }

  if (config.sms_enabled && driverData.phone) {
    const truckLine =
      type === 'assigned' && orderData.truck
        ? ` Auto: ${orderData.truck.rekisterinumero}.`
        : ''
    const r = orderData.asiakkuus_route
    const routeLabel = r ? `${r.name} (${r.pickup_address} \u2192 ${r.delivery_address})` : '\u2014'
    const smsBody =
      type === 'unassigned'
        ? `Example Logistics: Keikka ${orderData.requested_date} ` +
          `(${routeLabel}) ` +
          `on siirretty toiselle kuljettajalle.`
        : `Example Logistics: Uusi keikka ${orderData.requested_date} - ` +
          `${routeLabel} ` +
          `(${orderData.cargo_description}).${truckLine}`

    results.sms = await sendSms(
      driverData.phone,
      smsBody,
      config.sms_provider,
      config.sms_sender,
    )
  }

  return jsonOk({ success: true, results }, headers)
})
