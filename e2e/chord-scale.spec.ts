import { expect, test } from '@playwright/test'

test('Chord Scale Drill is visible, keyboard-only, and starts on C major', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/?lang=en')

  await page.locator('#home-learn').click()
  const card = page.locator('.ex-card[data-category="technique"]').filter({
    hasText: 'Chord Scale',
  })
  await expect(card).toBeVisible()
  await card.click()

  const drill = page.locator('.cs-card')
  await expect(drill).toBeVisible()
  await expect(drill.locator('.cs-target__name')).toHaveText('C Major')
  await expect(drill.locator('.cs-target__tones')).toContainText('C')
  await expect(drill.locator('.cs-target__tones')).toContainText('E')
  await expect(drill.locator('.cs-target__tones')).toContainText('G')
  await expect(drill.locator('.cs-scale__notes')).toContainText('C')
  await expect(drill).toContainText('No falling notes')
  await expect(drill.locator('button[aria-pressed="true"]')).toHaveText('Show tones')

  await drill.getByRole('button', { name: 'Root only' }).click()
  await expect(drill.locator('.cs-target__name')).toHaveText('C')
  await expect(drill.locator('.cs-target__tones')).toHaveCount(0)

  await drill.getByRole('button', { name: 'Hide chord' }).click()
  await expect(drill.locator('.cs-target__name')).toHaveText('Chord recall')
  await expect(drill.locator('.cs-target__hidden')).toHaveText('?')

  await page.getByRole('button', { name: 'Back to learn hub' }).click()
  await expect(page.locator('.learn-host--hub')).toBeVisible()

  await page.locator('.ex-card[data-category="technique"]').filter({ hasText: 'Chord Scale' }).click()
  await expect(page.locator('.cs-card').locator('.cs-target__name')).toHaveText('Chord recall')
  await expect(page.locator('.cs-card').locator('.cs-target__hidden')).toHaveText('?')
  await expect(page.locator('.cs-card').locator('button[aria-pressed="true"]')).toHaveText('Hide chord')
})

test('computer keyboard can play the first C-major scale up and back down', async ({ page }) => {
  await page.goto('/?lang=en')
  await page.locator('#home-learn').click()
  await page.locator('.ex-card[data-category="technique"]').filter({ hasText: 'Chord Scale' }).click()

  const drill = page.locator('.cs-card')
  const keys = ['z', 'x', 'c', 'v', 'b', 'n', 'm', 'q', 'm', 'n', 'b', 'v', 'c', 'x', 'z']

  for (const key of keys.slice(0, -1)) {
    await page.keyboard.press(key)
  }
  await expect(drill.locator('.cs-feedback__meter')).toContainText('14/15')

  await page.keyboard.press(keys.at(-1)!)
  await expect(drill.locator('.cs-target__name')).toHaveText('F Major')
  await expect(drill.locator('.cs-card__progress-meta')).toContainText('Key 2 of 12')
  await expect(drill.locator('.cs-feedback__meter')).toContainText('0/15')
})


test('Chord Drill falls three notes together and Wait advances chord by chord', async ({ page }) => {
  await page.goto('/?lang=en')
  await page.locator('#home-learn').click()

  const card = page.locator('.ex-card[data-category="technique"]').filter({
    hasText: 'Chord Drill',
  })
  await expect(card).toBeVisible()
  await card.click()

  const drill = page.locator('.cd-card')
  await expect(drill).toBeVisible()
  await expect(drill.locator('.cd-target__name')).toHaveText('C Major')
  await expect(drill).toContainText('Falling chords')
  await expect(drill).toContainText('Wait · ON')
  await expect(drill.locator('.cd-target__instruction')).toHaveText('Get ready for the chord.')

  await expect
    .poll(async () => drill.locator('.cd-target').getAttribute('data-waiting'))
    .toBe('true')
  await expect(drill.locator('.cd-target__instruction')).toHaveText('Play all three notes together.')

  await page.keyboard.press('z')
  await page.keyboard.press('c')
  await page.keyboard.press('b')

  await expect(drill.locator('.cd-target__name')).toHaveText('F Major')
  await expect(drill.locator('.cd-card__progress-meta')).toContainText('Key 2 of 12')
})
