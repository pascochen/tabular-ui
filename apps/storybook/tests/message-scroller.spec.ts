import { expect, test, type Page } from '@playwright/test';

import { gotoStory, tokenPx } from './helpers';

/**
 * "Scroll to latest" floats over the transcript, so while it shows, the rows
 * fade out over the band it sits in: it never covers a legible line (owner,
 * 2026-11-29, from a critique of tabularui.com/moments, where it sat on a line
 * of answer text). A mask, as Combobox's list has (§4).
 */

const viewport = (page: Page) => page.locator('[data-slot="message-scroller-viewport"]');
const button = (page: Page) => page.getByRole('button', { name: 'Scroll to latest' });
const mask = (page: Page) => viewport(page).evaluate((el) => getComputedStyle(el).maskImage);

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
  test('fades while the button shows, and the button sits inside the fade', async ({ page }) => {
    await gotoStory(page, 'product-chatthread--long-thread');
    await expect.poll(() => mask(page)).toBe('none');
    await scrollAway(page);
    await expect.poll(() => mask(page)).toContain('linear-gradient');

    // The band is the button and --pad-panel either side of it, from the viewport's bottom.
    const band = 2 * (await tokenPx(page, '--pad-panel')) + (await tokenPx(page, '--h-control-sm'));
    const v = (await viewport(page).boundingBox())!;
    const b = (await button(page).boundingBox())!;
    expect(v.y + v.height - b.y).toBeLessThanOrEqual(band);
    const stop = await viewport(page).evaluate((el) => getComputedStyle(el).maskImage);
    expect(stop).toContain(`calc(100% - ${band}px)`);
    // A control Tab brings into view stops above the band.
    expect(await viewport(page).evaluate((el) => getComputedStyle(el).scrollPaddingBottom)).toBe(`${band}px`);
  });

  test('stops fading once there is nothing below', async ({ page }) => {
    await gotoStory(page, 'product-chatthread--long-thread');
    await scrollAway(page);
    await button(page).click();
    await expect(button(page)).toHaveAttribute('data-active', 'false');
    await expect.poll(() => mask(page)).toBe('none');
  });

  // The mask would fade the bottom of the viewport's inset ring too.
  test('does not fade while the transcript has the keyboard', async ({ page }) => {
    await gotoStory(page, 'product-chatthread--long-thread');
    await scrollAway(page);
    await viewport(page).focus();
    await page.keyboard.press('ArrowUp');
    await expect(viewport(page)).toBeFocused();
    await expect.poll(() => viewport(page).evaluate((el) => el.matches(':focus-visible'))).toBe(true);
    await expect(button(page)).toHaveAttribute('data-active', 'true');
    await expect.poll(() => mask(page)).toBe('none');
  });
});
