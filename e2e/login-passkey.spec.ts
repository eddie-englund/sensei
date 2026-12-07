import { test, expect } from '@playwright/test'
import {
  mockEmptyData,
  sessionResponse,
  stubPasskeyPrompt,
  stubTurnstile,
} from './support/mockLogin'

const CHALLENGE = {
  challenge_id: 'challenge-1',
  expires_at: Math.floor(Date.now() / 1000) + 300,
  options: { challenge: 'Y2hhbGxlbmdl', rpId: 'localhost', userVerification: 'preferred' },
}

test.beforeEach(async ({ page }) => {
  await stubTurnstile(page)
  await mockEmptyData(page)
})

test('signs in with a passkey and sends the Turnstile token', async ({ page }) => {
  await stubPasskeyPrompt(page, 'success')
  const optionBodies: Record<string, unknown>[] = []
  const verifyBodies: Record<string, unknown>[] = []
  await page.route('**/auth/v1/passkeys/authentication/options', (route) => {
    optionBodies.push(route.request().postDataJSON())
    route.fulfill({ json: CHALLENGE })
  })
  await page.route('**/auth/v1/passkeys/authentication/verify', (route) => {
    verifyBodies.push(route.request().postDataJSON())
    route.fulfill({ json: sessionResponse('lifter@example.com') })
  })

  await page.goto('/login')
  await page.getByRole('button', { name: 'Sign in with a passkey' }).click()

  await expect(page).not.toHaveURL(/\/login/)
  expect(optionBodies).toEqual([{ gotrue_meta_security: { captcha_token: 'stub-token-0' } }])
  expect(verifyBodies).toHaveLength(1)
  expect(verifyBodies[0]).toMatchObject({
    challenge_id: 'challenge-1',
    credential: { id: 'credential-1' },
  })
})

test('stays on the login page when the user closes the passkey prompt', async ({ page }) => {
  await stubPasskeyPrompt(page, 'cancel')
  await page.route('**/auth/v1/passkeys/authentication/options', (route) =>
    route.fulfill({ json: CHALLENGE }),
  )

  await page.goto('/login')
  await page.getByRole('button', { name: 'Sign in with a passkey' }).click()

  await expect(page.getByRole('alert')).toContainText('did not complete')
  await expect(page).toHaveURL(/\/login$/)
  // The email form stays usable, with a new Turnstile token.
  await expect(page.getByRole('button', { name: 'Email me a sign-in code' })).toBeEnabled()
  expect(await page.evaluate('window.__turnstile.resets')).toBe(1)
})
