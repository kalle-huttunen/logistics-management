#!/usr/bin/env node
// Demo orders for the Kalenteri (and Hallintapaneeli, Tilaukset) tabs.
//
// Creates ~20 orders spread across two weeks starting MAY 7 2026, using
// the test asiakkuus + the test customer/driver/subcontractor created by
// scripts/seed-test-users.mjs. Some days carry multiple orders so the
// week view shows multi-truck days clearly.
//
// Required env (read from .env.seed or process.env):
//   SUPABASE_URL
//   SUPABASE_SERVICE_ROLE_KEY
//
// Run:
//   npm run seed:orders
//
// Idempotent: deletes orders belonging to "Testi-asiakkuus Oy" first, then
// recreates the demo set. Re-run any time to refresh demo data.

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

// Look up the IDs created by seed-test-users.mjs.
const ASIAKKUUS_NAME = 'Testi-asiakkuus Oy'
const CUSTOMER_EMAIL = 'asiakas@example.test'
const DRIVER_EMAILS = ['kuski@example.test', 'aliha@example.test']
const ADMIN_EMAIL = 'admin@example.test'
// Active trucks created by seed-test-trucks.mjs. TRK-104 is `huollossa` and
// intentionally excluded — orders only assign to in-service trucks.
const TRUCK_PLATES = ['TRK-101', 'TRK-102', 'TRK-103', 'TRK-105']

async function lookup() {
  const { data: asiakkuus, error: asiakkuusErr } = await supabase
    .from('asiakkuudet')
    .select('id, name')
    .eq('name', ASIAKKUUS_NAME)
    .single()
  if (asiakkuusErr || !asiakkuus) {
    console.error(`Run seed-test-users first; ${ASIAKKUUS_NAME} not found.`)
    process.exit(1)
  }

  const { data: profiles, error: profilesErr } = await supabase
    .from('profiles')
    .select('id, email, role')
    .in('email', [CUSTOMER_EMAIL, ADMIN_EMAIL, ...DRIVER_EMAILS])
  if (profilesErr) throw profilesErr

  const byEmail = new Map(profiles.map((p) => [p.email, p]))

  const customer = byEmail.get(CUSTOMER_EMAIL)
  const admin = byEmail.get(ADMIN_EMAIL)
  const drivers = DRIVER_EMAILS.map((e) => byEmail.get(e)).filter(Boolean)

  if (!customer) {
    console.error(`Customer ${CUSTOMER_EMAIL} not found — run seed-test-users.`)
    process.exit(1)
  }
  if (!admin) {
    console.error(`Admin ${ADMIN_EMAIL} not found — run seed-test-users.`)
    process.exit(1)
  }
  if (drivers.length < 2) {
    console.error(`Need at least 2 drivers; found ${drivers.length}.`)
    process.exit(1)
  }

  const { data: trucksData, error: trucksErr } = await supabase
    .from('trucks')
    .select('id, rekisterinumero')
    .in('rekisterinumero', TRUCK_PLATES)
    .order('rekisterinumero')
  if (trucksErr) throw trucksErr
  const trucks = trucksData ?? []
  if (trucks.length < TRUCK_PLATES.length) {
    const found = trucks.map((t) => t.rekisterinumero).join(', ') || '(none)'
    console.warn(
      `Expected ${TRUCK_PLATES.length} active trucks (${TRUCK_PLATES.join(', ')}), ` +
        `found ${trucks.length} (${found}). Run \`npm run seed:trucks\` first; ` +
        'orders will fall back to null truck_id for any missing slots.',
    )
  }

  return { asiakkuus, customer, admin, drivers, trucks }
}

const { asiakkuus, customer, admin, drivers, trucks } = await lookup()

console.log(`asiakkuus: ${asiakkuus.name}  (${asiakkuus.id})`)
console.log(`customer:  ${customer.email}`)
console.log(`drivers:   ${drivers.map((d) => d.email).join(', ')}`)
console.log(`trucks:    ${trucks.map((t) => t.rekisterinumero).join(', ') || '(none)'}`)
console.log('')

// Wipe demo data — orders first (FK to routes), then the routes themselves.
// Cascading delete on asiakkuudet → routes → prices already covers prices.
const { error: deleteOrdersErr } = await supabase
  .from('orders')
  .delete()
  .eq('asiakkuus_id', asiakkuus.id)
if (deleteOrdersErr) {
  console.error('Failed to clear existing demo orders:', deleteOrdersErr.message)
  process.exit(1)
}
const { error: deleteRoutesErr } = await supabase
  .from('asiakkuus_routes')
  .delete()
  .eq('asiakkuus_id', asiakkuus.id)
if (deleteRoutesErr) {
  console.error('Failed to clear existing demo routes:', deleteRoutesErr.message)
  process.exit(1)
}

// Seed a small catalog of priced routes for this asiakkuus. Orders below
// reference these by id; cargo + weight + driver + truck remain per-order.
const ROUTES = [
  {
    name: 'Kuopio – Jyväskylä',
    pickup: 'Kuopio, Asemakatu 12',
    delivery: 'Jyväskylä, Vapaudenkatu 4',
    notes: null,
    prices: [{ tyyppi: 'tonni', unit_price: 38 }, { tyyppi: 'keikka', unit_price: 520 }],
  },
  {
    name: 'Siilinjärvi – Joensuu',
    pickup: 'Siilinjärvi, Toritie 5',
    delivery: 'Joensuu, Ruislahdenkatu 8',
    notes: null,
    prices: [{ tyyppi: 'tonni', unit_price: 42 }],
  },
  {
    name: 'Iisalmi – Kuopio',
    pickup: 'Iisalmi, Pohjolankatu 3',
    delivery: 'Kuopio, Tukikatu 15',
    notes: null,
    prices: [{ tyyppi: 'keikka', unit_price: 320 }, { tyyppi: 'kuutio', unit_price: 12 }],
  },
  {
    name: 'Kuopio – Mikkeli – Kuopio',
    pickup: 'Kuopio, Asemakatu 12',
    delivery: 'Mikkeli, Maaherrankatu 2',
    notes: 'Edestakainen, paluukuorma usein Pieksämäeltä.',
    prices: [{ tyyppi: 'keikka', unit_price: 780 }, { tyyppi: 'tonni', unit_price: 55 }],
  },
  {
    name: 'Kuopio – Kajaani',
    pickup: 'Kuopio, Iloharju 11',
    delivery: 'Kajaani, Kauppakatu 14',
    notes: null,
    prices: [{ tyyppi: 'tonni', unit_price: 48 }],
  },
  {
    name: 'Kuopio – Suonenjoki',
    pickup: 'Kuopio, Sairaalankatu 6',
    delivery: 'Suonenjoki, Keskuskatu 1',
    notes: null,
    prices: [{ tyyppi: 'keikka', unit_price: 240 }],
  },
]

const routeIds = []
for (const r of ROUTES) {
  const { data: routeRow, error: re } = await supabase
    .from('asiakkuus_routes')
    .insert({
      asiakkuus_id: asiakkuus.id,
      name: r.name,
      pickup_address: r.pickup,
      delivery_address: r.delivery,
      notes: r.notes,
    })
    .select('id')
    .single()
  if (re) {
    console.error('Failed to insert route:', re.message)
    process.exit(1)
  }
  routeIds.push(routeRow.id)
  for (const p of r.prices) {
    await supabase
      .from('asiakkuus_route_prices')
      .insert({ asiakkuus_route_id: routeRow.id, ...p })
  }
}
console.log(`✓ Seeded ${ROUTES.length} routes with priced (tyyppi, €) rows.`)

// 20 orders spread May 7 → May 22, 2026. Some days carry 3-4 trucks for
// the week-view "multiple trucks same day" story; some days have one;
// some are empty so the calendar shows variation.
//
// truckIdx picks one of the 4 active trucks (TRK-101, -102, -103, -105 in
// alphabetical order). Only set on non-`tilattu` orders — truck assignment
// happens at the same dispatcher step as driver assignment. Distribution is
// hand-tuned so TRK-101 looks busier than TRK-105.
const ORDERS = [
  // Thu May 7 — 4 trucks (busy day)
  { day: '2026-05-07', time: '07:00', driverIdx: 0, truckIdx: 0, status: 'kirjattu',         pickup: 'Kuopio, Asemakatu 12',     dropoff: 'Jyväskylä, Vapaudenkatu 4',  cargo: 'Betonielementit',       weight_kg: 14500 },
  { day: '2026-05-07', time: '08:30', driverIdx: 1, truckIdx: 1, status: 'lastattu',         pickup: 'Siilinjärvi, Toritie 5',   dropoff: 'Joensuu, Ruislahdenkatu 8',  cargo: 'Soraa',                 weight_kg: 22000 },
  { day: '2026-05-07', time: '10:00', driverIdx: 0, truckIdx: 2, status: 'purettu',          pickup: 'Iisalmi, Pohjolankatu 3',  dropoff: 'Kuopio, Tukikatu 15',        cargo: 'Lavakuorma · 18 lavaa', weight_kg: null  },
  { day: '2026-05-07', time: '12:30', driverIdx: 1, truckIdx: 3, status: 'kuski_maaritetty', pickup: 'Lapinlahti, Asema 2',      dropoff: 'Kuopio, Iloharju 11',        cargo: 'Maa-ainesta',           weight_kg: 26000 },

  // Fri May 8 — 2 trucks
  { day: '2026-05-08', time: '07:30', driverIdx: 0, truckIdx: 0, status: 'kuski_maaritetty', pickup: 'Kuopio, Sairaalankatu 6',  dropoff: 'Suonenjoki, Keskuskatu 1',   cargo: 'Pienpaketit · 6 lavaa', weight_kg: null  },
  { day: '2026-05-08', time: '09:00', driverIdx: 1,              status: 'tilattu',          pickup: 'Joroinen, Linjatie 4',     dropoff: 'Varkaus, Ahlströminkatu 9',  cargo: 'Sahatavaraa',           weight_kg: 12000 },

  // Sat May 9 — 1 truck
  { day: '2026-05-09', time: '08:00', driverIdx: 0,              status: 'tilattu',          pickup: 'Kuopio, Asemakatu 12',     dropoff: 'Mikkeli, Maaherrankatu 2',   cargo: 'Asfalttia',             weight_kg: 24000 },

  // Mon May 11 — 3 trucks
  { day: '2026-05-11', time: '07:00', driverIdx: 0,              status: 'tilattu',          pickup: 'Siilinjärvi, Toritie 5',   dropoff: 'Kuopio, Snellmanninkatu 8',  cargo: 'Betonielementit',       weight_kg: 16000 },
  { day: '2026-05-11', time: '09:30', driverIdx: 1,              status: 'tilattu',          pickup: 'Iisalmi, Pohjolankatu 3',  dropoff: 'Kajaani, Kauppakatu 14',     cargo: 'Soraa',                 weight_kg: 28000 },
  { day: '2026-05-11', time: '13:00', driverIdx: 0,              status: 'tilattu',          pickup: 'Kuopio, Petosenmutka 4',   dropoff: 'Pielavesi, Puistotie 3',     cargo: 'Lavoja · 22 lavaa',     weight_kg: null  },

  // Tue May 12 — 2 trucks
  { day: '2026-05-12', time: '07:00', driverIdx: 1,              status: 'tilattu',          pickup: 'Lapinlahti, Asema 2',      dropoff: 'Kuopio, Tukikatu 15',        cargo: 'Maa-ainesta',           weight_kg: 24000 },
  { day: '2026-05-12', time: '10:30', driverIdx: 0,              status: 'tilattu',          pickup: 'Suonenjoki, Keskuskatu 1', dropoff: 'Kuopio, Tahkovuori 12',      cargo: 'Soraa',                 weight_kg: 22000 },

  // Wed May 13 — 1 truck
  { day: '2026-05-13', time: '08:00', driverIdx: 1,              status: 'tilattu',          pickup: 'Joensuu, Ruislahdenkatu 8',dropoff: 'Kuopio, Asemakatu 12',       cargo: 'Konttikuljetus · 1 kontti', weight_kg: null },

  // Thu May 14 — 3 trucks
  { day: '2026-05-14', time: '07:30', driverIdx: 0,              status: 'tilattu',          pickup: 'Kuopio, Iloharju 11',      dropoff: 'Kiuruvesi, Asematie 7',      cargo: 'Betoni',                weight_kg: 18000 },
  { day: '2026-05-14', time: '09:00', driverIdx: 1,              status: 'tilattu',          pickup: 'Varkaus, Ahlströminkatu 9',dropoff: 'Kuopio, Petosenmutka 4',     cargo: 'Sahatavaraa',           weight_kg: 14000 },
  { day: '2026-05-14', time: '12:00', driverIdx: 0,              status: 'tilattu',          pickup: 'Mikkeli, Maaherrankatu 2', dropoff: 'Suonenjoki, Keskuskatu 1',   cargo: 'Lavoja · 16 lavaa',     weight_kg: null  },

  // Fri May 15 — 1 truck
  { day: '2026-05-15', time: '08:30', driverIdx: 1,              status: 'tilattu',          pickup: 'Pielavesi, Puistotie 3',   dropoff: 'Iisalmi, Pohjolankatu 3',    cargo: 'Soraa',                 weight_kg: 24000 },

  // (Sat-Sun May 16-17 — empty for visual contrast)

  // Mon May 18 — 2 trucks
  { day: '2026-05-18', time: '07:00', driverIdx: 0,              status: 'tilattu',          pickup: 'Kuopio, Asemakatu 12',     dropoff: 'Joroinen, Linjatie 4',       cargo: 'Maa-ainesta',           weight_kg: 26000 },
  { day: '2026-05-18', time: '10:00', driverIdx: 1,              status: 'tilattu',          pickup: 'Kajaani, Kauppakatu 14',   dropoff: 'Kuopio, Sairaalankatu 6',    cargo: 'Konteissa · 2 konttia', weight_kg: null  },

  // Tue May 19 — 1 truck
  { day: '2026-05-19', time: '07:30', driverIdx: 0,              status: 'tilattu',          pickup: 'Kuopio, Tukikatu 15',      dropoff: 'Lapinlahti, Asema 2',        cargo: 'Asfalttia',             weight_kg: 22000 },
]

// Cycle orders through the seeded routes — keeps the demo varied without
// requiring a one-to-one mapping from the legacy per-order addresses.
const rows = ORDERS.map((o, i) => ({
  customer_id: customer.id,
  driver_id: o.status === 'tilattu' ? null : drivers[o.driverIdx].id,
  truck_id: o.status === 'tilattu' ? null : (trucks[o.truckIdx]?.id ?? null),
  assigned_by: o.status === 'tilattu' ? null : admin.id,
  asiakkuus_id: asiakkuus.id,
  asiakkuus_route_id: routeIds[i % routeIds.length],
  cargo_description: o.cargo,
  weight_kg: o.weight_kg,
  requested_date: o.day,
  pickup_time: o.time,
  status: o.status,
  notes: null,
}))

const { error: insertErr } = await supabase.from('orders').insert(rows)
if (insertErr) {
  console.error('Insert failed:', insertErr.message)
  process.exit(1)
}

console.log(`✓ Inserted ${rows.length} demo orders (May 7 → May 19, 2026).`)
console.log('')
console.log('Open Kalenteri → navigate to viikko 19 (May 11–17, 2026).')
console.log('Hallintapaneeli näyttää aktiiviset tilaukset Kanban-näkymässä.')
