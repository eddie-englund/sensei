import { test, expect } from '@playwright/test'

test('the page has a description and link-preview tags', async ({ page }) => {
  await page.goto('/login')

  await expect(page).toHaveTitle('Sensei: mesocycle training log')
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    'content',
    /workout tracker/,
  )
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', /Sensei/)
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', /.+/)
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
    'content',
    'summary_large_image',
  )

  // The build replaces the placeholder with VITE_SITE_URL or with nothing.
  const image = await page.locator('meta[property="og:image"]').getAttribute('content')
  expect(image).toMatch(/\/og-image\.png$/)
  expect(image).not.toContain('%')
  await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute('content', image)
})

test('the link-preview image and the icons are served', async ({ request }) => {
  for (const [path, type] of [
    ['/og-image.png', 'image/png'],
    ['/apple-touch-icon.png', 'image/png'],
    ['/favicon.svg', 'image/svg+xml'],
  ]) {
    const response = await request.get(path!)
    expect(response.ok()).toBe(true)
    expect(response.headers()['content-type']).toContain(type)
  }
})
