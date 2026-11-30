import { expect, test, type Page } from '@playwright/test';

import { gotoStory, tokenPx } from './helpers';

/**
 * "Scroll to latest" floats over the transcript, so while it shows, the rows
 * fade out over the band it sits in: it never covers a legible line (owner,
 * 2026-11-29, from a critique of tabularui.com/moments, where it sat on a line
 * of answer text). The fade is a masked strip of the frame's ground, drawn
 * above the rows (§4, "Scroll cue").
 */

const frame = (page: Page) => page.locator('[data-message-scroller-frame]');
const viewport = (page: Page) => page.locator('[data-slot="message-scroller-viewport"]');
const button = (page: Page) => page.getByRole('button', { name: 'Scroll to latest' });
const fade = (page: Page) =>
  frame(page).evaluate((el) => {
    const after = getComputedStyle(el, '::after');
    return { display: after.display, height: after.height, mask: after.maskImage, ground: after.backgroundColor };
  });

/** Scrolls the thread off its last turn, so the button shows. */
async function scrollAway(page: Page) {
  // The thread opens at its last turn and starts listening after that, so a
  // scroll that lands too early is missed. Each attempt moves first, so it
  // always fires a scroll event.
  await expect(async () => {
    await viewport(page).evaluate(async (el) => {
      el.scrollTop = 40;
      await new Promise(requestAnimationFrame);
      el.scrollTop = 0;
    });
    await expect(button(page)).toHaveAttribute('data-active', 'true', { timeout: 500 });
  }).toPass();
}

test.describe('MessageScroller: the band under "Scroll to latest"', () => {
  test('fades while the button shows, in the frame’s ground, with the button inside it and above it', async ({
    page,
  }) => {
    await gotoStory(page, 'product-chatthread--long-thread');
    await expect.poll(async () => (await fade(page)).display).toBe('none');
    await scrollAway(page);
    await expect.poll(async () => (await fade(page)).display).toBe('block');

    // The band is the button and --pad-panel either side of it, from the frame's bottom.
    const band = 2 * (await tokenPx(page, '--pad-panel')) + (await tokenPx(page, '--h-control-sm'));
    const f = await fade(page);
    expect(f.height).toBe(`${band}px`);
    expect(f.mask).toContain('linear-gradient');
    // No colour picked: the strip is the ground the rows sit on.
    expect(f.ground).toBe(await viewport(page).evaluate((el) => getComputedStyle(el).backgroundColor));
    const v = (await viewport(page).boundingBox())!;
    const b = (await button(page).boundingBox())!;
    expect(v.y + v.height - b.y).toBeLessThanOrEqual(band);
    // The button, not the strip, takes a press at its centre.
    const hit = await page.evaluate(
      ([x, y]) => document.elementFromPoint(x, y)?.closest('[data-slot="message-scroller-button"]') !== null,
      [b.x + b.width / 2, b.y + b.height / 2],
    );
    expect(hit).toBe(true);
    // A control Tab brings into view stops above the band.
    expect(await viewport(page).evaluate((el) => getComputedStyle(el).scrollPaddingBottom)).toBe(`${band}px`);
  });

  // A mask on the scrolling element composites the transcript: on Linux and
  // Windows every line in it fell back to grayscale anti-aliasing while the
  // button showed (2026-11-30). The fade is drawn over the rows instead.
  test('never masks the transcript itself', async ({ page }) => {
    await gotoStory(page, 'product-chatthread--long-thread');
    await scrollAway(page);
    await expect.poll(async () => (await fade(page)).display).toBe('block');
    expect(await viewport(page).evaluate((el) => getComputedStyle(el).maskImage)).toBe('none');
  });

  test('stops fading once there is nothing below', async ({ page }) => {
    await gotoStory(page, 'product-chatthread--long-thread');
    await scrollAway(page);
    await button(page).click();
    await expect(button(page)).toHaveAttribute('data-active', 'false');
    await expect.poll(async () => (await fade(page)).display).toBe('none');
  });

  // The strip would cover the bottom of the viewport's inset ring.
  test('does not fade while the transcript has the keyboard', async ({ page }) => {
    await gotoStory(page, 'product-chatthread--long-thread');
    await scrollAway(page);
    await viewport(page).focus();
    await page.keyboard.press('ArrowUp');
    await expect(viewport(page)).toBeFocused();
    await expect.poll(() => viewport(page).evaluate((el) => el.matches(':focus-visible'))).toBe(true);
    await expect(button(page)).toHaveAttribute('data-active', 'true');
    await expect.poll(async () => (await fade(page)).display).toBe('none');
  });
});
