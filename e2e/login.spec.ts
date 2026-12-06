import { test, expect } from '@playwright/test'

// Smoke test: verifies the unauthenticated login page renders with the
// expected fields, the tietosuoja route is reachable without auth, and the
// "forgot password" affordance is present. Role-specific happy-path flows
// (admin/dispatcher/customer/driver) need seeded Supabase test accounts — add
// per-role specs below once the staging project has those.

test.describe('Login page (unauthenticated)', () => {
  test('renders email + password inputs and the login button', async ({ page }) => {
    await page.goto('/')

    await expect(page.getByLabel(/sähköposti/i)).toBeVisible()
    await expect(page.getByLabel(/salasana/i).first()).toBeVisible()
    await expect(
      page.getByRole('button', { name: /kirjaudu sisään/i }),
    ).toBeVisible()
  })

  test('exposes a forgotten-password affordance', async ({ page }) => {
    await page.goto('/')
    await expect(
      page.getByRole('button', { name: /unohditko salasanasi/i }),
    ).toBeVisible()
  })

  test('serves the tietosuojaseloste without authentication', async ({ page }) => {
    await page.goto('/tietosuoja')
    await expect(page.getByRole('heading', { name: /tietosuojaseloste/i })).toBeVisible()
  })
})

// TODO: Role-specific happy paths (admin, dispatcher, customer, driver,
// subcontractor) require Supabase test accounts. Seed them via
// supabase/seed.sql in the test project and parametrise fixtures here.
