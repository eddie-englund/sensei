import { test, expect } from '@playwright/test'
import { mockEmptyData, sessionResponse, stubTurnstile } from './support/mockLogin'

const EMAIL = 'lifter@example.com'

test.beforeEach(async ({ page }) => {
  await stubTurnstile(page)
  await mockEmptyData(page)
  await page.route('**/auth/v1/otp*', (route) => route.fulfill({ json: {} }))

  await page.goto('/login')
  await page.getByLabel('Email').fill(EMAIL)
  await page.getByRole('button', { name: 'Email me a sign-in code' }).click()
})

test('signs in with the code from the email', async ({ page }) => {
  const verifyBodies: Record<string, unknown>[] = []
  await page.route('**/auth/v1/verify*', (route) => {
    verifyBodies.push(route.request().postDataJSON())
    route.fulfill({ json: sessionResponse(EMAIL) })
  })

  const code = page.getByLabel('Sign-in code')
  await expect(code).toBeFocused()
  await expect(code).toHaveAttribute('autocomplete', 'one-time-code')

  const signIn = page.getByRole('button', { name: 'Sign in', exact: true })
  await code.fill('12345')
  await expect(signIn).toBeDisabled()

  await code.fill('123456')
  await signIn.click()

  await expect(page).not.toHaveURL(/\/login/)
  expect(verifyBodies).toHaveLength(1)
  expect(verifyBodies[0]).toMatchObject({ email: EMAIL, token: '123456', type: 'email' })
})

test('shows an error for a wrong code and lets the user try again', async ({ page }) => {
  let attempts = 0
  await page.route('**/auth/v1/verify*', (route) => {
    attempts += 1
    if (attempts === 1) {
      route.fulfill({
        status: 403,
        json: { code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' },
      })
      return
    }
    route.fulfill({ json: sessionResponse(EMAIL) })
  })

  await page.getByLabel('Sign-in code').fill('000000')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('incorrect or too old')
  await expect(page).toHaveURL(/\/login$/)

  await page.getByLabel('Sign-in code').fill('123456')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page).not.toHaveURL(/\/login/)
})

test('goes back to the email step for a new code', async ({ page }) => {
  await page.getByLabel('Sign-in code').fill('123')
  await page.getByRole('button', { name: 'Use a different email or get a new code' }).click()

  await expect(page.getByLabel('Email')).toHaveValue(EMAIL)
  await page.getByRole('button', { name: 'Email me a sign-in code' }).click()
  await expect(page.getByLabel('Sign-in code')).toHaveValue('')
})
