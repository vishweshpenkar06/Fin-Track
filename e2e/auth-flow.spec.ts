import { test, expect } from '@playwright/test'

// Core journey against the REAL UI (Sprint 07 rewrite — selectors match
// app/signup, app/onboarding, app/(app)/expenses, app/(app)/settings).
// Requires DATABASE_URL + BETTER_AUTH_SECRET in env (see playwright.config).

const BASE_URL = process.env.BASE_URL || `http://localhost:${process.env.E2E_PORT || '3100'}`

test.describe('FinTrack Authentication & Core Flow', () => {
  test('sign up → onboarding → dashboard (INR) → add expense → logout @critical', async ({ page }) => {
    const testEmail = `test-${Date.now()}@example.com`
    const testPassword = 'TestPassword123!'

    // STEP 1: sign up
    await page.goto(`${BASE_URL}/signup`)
    await expect(page.locator('h1')).toHaveText('Create Account')
    await page.fill('input[placeholder="John Doe"]', 'Test User')
    await page.fill('input[placeholder="you@example.com"]', testEmail)
    await page.fill('input[type="password"]', testPassword)
    await page.click('button:has-text("Create Account")')

    // Fresh accounts land on onboarding (Sprint 06 dashboard redirect)
    await page.waitForURL('**/onboarding', { timeout: 15000 })
    await expect(page.locator('text=Set Your Currency')).toBeVisible()

    // STEP 2: onboarding — INR default, create a Dining budget
    await page.getByRole('button', { name: 'INR' }).click()
    await page.click('button:has-text("Next")')
    await expect(page.locator('text=Create Your First Budget')).toBeVisible()
    await page.getByLabel('Category').selectOption('Dining')
    await page.fill('input[placeholder="500.00"]', '300')
    await page.click('button:has-text("Get Started")')
    await page.waitForURL('**/dashboard', { timeout: 15000 })

    // Dashboard renders money in ₹ (user currency)
    await expect(page.locator('text=₹').first()).toBeVisible()

    // STEP 3: add an expense
    await page.goto(`${BASE_URL}/expenses`)
    await page.click('button:has-text("Add Expense")')
    await expect(page.locator('h2:has-text("Add Expense")')).toBeVisible()
    await page.fill('input[placeholder="e.g., Coffee at Starbucks"]', 'Critical path coffee')
    await page.fill('input[placeholder="0.00"]', '25.50')
    await page.locator('[role="dialog"] button:has-text("Add Expense")').click()

    await expect(page.locator('text=Critical path coffee')).toBeVisible({ timeout: 10000 })

    // STEP 4: logout via settings
    await page.goto(`${BASE_URL}/settings`)
    await page.click('button:has-text("Log Out")')
    await page.waitForURL('**/login', { timeout: 10000 })

    // STEP 5: protected route bounces to login
    await page.goto(`${BASE_URL}/dashboard`)
    await page.waitForURL('**/login', { timeout: 10000 })
  })

  test('wrong password stays on login with an error @critical', async ({ page }) => {
    await page.goto(`${BASE_URL}/login`)
    await page.fill('input[placeholder="you@example.com"]', 'nonexistent@example.com')
    await page.fill('input[type="password"]', 'WrongPassword123!')
    await page.click('button:has-text("Sign In")')
    await expect(page.locator('text=Welcome Back')).toBeVisible()
    await expect(page.locator('.text-destructive').first()).toBeVisible({ timeout: 10000 })
  })
})
