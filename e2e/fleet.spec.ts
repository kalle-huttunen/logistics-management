import { test, expect } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Fleet (Kalusto) e2e — Task 17 of the fleet-tracking plan.
//
// Scope realised: admin logs in and creates a truck via the Kalusto UI, then
// verifies it appears in the list. Cleanup deletes the truck via service-role
// so re-runs do not collide on the UNIQUE rekisterinumero.
//
// Why not the full dispatcher/driver chain? The existing e2e suite (see
// `e2e/login.spec.ts`) does not have a multi-role login fixture — Supabase
// passwords are not stored anywhere repeatable (the seed script prints one
// random password per fresh user and forgets it). Building per-role
// storageState across admin/dispatcher/driver, plus seeding an order in a
// driveable state and an admin-visible truck Historia, is a separate
// infrastructure task. Those flows are kept here as `test.fixme()` so the
// gap is loud rather than silent — see the bottom of this file.

// ---------- env + service-role bootstrap ----------

function loadDotEnvSeed(): { url?: string; serviceKey?: string } {
  // Mirrors `scripts/seed-test-users.mjs` — read .env.seed at the repo root so
  // we can mint a known password for a seeded admin without persisting one in
  // .env.local (which is shipped to the Vite client bundle as VITE_*).
  const here = dirname(fileURLToPath(import.meta.url))
  const envPath = join(here, '..', '.env.seed')
  const out: { url?: string; serviceKey?: string } = {
    url: process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL,
    serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  }
  if (!existsSync(envPath)) return out
  for (const rawLine of readFileSync(envPath, 'utf8').split('\n')) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const m = line.match(/^([A-Z_][A-Z0-9_]*)\s*=\s*(.*)$/)
    if (!m) continue
    const [, key, rawVal] = m
    const val = rawVal.replace(/^["']|["']$/g, '')
    if (key === 'SUPABASE_URL' && !out.url) out.url = val
    if (key === 'SUPABASE_SERVICE_ROLE_KEY' && !out.serviceKey) out.serviceKey = val
  }
  return out
}

const ADMIN_EMAIL = 'admin@example.test'
// 12-char floor matches the LoginPage / ChangePasswordPage validators.
const ADMIN_PASSWORD = 'Example-E2E-Admin!'
const TEST_REK = 'TEST-E2E'
const TEST_MERKKI = 'Volvo'
const TEST_MALLI = 'FH16'

const { url: SUPABASE_URL, serviceKey: SERVICE_KEY } = loadDotEnvSeed()
const haveServiceCreds = Boolean(SUPABASE_URL && SERVICE_KEY)

test.describe('Fleet (Kalusto) — admin truck-creation flow', () => {
  test.skip(
    !haveServiceCreds,
    'Skipping: SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY missing. ' +
      'Populate .env.seed (see .env.seed.example) and run `npm run seed:users` once.',
  )

  // Run sequentially within this describe so password reset + login + cleanup
  // race-conditions are easy to reason about.
  test.describe.configure({ mode: 'serial' })

  // Set in beforeAll when the remote DB is missing the trucks table (i.e. the
  // fleet migrations are local-only). Used to skip the test rather than fail
  // with a confusing 404 from PostgREST — see beforeAll for the detection.
  let trucksMigrationMissing = false

  // Cross-project (Chromium + tablet) safe: each project has its own service
  // client instance because beforeAll runs per worker.
  test.beforeAll(async () => {
    const admin = createClient(SUPABASE_URL!, SERVICE_KEY!, {
      auth: { autoRefreshToken: false, persistSession: false },
    })

    // 0) Detect whether `trucks` exists on the remote project. The fleet
    //    migrations (005, 006) are local-only until `supabase db push` is
    //    run; without them, the UI calls return PGRST205 and the test would
    //    fail with a misleading "row not visible" symptom. Skip loud instead.
    const probe = await admin.from('trucks').select('id').limit(1)
    if (probe.error?.code === 'PGRST205') {
      trucksMigrationMissing = true
      return
    }
    if (probe.error) throw probe.error

    // 1) Ensure the seed admin exists with a known password. seed-test-users
    //    creates `admin@example.test` but with a one-shot random password.
    //    Re-setting via the admin API gives the e2e a stable login.
    const { data: list, error: listErr } = await admin.auth.admin.listUsers()
    if (listErr) throw listErr
    const found = list.users.find((u) => u.email === ADMIN_EMAIL)
    if (!found) {
      throw new Error(
        `Test admin ${ADMIN_EMAIL} not found. Run \`npm run seed:users\` first.`,
      )
    }
    const { error: updateErr } = await admin.auth.admin.updateUserById(found.id, {
      password: ADMIN_PASSWORD,
      user_metadata: {
        ...(found.user_metadata ?? {}),
        // The auth gate (src/lib/auth-context.tsx) blocks app access if either
        // is true — make sure the e2e session is not gated by MFA/password-change.
        mfa_required: false,
        must_change_password: false,
      },
    })
    if (updateErr) throw updateErr

    // 2) Pre-clean any leftover TEST-E2E truck from a previous failed run so
    //    the UNIQUE constraint on rekisterinumero does not block creation.
    await admin.from('trucks').delete().eq('rekisterinumero', TEST_REK)
  })

  test.beforeEach(() => {
    test.skip(
      trucksMigrationMissing,
      'Skipping: fleet migrations (005_trucks, 006_orders_kirjaukset_truck) ' +
        'are not applied to the remote Supabase project. Run `supabase db push` ' +
        'before re-running.',
    )
  })

  test.afterAll(async () => {
    // Service-role cleanup. The UI does not expose a delete action (status is
    // soft-changed to 'poistettu'), so we drop the row directly to keep the
    // suite re-runnable on the same Supabase project.
    if (!haveServiceCreds || trucksMigrationMissing) return
    const admin = createClient(SUPABASE_URL!, SERVICE_KEY!, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
    await admin.from('trucks').delete().eq('rekisterinumero', TEST_REK)
  })

  test('admin logs in, creates a truck, and sees it in the list', async ({ page }) => {
    // ---- log in as admin via the real login form (matches LoginPage UX) ----
    await page.goto('/')

    await page.getByLabel(/sähköposti/i).fill(ADMIN_EMAIL)
    await page.getByLabel(/salasana/i).first().fill(ADMIN_PASSWORD)
    await page.getByRole('button', { name: /kirjaudu sisään/i }).click()

    // The admin default route is /hallintapaneeli (see src/App.tsx
    // `defaultRoutes`). Waiting for that URL is the cleanest "auth fully
    // resolved" signal — otherwise a too-early goto('/kalusto') can race the
    // loading state and bounce through the ProtectedRoute redirect.
    await page.waitForURL(/\/hallintapaneeli/)

    // ---- open Kalusto and create the truck via the Uusi auto modal ----
    await page.goto('/kalusto')

    // The PageHeader subtitle ("N autoa") confirms the list mounted before we
    // click. Avoids racing the modal open against the initial fetch.
    await expect(page.getByRole('heading', { name: 'Kalusto' })).toBeVisible()

    await page.getByRole('button', { name: /uusi auto/i }).click()

    // The form labels (TruckForm.tsx) are "Rekisterinumero *", "Merkki *",
    // "Malli". The asterisk is part of the visible label string, so anchoring
    // on the leading word + case-insensitive regex is robust.
    await page.getByLabel(/rekisterinumero/i).fill(TEST_REK)
    await page.getByLabel(/^merkki/i).fill(TEST_MERKKI)
    await page.getByLabel(/^malli$/i).fill(TEST_MALLI)

    // Submit button label is "Luo auto" when creating (existing == null in
    // TruckForm), not "Tallenna". The plan's snippet was illustrative.
    await page.getByRole('button', { name: /luo auto/i }).click()

    // ---- verify the row landed in the Käytössä list ----
    // Default status filter is 'kaytossa' and a fresh truck defaults to
    // 'kaytossa', so it appears without changing the tab. The rekisterinumero
    // is rendered inside a <Link> so we match the link's accessible name.
    const truckLink = page.getByRole('link', { name: TEST_REK })
    await expect(truckLink).toBeVisible({ timeout: 5_000 })

    // The merkki + malli columns sit in the same <tr> as the link. Asserting
    // both lets a partial-write bug (e.g. malli dropped) fail loud per Rule 12.
    const row = page.locator('tr', { has: truckLink })
    await expect(row.getByText(TEST_MERKKI)).toBeVisible()
    await expect(row.getByText(TEST_MALLI)).toBeVisible()
  })
})

// ---------- deferred multi-role flows ----------
//
// These flows were part of the original Task 17 wishlist but cannot run
// without per-role auth state. Marking as fixme (rather than skip) keeps them
// visibly failing in any "ignore-skipped" report, so the gap stays on the
// radar instead of fading into the background.
//
// To un-fixme these, we need:
//   1) A globalSetup that mints known passwords for `ajo@example.test` and
//      `kuski@example.test` (same pattern as the admin beforeAll above) and
//      writes per-role `storageState` JSON files.
//   2) `playwright.config.ts` projects parameterised by storageState, or a
//      worker fixture that hands out a logged-in page per role.
//   3) A seeded order in `kuski_maaritetty` status (or higher) with a known
//      driver, so the dispatcher can attach a truck and the driver can file
//      kirjaus without first walking the full lifecycle through the UI.
//
// None of that infrastructure exists yet (see the TODO at the bottom of
// `e2e/login.spec.ts`). Filing the work as a follow-up is preferable to
// fabricating a green-but-shallow test here.

test.describe('Fleet (Kalusto) — multi-role flows (deferred)', () => {
  test.fixme(
    'dispatcher: assigning same truck to two same-date orders triggers conflict warning',
    async () => {
      // Expected steps once auth fixtures exist:
      //   - log in as dispatcher (ajo@example.test)
      //   - go to /hallintapaneeli, open an order card with requested_date X
      //   - choose TEST-E2E in the Auto select → no warning
      //   - open a second card with the same requested_date X
      //   - choose TEST-E2E → window.confirm fires with copy
      //     "Tämä auto on jo merkitty toiseen tilaukseen samana päivänä: …"
      //   - dismiss the dialog → truck_id stays null on the second order
      //   - re-pick + accept → truck_id sets + audit log "change_truck" with
      //     warned_conflict_with populated
      // See HallintapaneeliPage.tsx:assignTruck for the exact copy.
    },
  )

  test.fixme(
    'driver: kirjaus prefills the planned truck and accepts odometer pair',
    async () => {
      // Expected steps once auth fixtures exist:
      //   - log in as driver (kuski@example.test)
      //   - open the assigned order, advance to "purettu"
      //   - tap "Kirjaa keikka"
      //   - Auto field is prefilled with the order's truck_id (TruckPicker)
      //   - fill Mittarilukema alussa 100000, Mittarilukema lopussa 100500
      //   - submit → kirjaus row gets odometer_start/end + truck_id
      //   - trucks.last_known_odometer rolls forward to 100500 (trigger)
      // See DriverKirjausView.tsx ~line 226 onward.
    },
  )

  test.fixme(
    'admin: kirjaus appears in the truck Historia tab with km_driven',
    async () => {
      // Expected steps once auth fixtures exist:
      //   - log in as admin
      //   - go to /kalusto, click TEST-E2E → KalustoDetailPage
      //   - switch to the Historia tab
      //   - the kirjaus from the driver step renders with its koodi and
      //     km_driven=500 (computed end - start)
      // See TruckHistoria.tsx.
    },
  )
})
