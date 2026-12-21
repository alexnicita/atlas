import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const csv = (count: number) => ({
  name: 'Connections.csv',
  mimeType: 'text/csv',
  buffer: Buffer.from(
    [
      'First Name,Last Name,Company,Position,Connected On',
      ...Array.from({ length: count }, (_, i) =>
        ['Example', 'Person' + i, 'Lab ' + (i % 57), 'Analyst ' + (i % 41), '05 Feb 2024'].join(
          ',',
        ),
      ),
    ].join('\n'),
  ),
})
for (const target of ['site', 'offline']) {
  test(
    target + ' renders the demo, verifies the backend and imports without requests',
    async ({ page }) => {
      const faults: string[] = []
      page.on('pageerror', (e) => faults.push(e.message))
      await page.goto(target === 'site' ? '/' : pathToFileURL(resolve('dist/Atlas.html')).href)
      await expect(page.locator('.count')).toContainText('475')
      await expect(page.locator('.atlas-map canvas').first()).toBeVisible()
      await button(page, 'About & keyboard shortcuts').click()
      await expect(page.getByRole('dialog')).toContainText('Rust · WebAssembly')
      await page.keyboard.press('Escape')
      const requests: string[] = []
      page.on('request', (r) => {
        if (/^https?:/.test(r.url())) requests.push(r.url())
      })
      await page.locator('input[type=file]').setInputFiles(csv(12))
      await expect(page.locator('.count')).toContainText('12 people')
      await expect(page.getByText('Local import', { exact: true })).toBeVisible()
      await button(page, 'People in view').click()
      await expect(page.getByRole('table')).toContainText('Example Person0')
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: /Clear data & return/ }).click()
      await expect(page.locator('.count')).toContainText('475')
      expect(requests).toEqual([])
      expect(faults).toEqual([])
    },
  )
}
test('demo links open the right analysis and work at phone width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#matrix')
  await expect(page.getByRole('tab', { name: 'Group matrix' })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  for (const name of ['Profile roles', 'Cohorts', 'Overview']) {
    const tab = page.getByRole('tab', { name })
    await tab.click()
    await expect(tab).toHaveAttribute('aria-selected', 'true')
  }
  await page.keyboard.press('Escape')
  await button(page, 'Messages').click()
  await expect(button(page, 'Messages')).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Map appearance').click()
  await expect(page.getByRole('region', { name: 'Map appearance' })).toBeVisible()
})
test('large imports retain the full index while opening a smaller map', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.count')).toContainText('475')
  await page.locator('input[type=file]').setInputFiles(csv(15003))
  await expect(page.getByRole('heading', { name: 'Full network' })).toBeVisible({ timeout: 15000 })
  await page.getByLabel('Map range').selectOption('1')
  await button(page, 'Map 3 people').click()
  await expect(page.locator('.count')).toContainText('3 people')
  await button(page, 'Back to full network').click()
  await expect(page.getByRole('heading', { name: 'Full network' })).toBeVisible()
})
