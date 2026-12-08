import { test, expect } from '@playwright/test'
import {
  PUBLISH_MESOCYCLE_ID,
  deletedTemplateIds,
  mockAuthedSession,
  mockPublishTemplateApi,
  mockWorkoutsApi,
  publishRequests,
} from './support/mockSupabase'

test.beforeEach(async ({ page }) => {
  await mockAuthedSession(page)
  await mockWorkoutsApi(page)
})

test('a coach publishes a private mesocycle as a template and removes it again', async ({
  page,
}) => {
  await mockPublishTemplateApi(page)
  await page.goto('/mesocycles/plan')

  await page.getByRole('button', { name: 'Publish Spring block as a template' }).click()

  const name = page.getByLabel('Template name')
  await expect(name).toHaveValue('Spring block')
  await name.fill('Spring template')
  await page.getByLabel('Description').fill('Eight weeks of upper and lower.')
  await page.getByRole('button', { name: 'Publish for all users' }).click()

  // The sheet closes, the row shows that the mesocycle is live, and the new
  // template is in the list of templates.
  await expect(name).toBeHidden()
  const live = page.getByRole('button', { name: /Spring block is published as a template/ })
  await expect(live).toBeVisible()
  await expect(page.getByRole('button', { name: /^Spring template/ })).toBeVisible()
  expect(publishRequests).toEqual([
    {
      p_mesocycle_id: PUBLISH_MESOCYCLE_ID,
      p_name: 'Spring template',
      p_description: 'Eight weeks of upper and lower.',
    },
  ])

  await live.click()
  await expect(page.getByText('Published template')).toBeVisible()
  await page.getByRole('button', { name: 'Remove template' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click()

  await expect(
    page.getByRole('button', { name: 'Publish Spring block as a template' }),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: /^Spring template/ })).toHaveCount(0)
  expect(deletedTemplateIds).toEqual(['template-2'])
})

test('the publish sheet shows the reason when the database refuses', async ({ page }) => {
  const reason =
    'A template can use only app-wide exercises. Replace these custom exercises first: My Curl.'
  await mockPublishTemplateApi(page, { publishError: reason })
  await page.goto('/mesocycles/plan')

  await page.getByRole('button', { name: 'Publish Spring block as a template' }).click()
  await page.getByRole('button', { name: 'Publish for all users' }).click()

  await expect(page.getByRole('alert')).toHaveText(reason)
  await expect(page.getByLabel('Template name')).toBeVisible()
})

test('a user who is not a coach cannot publish a mesocycle', async ({ page }) => {
  await mockPublishTemplateApi(page, { isAdmin: false })
  await page.goto('/mesocycles/plan')

  await expect(page.getByRole('button', { name: /^Spring block/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /as a template/ })).toHaveCount(0)
})
