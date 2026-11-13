import { fileURLToPath } from 'node:url'
import { expect, type Page, test } from '@playwright/test'

// Play-along HUD e2e (Tier 3 of docs/TESTING_STRATEGY_2026-06-21.md).
//
// WHY THESE LIVE HERE AND NOT IN VITEST: every assertion below is about
// LAYOUT — rendered widths, stacking, overlap. jsdom implements no layout
// engine, so getBoundingClientRect() returns zeros there and the same
// assertions would pass without measuring anything. Each case corresponds to a
// bug that shipped and was caught only by looking at a screenshot:
//   - the HUD stretching full-height when top-anchored (CSS rule ordering)
//   - the scrubber shrinking whenever the score grew (grid track sizing)
//   - the loop pill's live duration shoving the row on every pointermove
//
// FLOW: `#ts-learn-this` in the top strip launches play-along directly with the
// loaded file — there is no hub card to click.

const FIXTURE_MID = fileURLToPath(new URL('../fixtures/multi-track.mid', import.meta.url))

async function enterPlayAlong(page: Page): Promise<void> {
  await page.goto('/')
  await page.setInputFiles('#midi-input', FIXTURE_MID)
  const learn = page.locator('#ts-learn-this')
  await expect(learn).toBeVisible({ timeout: 15_000 })
  await learn.click()
  await expect(page.locator('.pa-hud')).toBeVisible({ timeout: 15_000 })
  // The HUD idle-fades while playing; hovering keeps it interactable so
  // Playwright's actionability checks never race the fade.
  await page.locator('.pa-hud').hover()
}

async function widthOf(page: Page, selector: string): Promise<number> {
  const box = await page.locator(selector).boundingBox()
  if (!box) throw new Error(`no box for ${selector}`)
  return box.width
}

test.describe('play-along HUD', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await enterPlayAlong(page)
  })

  test('anchors to the top edge without stretching', async ({ page }) => {
    const box = await page.locator('.pa-hud').boundingBox()
    expect(box).not.toBeNull()
    // Top-anchored, below the top strip.
    expect(box!.y).toBeLessThan(200)
    // Regression guard: `.float-hud--top` declared BEFORE `.float-hud` lost the
    // specificity tie, so `bottom` survived alongside `top` and an absolutely
    // positioned box stretches between two edges instead of moving.
    expect(box!.height).toBeLessThan(240)
  })

  test('the score stays in the header without resizing the transport', async ({ page }) => {
    const scrubBefore = await widthOf(page, '#pa-scrubber')
    const hudBefore = await widthOf(page, '.pa-hud')
    const stats = page.locator('#ts-learn-stats-slot #pa-stats')
    await expect(stats).toBeVisible()

    // A new score chip belongs to the header and must not resize the transport
    // or push the falling-note viewport around.
    await page.evaluate(() => {
      const chip = document.createElement('span')
      chip.className = 'pa-hud__stat'
      chip.textContent = '🔥 99+'
      document.querySelector('#pa-stats')?.prepend(chip)
    })
    await page.waitForTimeout(150)

    expect(await widthOf(page, '#pa-scrubber')).toBeCloseTo(scrubBefore, 0)
    expect(await widthOf(page, '.pa-hud')).toBeCloseTo(hudBefore, 0)
    const title = (await page.locator('#ts-context-title').boundingBox())!
    const score = (await stats.boundingBox())!
    expect(score.x).toBeGreaterThanOrEqual(title.x + title.width - 1)
  })

  test('the streak warming up moves nothing', async ({ page }) => {
    // The chip used to be hidden at zero, so it popped in on the first clean
    // note and vanished on every mistake — a layout shift at exactly the moment
    // you are watching the notes rather than the HUD.
    const hudBefore = await widthOf(page, '.pa-hud')
    const scrubBefore = await widthOf(page, '#pa-scrubber')
    await expect(page.locator('.pa-hud__stat--streak')).toBeVisible()

    await page.evaluate(() => {
      const el = document.querySelector('.pa-hud__stat--streak')
      el?.classList.remove('is-cold')
      el?.classList.add('pa-hud__stat--streak-hot')
      const num = el?.querySelector('.pa-hud__stat-num')
      if (num) num.textContent = '12'
    })
    await page.waitForTimeout(150)

    expect(await widthOf(page, '.pa-hud')).toBeCloseTo(hudBefore, 0)
    expect(await widthOf(page, '#pa-scrubber')).toBeCloseTo(scrubBefore, 0)
  })

  test('loop: toggling seeds a region, and trimming it does not resize the pill', async ({
    page,
  }) => {
    const pill = page.locator('#pa-loop')
    await pill.click()

    const startHandle = page.locator('#pa-loop-start')
    const endHandle = page.locator('#pa-loop-end')
    await expect(startHandle).toBeVisible()
    await expect(endHandle).toBeVisible()

    const durationBefore = await page.locator('#pa-loop .pa-hud__pill-sub').textContent()
    const pillWidthBefore = await widthOf(page, '#pa-loop')

    // Drag the end handle left to shorten the region.
    const box = (await endHandle.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 - 120, box.y + box.height / 2, { steps: 8 })
    await page.mouse.up()

    const durationAfter = await page.locator('#pa-loop .pa-hud__pill-sub').textContent()
    expect(durationAfter).not.toBe(durationBefore)
    // The readout sits in a fixed slot; it updates on every pointermove, so an
    // auto-width box would shove the whole options row throughout the gesture.
    expect(await widthOf(page, '#pa-loop')).toBeCloseTo(pillWidthBefore, 0)
  })

  test('the loop pill clears via its attached x, not the body', async ({ page }) => {
    await page.locator('#pa-loop').click()
    await expect(page.locator('#pa-loop-start')).toBeVisible()

    // Body now restarts rather than clearing — the loop must survive it.
    await page.locator('#pa-loop').click()
    await expect(page.locator('#pa-loop-start')).toBeVisible()

    await page.locator('.pa-hud__loop-clear').click()
    await expect(page.locator('#pa-loop-start')).toHaveCount(0)
  })

  // Responsive sweep across tablet and phone widths. The score now lives in
  // the header; the transport and practice options must remain inside their
  // single HUD without overlapping as the options wrap.
  for (const width of [420, 480, 700, 780, 900, 940, 1280]) {
    test(`the transport row fits without overlap @ ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 })
      await page.locator('.pa-hud').hover()

      // A full score makes this the realistic worst case.
      await page.evaluate(() => {
        const stats = document.querySelector('#pa-stats')
        const chip = document.createElement('span')
        chip.className = 'pa-hud__stat'
        chip.textContent = '🔥 8'
        stats?.prepend(chip)
        const wrap = document.createElement('span')
        wrap.className = 'pa-hud__stats-breakdown'
        wrap.innerHTML =
          '<span class="pa-hud__stat">✓ 8</span><span class="pa-hud__stat">◌ 0</span><span class="pa-hud__stat">× 0</span>'
        stats?.appendChild(wrap)
      })
      await page.waitForTimeout(150)

      const hud = (await page.locator('.pa-hud').boundingBox())!
      const scrub = (await page.locator('#pa-scrubber').boundingBox())!
      const options = (await page.locator('.pa-hud__options').boundingBox())!

      // The transport and options rows stay within the one HUD and never
      // overlap, including at the widths where the options wrap.
      expect(scrub.x).toBeGreaterThanOrEqual(hud.x - 1)
      expect(scrub.x + scrub.width).toBeLessThanOrEqual(hud.x + hud.width + 1)
      const overlapX =
        Math.min(scrub.x + scrub.width, options.x + options.width) - Math.max(scrub.x, options.x)
      const overlapY =
        Math.min(scrub.y + scrub.height, options.y + options.height) - Math.max(scrub.y, options.y)
      expect(overlapX > 0 && overlapY > 0).toBe(false)
      await expect(page.locator('#pa-volume')).toBeVisible()
      await expect(page.locator('#pa-live-volume')).toBeVisible()

      // Still usable as a drag target.
      expect(scrub.width).toBeGreaterThan(40)
    })
  }
})
