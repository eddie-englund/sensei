import { test, expect } from '@playwright/test'

// Replaces the Cloudflare script with a stub. The stub records how the app uses the API and
// gives a new token after each reset, like the real widget.
const TURNSTILE_STUB = `
  window.__turnstile = { renders: [], resets: 0 };
  window.turnstile = {
    render(container, options) {
      window.__turnstile.renders.push({ sitekey: options.sitekey, action: options.action });
      container.setAttribute('data-test', 'turnstile-widget');
      window.__turnstile.callback = options.callback;
      options.callback('stub-token-0');
      return 'widget-1';
    },
    reset() {
      window.__turnstile.resets += 1;
      window.__turnstile.callback('stub-token-' + window.__turnstile.resets);
    },
    remove() {},
  };
`

test.beforeEach(async ({ page }) => {
  await page.route('https://challenges.cloudflare.com/**', (route) =>
    route.fulfill({ contentType: 'application/javascript', body: TURNSTILE_STUB }),
  )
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
  await page.getByRole('button', { name: 'Email me a sign-in link' }).click()

  await expect(page.getByText('Link sent')).toBeVisible()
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
  await page.getByRole('button', { name: 'Email me a sign-in link' }).click()
  await expect(page.getByRole('alert')).toBeVisible()

  await page.getByRole('button', { name: 'Email me a sign-in link' }).click()
  await expect(page.getByText('Link sent')).toBeVisible()
  expect(tokens).toEqual(['stub-token-0', 'stub-token-1'])
})
