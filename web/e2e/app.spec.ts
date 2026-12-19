import { expect, test } from '@playwright/test'

test('the browser build starts and says where it stands', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('banner')).toContainText('tetera2')
  await expect(page.getByTestId('host-status')).toHaveText('Browser')
  // Vite's preview server isn't a core: the app says so, rather than waiting.
  await expect(page.getByTestId('core-status')).toHaveText('Not reachable')
  // Whether this Edge has WebGPU depends on the machine; either way the app finds out.
  await expect(page.getByTestId('gpu-status')).not.toHaveText('Checking…')
})
