// Supabase Edge Function: admin-create-user
// Creates an auth user on behalf of an admin without replacing the admin's
// session (the plain supabase.auth.signUp path would do that, and RLS would
// then block the follow-up profile upsert).
//
// Caller flow:
//   1. Verify the JWT in Authorization: Bearer <token> belongs to a profile
//      with role = 'admin' and active = true.
//   2. Validate payload.
//   3. Use the service role to call auth.admin.createUser with the full
//      user_metadata payload. The handle_new_user trigger (migration 012)
//      reads that metadata and writes the profile row.
//   4. Return { user_id, email } on success.
//
// Deploy: supabase functions deploy admin-create-user
//   (leave JWT verification ON — we do our own admin check anyway, and the
//    built-in verify gives a cheap first filter)

import "jsr:@supabase/functions-js/edge-runtime.d.ts"
import { createClient } from "jsr:@supabase/supabase-js@2"
import {
  corsHeaders,
  handlePreflight,
  jsonError,
  jsonOk,
  parseJsonBody,
  requireAdmin,
  type UserRole,
} from "../_shared/auth.ts"
import { serveWithErrors } from "../_shared/errors.ts"

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

interface CreateUserPayload {
  email: string
  password: string
  full_name: string
  role: UserRole
  phone?: string | null
  asiakkuus_id?: string | null
  mfa_required?: boolean
  must_change_password?: boolean
}

serveWithErrors('admin-create-user', async (req) => {
  const preflight = handlePreflight(req)
  if (preflight) return preflight

  const headers = corsHeaders(req)

  if (req.method !== 'POST') {
    return jsonError(405, 'Method not allowed', headers)
  }

  const authResult = await requireAdmin(req)
  if (!authResult.ok) return jsonError(authResult.status, authResult.error, headers)

  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)

  const payload = await parseJsonBody<CreateUserPayload>(req, headers)
  if (payload instanceof Response) return payload

  const {
    email,
    password,
    full_name,
    role,
    phone,
    asiakkuus_id,
    mfa_required,
    must_change_password,
  } = payload

  if (!email || !password || !full_name || !role) {
    return jsonError(400, 'email, password, full_name ja role ovat pakollisia.', headers)
  }
  if (password.length < 12) {
    return jsonError(400, 'Salasanan tulee olla vähintään 12 merkkiä.', headers)
  }
  const allowedRoles: UserRole[] = [
    'admin',
    'dispatcher',
    'customer',
    'driver',
    'subcontractor',
  ]
  if (!allowedRoles.includes(role)) {
    return jsonError(400, `Tuntematon rooli: ${role}`, headers)
  }
  if (role === 'customer' && !asiakkuus_id) {
    return jsonError(400, 'Asiakas-rooli vaatii asiakkuuden (asiakkuus_id).', headers)
  }

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: {
      full_name,
      role,
      phone: phone ?? '',
      asiakkuus_id: asiakkuus_id ?? '',
      mfa_required: mfa_required ?? false,
      must_change_password: must_change_password ?? true,
    },
  })

  if (createError || !created.user) {
    const message = createError?.message ?? 'Käyttäjän luonti epäonnistui.'
    // Duplicate email comes back as a 422 from GoTrue; surface it verbatim so
    // the UI can translate.
    const status = message.toLowerCase().includes('already') ? 409 : 400
    return jsonError(status, message, headers)
  }

  return jsonOk(
    { user_id: created.user.id, email: created.user.email },
    headers,
  )
})
