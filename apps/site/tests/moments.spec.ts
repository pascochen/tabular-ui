import { expect, test, type Page } from '@playwright/test';

/**
 * The five-moments page (docs/explorations/five-moments-demo/build-brief.md,
 * bricks.md). Page-level checks, axe, forced colours and no JavaScript come
 * from its entry in routes.ts; these are the page's own.
 */

/** Each moment's tab and its line, as approved (brief §3, from `moments` in src/content.ts). */
const moments = [
  ['asking', 'Asking', 'Suggested questions, the box you type in, and the conversation.'],
  ['thinking', 'Thinking', 'The agent’s plan and reads, as it works.'],
  ['showing', 'Showing', 'What an answer rests on, down to the entry.'],
  ['waiting', 'Waiting', 'Where the run stops until you answer or approve.'],
  ['recording', 'Recording', 'The run’s log and where it stands.'],
] as const;

/** The page is prerendered, so wait for React before pressing anything. */
async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator('html')).toHaveAttribute('data-hydrated', 'true');
}

const bar = (page: Page) => page.getByRole('tablist', { name: 'Moments' });
const tab = (page: Page, name: string) => bar(page).getByRole('tab', { name });
const strip = (page: Page) => page.locator('[data-slot="moments-strip"]');
const panel = (page: Page) => page.getByRole('tabpanel');

test.describe('the page', () => {
  test('has its title, heading and line, in the HTML before JavaScript', async ({ page, request }) => {
    const html = await (await request.get('/moments')).text();
    expect(html).toContain('<title>Moments · Tabular UI</title>');
    expect(html).toMatch(/<h1[^>]*>Moments<\/h1>/);
    expect(html).toContain('One agent run, in five moments. Each one waits for you.');

    await open(page, '/moments');
    await expect(page).toHaveTitle('Moments · Tabular UI');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Moments');
  });

  test('is in the sitemap', async ({ request }) => {
    expect(await (await request.get('/sitemap.xml')).text()).toContain('/moments</loc>');
  });
});

test.describe('the bar', () => {
  test('has the five moments in order, and each shows its own line', async ({ page }) => {
    await open(page, '/moments');
    await expect(bar(page).getByRole('tab')).toHaveText(moments.map(([, title]) => title));
    for (const [, title, line] of moments) {
      await tab(page, title).click();
      await expect(tab(page, title)).toHaveAttribute('aria-selected', 'true');
      await expect(panel(page)).toHaveCount(1);
      await expect(panel(page).locator('p').first()).toHaveText(line);
    }
  });

  test('the arrow keys move through the moments', async ({ page }) => {
    await open(page, '/moments');
    await tab(page, 'Asking').focus();
    await page.keyboard.press('ArrowRight');
    await expect(tab(page, 'Thinking')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(tab(page, 'Thinking')).toHaveAttribute('aria-selected', 'true');
    await expect(panel(page).locator('p').first()).toHaveText(moments[1][2]);
    await page.keyboard.press('ArrowLeft');
    await expect(tab(page, 'Asking')).toBeFocused();
  });
});

test.describe('the fragment', () => {
  test('a link to a moment, loaded from another page, opens that moment', async ({ page }) => {
    await open(page, '/');
    await open(page, '/moments#waiting');
    await expect(tab(page, 'Waiting')).toHaveAttribute('aria-selected', 'true');
    await expect(panel(page).locator('p').first()).toHaveText(moments[3][2]);
    await expect(page).toHaveURL(/\/moments#waiting$/);
  });

  for (const path of ['/moments', '/moments#nope']) {
    test(`${path} opens Asking and sets #asking`, async ({ page }) => {
      await open(page, '/');
      await open(page, path);
      await expect(page).toHaveURL(/\/moments#asking$/);
      await expect(tab(page, 'Asking')).toHaveAttribute('aria-selected', 'true');
    });
  }

  test('a tab change rewrites the fragment, and Back leaves the page', async ({ page }) => {
    await open(page, '/');
    await open(page, '/moments');
    for (const title of ['Thinking', 'Showing', 'Recording']) {
      await tab(page, title).click();
      await expect(page).toHaveURL(new RegExp(`#${title.toLowerCase()}$`));
    }
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
  });
});

test.describe('the bar on a phone', () => {
  const pageScrollsSideways = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

  test('at 375px the strip scrolls and the page doesn’t, and only the hidden end fades', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await open(page, '/moments#asking');
    const s = strip(page);
    expect(await s.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    expect(await pageScrollsSideways(page)).toBe(false);
    // At the start, only the end still hides a tab.
    await expect(s).toHaveAttribute('data-overflow-x-end', '');
    await expect(s).not.toHaveAttribute('data-overflow-x-start', '');
    expect(await s.evaluate((el) => getComputedStyle(el).maskImage)).toContain('linear-gradient');
  });

  test('the active moment is scrolled into view, clear of the fade', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await open(page, '/');
    await open(page, '/moments#recording');
    const s = strip(page);
    await expect(s).toHaveAttribute('data-overflow-x-start', '');
    const clear = await s.evaluate((el) => {
      const t = el.querySelector('[role="tab"][aria-selected="true"]')!.getBoundingClientRect();
      const box = el.getBoundingClientRect();
      const pad = parseFloat(getComputedStyle(el).scrollPaddingInlineStart);
      return pad > 0 && t.left >= box.left + pad - 1 && t.right <= box.right + 1;
    });
    expect(clear).toBe(true);
  });

  test('at 320px nothing scrolls the page sideways', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await open(page, '/moments');
    expect(await pageScrollsSideways(page)).toBe(false);
  });

  test('at 200% text the bar is still one line, and the page still doesn’t scroll sideways', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await open(page, '/moments');
    await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
    const tops = await bar(page)
      .getByRole('tab')
      .evaluateAll((tabs) => tabs.map((t) => Math.round(t.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(1);
    expect(await pageScrollsSideways(page)).toBe(false);
  });

  for (const title of ['Asking', 'Recording']) {
    test(`${title}, focused at the strip’s edge, has its whole ring`, async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 800 });
      await open(page, '/moments');
      // A key press first, so the browser shows focus as keyboard focus.
      await page.keyboard.press('Shift');
      await tab(page, title).focus();
      const ring = await tab(page, title).evaluate((el) => {
        const style = getComputedStyle(el);
        const t = el.getBoundingClientRect();
        const box = el.closest('[data-slot="moments-strip"]')!.getBoundingClientRect();
        return {
          visible: el.matches(':focus-visible'),
          width: parseFloat(style.outlineWidth),
          offset: parseFloat(style.outlineOffset),
          inside: t.left >= box.left - 0.5 && t.right <= box.right + 0.5 && t.top >= box.top - 0.5,
        };
      });
      expect(ring.visible).toBe(true);
      expect(ring.width).toBeGreaterThan(0);
      // Drawn inside the tab, so the strip's clip can't cut it.
      expect(ring.offset).toBe(-ring.width);
      expect(ring.inside).toBe(true);
    });
  }
});
