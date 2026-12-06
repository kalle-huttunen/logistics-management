// Supabase Edge Function: Send welcome message with login credentials to a new user
// Sends via email and/or SMS based on notification_config.
//
// Deploy: supabase functions deploy notify-welcome
//   (verify-jwt is ON by default; we also enforce admin role via requireAdmin)
// Secrets: RESEND_API_KEY, TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, ALLOWED_ORIGINS

import "jsr:@supabase/functions-js/edge-runtime.d.ts"
import { createClient } from "jsr:@supabase/supabase-js@2"
import type { ServiceClient } from "../_shared/auth.ts"
import {
  corsHeaders,
  handlePreflight,
  jsonError,
  jsonOk,
  parseJsonBody,
  requireAdmin,
} from "../_shared/auth.ts"
import { logError, serveWithErrors } from "../_shared/errors.ts"
import { isHttpUrl } from "../_shared/html.ts"
import { buildEmailHtml, type UserForWelcome } from "./email.ts"

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')
const FROM_EMAIL = Deno.env.get('FROM_EMAIL') ?? 'Example Logistics <noreply@example.com>'
const TWILIO_ACCOUNT_SID = Deno.env.get('TWILIO_ACCOUNT_SID')
const TWILIO_AUTH_TOKEN = Deno.env.get('TWILIO_AUTH_TOKEN')

interface WelcomePayload {
  user_id: string
  password: string
  login_url: string
}

interface NotificationConfig {
  email_enabled: boolean
  sms_enabled: boolean
  sms_provider: string
  sms_sender: string
}

async function getConfig(supabase: ServiceClient): Promise<NotificationConfig | null> {
  const { data, error } = await supabase
    .from('notification_config')
    .select('*')
    .limit(1)
    .single()

  if (error) {
    logError('notify-welcome', 'failed to read notification_config', { err: error.message })
    return null
  }
  return data as unknown as NotificationConfig
}

async function getUser(
  supabase: ServiceClient,
  userId: string,
): Promise<UserForWelcome | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('full_name, email, phone, role, mfa_required')
    .eq('id', userId)
    .single()
  if (error || !data) {
    logError('notify-welcome', 'failed to read target profile', { err: error?.message })
    return null
  }
  return data as unknown as UserForWelcome
}

async function sendEmail(
  user: UserForWelcome,
  login_url: string,
  password: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!RESEND_API_KEY) {
    return { ok: false, error: 'RESEND_API_KEY not configured' }
  }

  const html = buildEmailHtml(user, login_url, password)

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: FROM_EMAIL,
      to: [user.email],
      subject: 'Example Logistics Kuljetushallinta — Käyttäjätilisi on luotu',
      html,
    }),
  })

  if (!res.ok) {
    const error = await res.text()
    logError('notify-welcome', 'resend send failed', { err: error })
    return { ok: false, error }
  }
  return { ok: true }
}

async function sendSms(
  user: UserForWelcome,
  login_url: string,
  password: string,
  config: NotificationConfig,
): Promise<{ ok: boolean; error?: string }> {
  if (!user.phone) return { ok: false, error: 'No phone number' }

  if (config.sms_provider !== 'twilio') {
    return { ok: false, error: `Unknown SMS provider: ${config.sms_provider}` }
  }

  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN) {
    return { ok: false, error: 'Twilio credentials not configured' }
  }

  let message =
    `Example Logistics: Tilisi on luotu.\n` +
    `Kirjaudu: ${login_url}\n` +
    `Tunnus: ${user.email}\n` +
    `Salasana: ${password}`

  if (user.mfa_required) {
    message += `\nMFA käytössä — tarvitset Authenticator-sovelluksen.`
  }

  const url = `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Messages.json`
  const encoded = btoa(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`)

  const body = new URLSearchParams({
    To: user.phone,
    From: config.sms_sender,
    Body: message,
  })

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
    logError('notify-welcome', 'twilio send failed', { err: error })
    return { ok: false, error }
  }
  return { ok: true }
}

serveWithErrors('notify-welcome', async (req) => {
  const preflight = handlePreflight(req)
  if (preflight) return preflight

  const headers = corsHeaders(req)

  if (req.method !== 'POST') {
    return jsonError(405, 'Method not allowed', headers)
  }

  // Only admins can trigger welcome messages — the password lands in the payload.
  const auth = await requireAdmin(req)
  if (!auth.ok) return jsonError(auth.status, auth.error, headers)

  const payload = await parseJsonBody<WelcomePayload>(req, headers)
  if (payload instanceof Response) return payload

  if (!payload.user_id || !payload.password || !payload.login_url) {
    return jsonError(400, 'user_id, password, login_url required', headers)
  }
  // login_url becomes a link in the email and the SMS.
  if (!isHttpUrl(payload.login_url)) {
    return jsonError(400, 'login_url must be an http(s) URL', headers)
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  )

  const user = await getUser(supabase, payload.user_id)
  if (!user) return jsonError(404, 'Target user not found', headers)

  const config = await getConfig(supabase)
  if (!config) return jsonError(500, 'Notification config not found', headers)

  const results: Record<string, unknown> = {}

  if (config.email_enabled) {
    results.email = await sendEmail(user, payload.login_url, payload.password)
  }

  if (config.sms_enabled && user.phone) {
    results.sms = await sendSms(user, payload.login_url, payload.password, config)
  }

  return jsonOk({ success: true, results }, headers)
})
