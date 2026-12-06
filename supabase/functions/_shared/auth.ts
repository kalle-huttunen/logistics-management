// Shared auth + CORS helpers for Edge Functions.
//
// Supabase's platform-level JWT verification only proves a token is valid —
// it does not enforce role. Without an explicit role check any authenticated
// user (driver, customer, subcontractor…) could trigger privileged functions
// such as fennoa-create-invoice, admin-create-user, or notify-welcome.
//
// Usage:
//   const auth = await requireAdmin(req)                      // admin only
//   const auth = await requireRole(req, ['admin','dispatcher'])
//   const auth = await requireAuthenticated(req)              // any logged-in user
//   if (!auth.ok) return jsonError(auth.status, auth.error, corsHeaders(req))

import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2"

// Loose alias for the service-role client we pass around between helpers.
// Newer @supabase/supabase-js generics make `ReturnType<typeof createClient>`
// resolve to a strict `<unknown, never, never, …>` shape that no longer matches
// what `createClient(url, key)` actually returns at the call site, so callers
// would hit TS2345. Keep the schema generics explicit and broad here.
// deno-lint-ignore no-explicit-any
export type ServiceClient = SupabaseClient<any, "public", "public"> // eslint-disable-line @typescript-eslint/no-explicit-any

export type UserRole = 'admin' | 'dispatcher' | 'customer' | 'driver' | 'subcontractor'

export interface AuthOk {
  ok: true
  userId: string
  role: UserRole
}
export interface AuthFail {
  ok: false
  status: number
  error: string
}

// Comma-separated list of origins allowed to call Edge Functions from browsers.
// Supply via `supabase secrets set ALLOWED_ORIGINS=https://app.example.com,https://staging.example.com`.
// Defaults below cover local dev; production must set the secret explicitly.
const DEFAULT_ALLOWED_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]

function allowedOrigins(): string[] {
  const raw = Deno.env.get('ALLOWED_ORIGINS')
  if (!raw) return DEFAULT_ALLOWED_ORIGINS
  return raw.split(',').map((s) => s.trim()).filter(Boolean)
}

export function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? ''
  const allowed = allowedOrigins()
  const match = allowed.includes(origin) ? origin : allowed[0] ?? ''
  return {
    'Access-Control-Allow-Origin': match,
    'Vary': 'Origin',
    'Access-Control-Allow-Headers':
      'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  }
}

export function handlePreflight(req: Request): Response | null {
  if (req.method !== 'OPTIONS') return null
  return new Response('ok', { headers: corsHeaders(req) })
}

export async function requireRole(
  req: Request,
  roles: readonly UserRole[],
): Promise<AuthOk | AuthFail> {
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

  if (!supabaseUrl || !anonKey || !serviceKey) {
    return { ok: false, status: 500, error: 'Supabase env not configured' }
  }

  const authHeader = req.headers.get('Authorization')
  if (!authHeader?.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Missing Authorization header' }
  }
  const token = authHeader.slice('Bearer '.length)

  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  })
  const { data: userData, error: userError } = await callerClient.auth.getUser(token)
  if (userError || !userData.user) {
    return { ok: false, status: 401, error: 'Invalid token' }
  }

  const admin = createClient(supabaseUrl, serviceKey)
  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .select('role, active')
    .eq('id', userData.user.id)
    .single()

  if (profileError || !profile) {
    return { ok: false, status: 403, error: 'Caller profile not found' }
  }
  if (!profile.active) {
    return { ok: false, status: 403, error: 'Account is not active' }
  }
  if (!roles.includes(profile.role as UserRole)) {
    return {
      ok: false,
      status: 403,
      error: `Requires one of: ${roles.join(', ')}`,
    }
  }

  return { ok: true, userId: userData.user.id, role: profile.role as UserRole }
}

export function requireAdmin(req: Request): Promise<AuthOk | AuthFail> {
  return requireRole(req, ['admin'])
}

export function requireAuthenticated(req: Request): Promise<AuthOk | AuthFail> {
  return requireRole(
    req,
    ['admin', 'dispatcher', 'customer', 'driver', 'subcontractor'],
  )
}

export function jsonError(
  status: number,
  message: string,
  headers: Record<string, string> = {},
  extra?: Record<string, unknown>,
): Response {
  return new Response(JSON.stringify({ error: message, ...extra }), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  })
}

export function jsonOk(
  body: unknown,
  headers: Record<string, string> = {},
  status = 200,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  })
}

// Parse a JSON request body or return a 400 response on parse failure.
// Use the `instanceof Response` narrowing pattern at the call site:
//   const body = await parseJsonBody<MyShape>(req, headers)
//   if (body instanceof Response) return body
export async function parseJsonBody<T>(
  req: Request,
  headers: Record<string, string>,
): Promise<T | Response> {
  try {
    return (await req.json()) as T
  } catch {
    return jsonError(400, 'Invalid JSON body', headers)
  }
}
