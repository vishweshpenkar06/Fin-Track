import { test, expect } from '@playwright/test'

// Sprint 07 critical paths: server-side auth guard on every (app) route.
const BASE_URL = process.env.BASE_URL || `http://localhost:${process.env.E2E_PORT || '3100'}`

const PROTECTED = [
  '/dashboard',
  '/expenses',
  '/budgets',
  '/goals',
  '/reports',
  '/insights',
  '/import',
  '/recurring',
  '/household',
  '/billing',
  '/privacy',
  '/settings',
]

test.describe('Auth guard (Sprint 02)', () => {
  for (const route of PROTECTED) {
    test(`logged-out visit to ${route} redirects to /login @critical`, async ({ page }) => {
      await page.goto(`${BASE_URL}${route}`)
      await page.waitForURL('**/login', { timeout: 10000 })
    })
  }
})
