#!/usr/bin/env node
// Demo trucks (kalusto) for the /kalusto tab and as truck_id targets for
// seeded orders.
//
// Inserts 5 trucks with realistic Finnish plates and common hauler brands.
// One truck is `huollossa` so the /kalusto status filter has variation; the
// rest are `kaytossa` and become assignment candidates for seeded orders.
//
// Required env (read from .env.seed or process.env):
//   SUPABASE_URL
//   SUPABASE_SERVICE_ROLE_KEY
//
// Run order matters:
//   npm run seed:users   →  npm run seed:trucks  →  npm run seed:orders
//
// Trucks must exist BEFORE seed:orders because seed:orders assigns truck_id
// on non-`tilattu` orders. Conversely, seed:trucks deletes any existing demo
// truck rows first — if a kirjaus or order already references one of these
// plates, the delete fails with a FK violation. Re-run seed:orders after
// re-seeding trucks to refresh those references.
//
// Idempotent: deletes rows where rekisterinumero matches the demo set, then
// re-inserts. Safe to re-run.

import { createClient } from '@supabase/supabase-js'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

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
  console.error('Set them in .env.seed (cp .env.seed.example .env.seed) or pass inline.')
  process.exit(1)
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
})

const TRUCKS = [
  {
    rekisterinumero: 'TRK-101',
    merkki: 'Volvo',
    malli: 'FH16 750',
    vuosi: 2021,
    hyotykuorma_kg: 28000,
    status: 'kaytossa',
    last_known_odometer: 412300,
    notes: null,
  },
  {
    rekisterinumero: 'TRK-102',
    merkki: 'Scania',
    malli: 'R 500',
    vuosi: 2020,
    hyotykuorma_kg: 26000,
    status: 'kaytossa',
    last_known_odometer: 589100,
    notes: null,
  },
  {
    rekisterinumero: 'TRK-103',
    merkki: 'MAN',
    malli: 'TGX 26.510',
    vuosi: 2022,
    hyotykuorma_kg: 26000,
    status: 'kaytossa',
    last_known_odometer: 178600,
    notes: null,
  },
  {
    rekisterinumero: 'TRK-104',
    merkki: 'Mercedes-Benz',
    malli: 'Actros 2651',
    vuosi: 2019,
    hyotykuorma_kg: 28000,
    status: 'huollossa',
    last_known_odometer: 712450,
    notes: 'Vuosihuolto kesken',
  },
  {
    rekisterinumero: 'TRK-105',
    merkki: 'DAF',
    malli: 'XF 480',
    vuosi: 2018,
    hyotykuorma_kg: 24000,
    status: 'kaytossa',
    last_known_odometer: 845200,
    notes: null,
  },
]

const plates = TRUCKS.map((t) => t.rekisterinumero)

console.log(`Re-seeding ${TRUCKS.length} demo trucks: ${plates.join(', ')}`)
console.log('')

const { error: deleteErr } = await supabase
  .from('trucks')
  .delete()
  .in('rekisterinumero', plates)
if (deleteErr) {
  console.error('Failed to clear existing demo trucks:', deleteErr.message)
  console.error('(If this is a FK violation, an order or kirjaus still references')
  console.error(' one of these plates. Clear those first, or change the demo plates.)')
  process.exit(1)
}

const { error: insertErr } = await supabase.from('trucks').insert(TRUCKS)
if (insertErr) {
  console.error('Insert failed:', insertErr.message)
  process.exit(1)
}

const byStatus = TRUCKS.reduce((acc, t) => {
  acc[t.status] = (acc[t.status] ?? 0) + 1
  return acc
}, {})

console.log(`✓ Inserted ${TRUCKS.length} demo trucks.`)
console.log(`  kaytossa:  ${byStatus.kaytossa ?? 0}`)
console.log(`  huollossa: ${byStatus.huollossa ?? 0}`)
console.log(`  poistettu: ${byStatus.poistettu ?? 0}`)
console.log('')
console.log('Run `npm run seed:orders` next to attach truck_id to the demo orders.')
