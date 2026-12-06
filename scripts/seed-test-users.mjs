#!/usr/bin/env node
// One-shot seed of test users for the Example Logistics app.
//
// Creates a test asiakkuus + six users (one admin per the running user, one
// demo admin, dispatcher, customer, driver, subcontractor). All accounts are
// created with:
//   - mfa_required = false           (skip TOTP for testing)
//   - must_change_password = false   (no first-login change page)
//   - email_confirm = true           (no confirmation mail required)
//
// Required env (read from process.env or .env.seed at the repo root):
//   SUPABASE_URL
//   SUPABASE_SERVICE_ROLE_KEY
//
// Get the service-role key from:
//   Supabase dashboard → your project → Project Settings → API → service_role
//
// Recommended (one-time setup):
//   cp .env.seed.example .env.seed
//   # edit .env.seed and fill in real values
//   npm run seed:users
//
// Or inline:
//   SUPABASE_URL=https://<id>.supabase.co \
//   SUPABASE_SERVICE_ROLE_KEY=eyJ... \
//   npm run seed:users
//
// Save the printed passwords. Re-running is idempotent — existing users are
// reported as such and not modified (their old password remains valid).

import { createClient } from '@supabase/supabase-js'
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

// Optional .env.seed loader. Keeps the service-role key out of .env.local
// (which is meant for VITE_* and could end up shipped if someone misuses it).
function loadDotEnvSeed() {
  const here = dirname(fileURLToPath(import.meta.url))
  const envPath = join(here, '..', '.env.seed')
  if (!existsSync(envPath)) return
  const content = readFileSync(envPath, 'utf8')
  for (const rawLine of content.split('\n')) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const m = line.match(/^([A-Z_][A-Z0-9_]*)\s*=\s*(.*)$/)
    if (!m) continue
    const [, key, rawVal] = m
    const val = rawVal.replace(/^["']|["']$/g, '')
    if (!process.env[key]) process.env[key] = val
  }
}
loadDotEnvSeed()

const SUPABASE_URL = process.env.SUPABASE_URL
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.')
  console.error('')
  console.error('Either:')
  console.error('  1) cp .env.seed.example .env.seed  (then edit it)')
  console.error('  2) Pass them inline:')
  console.error('     SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run seed:users')
  console.error('')
  console.error('Get the values from Supabase dashboard → Project Settings → API.')
  process.exit(1)
}

if (!/supabase\.co$/.test(new URL(SUPABASE_URL).hostname)) {
  console.error(`Refusing: SUPABASE_URL hostname does not look like supabase.co (${SUPABASE_URL})`)
  process.exit(1)
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
})

function genPassword() {
  // 21 chars: prefix + 16 hex chars + delimiter. Comfortably above the
  // 12-char floor and copy-pasteable without ambiguity.
  const blob = randomBytes(8).toString('hex')
  return `Example-${blob.slice(0, 4)}-${blob.slice(4, 8)}!${blob.slice(8, 12)}`
}

const ASIAKKUUS_NAME = 'Testi-asiakkuus Oy'

async function ensureAsiakkuus() {
  const { data: existing, error: lookupError } = await supabase
    .from('asiakkuudet')
    .select('id')
    .eq('name', ASIAKKUUS_NAME)
    .limit(1)
  if (lookupError) throw lookupError
  if (existing && existing.length) return existing[0].id

  const { data, error } = await supabase
    .from('asiakkuudet')
    .insert({
      name: ASIAKKUUS_NAME,
      y_tunnus: '1234567-8',
      contact_email: 'asiakas@example.test',
      active: true,
    })
    .select('id')
    .single()
  if (error) throw error
  return data.id
}

const asiakkuusId = await ensureAsiakkuus()
console.log(`asiakkuus: ${ASIAKKUUS_NAME}  (${asiakkuusId})`)
console.log('')

const ownerEmail = process.env.SEED_OWNER_EMAIL
const ownerName = process.env.SEED_OWNER_NAME

const users = [
  ...(ownerEmail && ownerName
    ? [{ email: ownerEmail, full_name: ownerName, role: 'admin' }]
    : []),
  { email: 'admin@example.test',     full_name: 'Mikko Tiihonen',  role: 'admin' },
  { email: 'ajo@example.test',       full_name: 'Anne Pulkkinen',  role: 'dispatcher' },
  { email: 'asiakas@example.test',   full_name: 'Petri Hakulinen', role: 'customer', asiakkuus_id: asiakkuusId },
  { email: 'kuski@example.test',     full_name: 'Jari Kettunen',   role: 'driver' },
  { email: 'aliha@example.test',     full_name: 'Markus Räsänen',  role: 'subcontractor' },
]

const colRole = 'role'.padEnd(14)
const colEmail = 'email'.padEnd(28)
console.log(`${colRole} ${colEmail} password`)
console.log(`${'-'.repeat(14)} ${'-'.repeat(28)} ${'-'.repeat(28)}`)

for (const u of users) {
  const password = genPassword()
  const { data, error } = await supabase.auth.admin.createUser({
    email: u.email,
    password,
    email_confirm: true,
    user_metadata: {
      full_name: u.full_name,
      role: u.role,
      phone: '',
      asiakkuus_id: u.asiakkuus_id ?? '',
      mfa_required: false,
      must_change_password: false,
    },
  })

  if (error) {
    if (error.message.toLowerCase().includes('already') || error.message.toLowerCase().includes('exist')) {
      console.log(`${u.role.padEnd(14)} ${u.email.padEnd(28)} (already exists — not modified)`)
    } else {
      console.error(`${u.role.padEnd(14)} ${u.email.padEnd(28)} ERROR: ${error.message}`)
    }
    continue
  }

  console.log(`${u.role.padEnd(14)} ${u.email.padEnd(28)} ${password}`)
}

console.log('')
console.log('Save these now. Passwords are not stored anywhere — re-running the')
console.log('script will skip existing users and you will not see the original')
console.log('password again. Use the Käyttäjät tab (or trigger a password reset')
console.log('via LoginPage) to recover access if you lose them.')
