import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'

const FIXTURE_MID = fileURLToPath(new URL('../fixtures/multi-track.mid', import.meta.url))

test('Learn audio controls and score share the existing HUD and header', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await page.setInputFiles('#midi-input', FIXTURE_MID)
  // The top strip lives inside #ui-overlay, whose pointer-events:none shell is intentionally
  // overridden by interactive descendants. Playwright's hit-test sees the shell and
  // refuses a normal click even though the browser's DOM click path is valid.
  await page.locator('#ts-learn-this').click({ force: true })
  await expect(page.locator('.pa-hud')).toBeVisible({ timeout: 15_000 })

  // No second floating mixer: the two independent buses live in the existing
  // play-along options row.
  await expect(page.locator('#hud.hud--active')).toHaveCount(0)
  const falling = page.locator('#pa-volume')
  const keyboard = page.locator('#pa-live-volume')
  await expect(falling).toBeVisible()
  await expect(keyboard).toBeVisible()
  await expect(falling).toHaveAttribute('aria-label', 'Falling notes audio volume')
  await expect(keyboard).toHaveAttribute('aria-label', 'Keyboard audio volume')
  await expect(falling.locator('xpath=ancestor::*[contains(@class,"pa-hud__options")]')).toHaveCount(1)
  await expect(keyboard.locator('xpath=ancestor::*[contains(@class,"pa-hud__options")]')).toHaveCount(1)

  // The mixer must never occupy the same vertical band as the song-position
  // scrubber. This catches the desktop regression where the two control rows
  // were collapsed side-by-side and became hard to operate.
  const scrub = page.locator('#pa-scrubber')
  const scrubBox = await scrub.boundingBox()
  const fallingBox = await falling.boundingBox()
  const keyboardBox = await keyboard.boundingBox()
  expect(scrubBox).not.toBeNull()
  expect(fallingBox).not.toBeNull()
  expect(keyboardBox).not.toBeNull()
  expect(fallingBox!.y).toBeGreaterThanOrEqual(scrubBox!.y + scrubBox!.height)
  expect(keyboardBox!.y).toBeGreaterThanOrEqual(scrubBox!.y + scrubBox!.height)

  // The two mixer controls themselves must have distinct hit areas.
  expect(Math.abs(fallingBox!.x - keyboardBox!.x)).toBeGreaterThanOrEqual(1)

  // The score belongs to the top strip, not another box over the notes.
  await expect(page.locator('#ts-learn-stats-slot #pa-stats')).toBeVisible()
  await expect(page.locator('.pa-hud #pa-stats')).toHaveCount(0)

  // Wait and Elastic are distinct controls. Elastic can be disabled without
  // disabling Wait, and it remains independently switchable when Wait is off.
  const wait = page.getByRole('button', { name: 'Toggle wait mode' })
  const elastic = page.getByRole('button', { name: 'Toggle Elastic Wait' })
  await expect(wait).toHaveAttribute('aria-pressed', 'true')
  await expect(elastic).toHaveAttribute('aria-pressed', 'true')
  await elastic.click()
  await expect(elastic).toHaveAttribute('aria-pressed', 'false')
  await expect(wait).toHaveAttribute('aria-pressed', 'true')
  await wait.click()
  await expect(wait).toHaveAttribute('aria-pressed', 'false')
  await elastic.click()
  await expect(elastic).toHaveAttribute('aria-pressed', 'true')

  // The piece remains available as context, but is deliberately secondary.
  const title = page.locator('#ts-context-title')
  const titleStyle = await title.evaluate((el) => getComputedStyle(el))
  expect(parseFloat(titleStyle.fontSize)).toBeLessThanOrEqual(12)
  expect(titleStyle.fontWeight).toMatch(/400|500/)

  // Moving one bus must not move the other.
  const keyboardBefore = await keyboard.inputValue()
  await falling.evaluate((el: HTMLInputElement) => {
    el.value = '0.34'
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await expect(falling).toHaveValue('0.34')
  await expect(page.locator('#hud-volume')).toHaveValue('0.34')
  await expect(keyboard).toHaveValue(keyboardBefore)

  const fallingBefore = await falling.inputValue()
  await keyboard.evaluate((el: HTMLInputElement) => {
    el.value = '0.56'
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await expect(keyboard).toHaveValue('0.56')
  await expect(page.locator('#hud-live-volume')).toHaveValue('0.56')
  await expect(falling).toHaveValue(fallingBefore)
})
