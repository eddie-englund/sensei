import { test, expect } from '@playwright/test'
import { stubTurnstile } from './support/mockLogin'

test.beforeEach(async ({ page }) => {
  await stubTurnstile(page)
})

test('sends the Turnstile token with the sign-in request', async ({ page }) => {
  const otpBodies: Record<string, unknown>[] = []
  await page.route('**/auth/v1/otp*', (route) => {
    otpBodies.push(route.request().postDataJSON())
    route.fulfill({ json: {} })
  })

  await page.goto('/login')
  await expect(page.locator('[data-test="turnstile-widget"]')).toBeVisible()
  expect(await page.evaluate('window.__turnstile.renders')).toEqual([
    { sitekey: expect.any(String), action: 'login' },
  ])

  await page.getByLabel('Email').fill('lifter@example.com')
  await page.getByRole('button', { name: 'Email me a sign-in code' }).click()

  await expect(page.getByText('Code sent')).toBeVisible()
  expect(otpBodies).toHaveLength(1)
  expect(otpBodies[0]).toMatchObject({
    email: 'lifter@example.com',
    gotrue_meta_security: { captcha_token: 'stub-token-0' },
  })
})

test('uses a new token for a retry after a rejected request', async ({ page }) => {
  const tokens: unknown[] = []
  await page.route('**/auth/v1/otp*', (route) => {
    const body = route.request().postDataJSON()
    tokens.push(body.gotrue_meta_security?.captcha_token)
    if (tokens.length === 1) {
      route.fulfill({
        status: 400,
        json: { code: 'captcha_failed', message: 'captcha verification process failed' },
      })
      return
    }
    route.fulfill({ json: {} })
  })

  await page.goto('/login')
  await page.getByLabel('Email').fill('lifter@example.com')
  await page.getByRole('button', { name: 'Email me a sign-in code' }).click()
  await expect(page.getByRole('alert')).toBeVisible()

  await page.getByRole('button', { name: 'Email me a sign-in code' }).click()
  await expect(page.getByText('Code sent')).toBeVisible()
  expect(tokens).toEqual(['stub-token-0', 'stub-token-1'])
})
