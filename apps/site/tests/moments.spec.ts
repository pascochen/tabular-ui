import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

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
const scene = (page: Page, id: string) => page.locator(`[data-slot="scene"][data-moment="${id}"]`);
const runButton = (page: Page, id: string) => scene(page, id).getByRole('button', { name: 'Run', exact: true });
const footer = (page: Page, id: string) => scene(page, id).locator('[data-slot="scene-footer"]');
const answer = /^Yes\. KUS paid supplier invoice MFL-58821 twice/;

/** Lets a run play on its clock: a run in an automated browser otherwise lands whole at once (brief §2). */
async function asAVisitor(page: Page) {
  await page.addInitScript(() => Object.defineProperty(navigator, 'webdriver', { get: () => false }));
}

/** Stops the page's clock once it has loaded, so each part's time is the test's to set. */
async function stopTheClock(page: Page) {
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 1000);
}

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

test.describe('the scene frame', () => {
  test('every moment’s scene is a thread, role="log", over a composer, in a frame', async ({ page }) => {
    await open(page, '/moments');
    for (const [id, title] of moments) {
      await tab(page, title).click();
      const frame = scene(page, id).locator('[data-slot="scene-frame"]');
      await expect(frame).toBeVisible();
      await expect(frame.getByRole('log')).toHaveCount(1);
      await expect(frame.getByRole('textbox', { name: 'Message' })).toHaveCount(1);
    }
  });

  test('the frame is as wide as Home’s Agent block card', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, '/');
    const card = await page
      .locator('#agent-block article > :first-child')
      .evaluate((el) => el.getBoundingClientRect().width);
    await open(page, '/moments');
    const frame = await scene(page, 'asking')
      .locator('[data-slot="scene-frame"]')
      .evaluate((el) => el.getBoundingClientRect().width);
    expect(card).toBeGreaterThan(0);
    expect(Math.abs(frame - card)).toBeLessThan(0.5);
  });
});

test.describe('the footer', () => {
  test('is hidden until the scene is done, and showing it moves nothing', async ({ page }) => {
    await open(page, '/moments');
    const box = () =>
      scene(page, 'asking').evaluate((el) => {
        // Against the scene's own top: pressing Run may scroll the page.
        const top = el.getBoundingClientRect().top;
        const frame = el.querySelector('[data-slot="scene-frame"]')!.getBoundingClientRect();
        const foot = el.querySelector('[data-slot="scene-footer"]')!.getBoundingClientRect();
        return {
          frame: frame.height,
          footTop: foot.top - top,
          footHeight: foot.height,
          scene: (el as HTMLElement).offsetHeight,
        };
      });
    await expect(footer(page, 'asking').getByRole('button')).toHaveCount(0);
    const before = await box();
    await runButton(page, 'asking').click();
    await expect(footer(page, 'asking').getByRole('button', { name: 'Replay Asking' })).toBeVisible();
    await expect(footer(page, 'asking').getByRole('button', { name: 'Next: Thinking' })).toBeVisible();
    expect(await box()).toEqual(before);
  });

  test('“Next: Thinking” moves the bar and focuses its tab', async ({ page }) => {
    await open(page, '/moments');
    await runButton(page, 'asking').click();
    await footer(page, 'asking').getByRole('button', { name: 'Next: Thinking' }).click();
    await expect(tab(page, 'Thinking')).toHaveAttribute('aria-selected', 'true');
    await expect(tab(page, 'Thinking')).toBeFocused();
    await expect(page).toHaveURL(/#thinking$/);
  });

  test('Recording’s reads “Start again: Asking”, and goes there', async ({ page }) => {
    await open(page, '/moments#recording');
    await runButton(page, 'recording').click();
    await footer(page, 'recording').getByRole('button', { name: 'Start again: Asking' }).click();
    await expect(tab(page, 'Asking')).toHaveAttribute('aria-selected', 'true');
    await expect(tab(page, 'Asking')).toBeFocused();
  });

  test('Replay goes back to the first frame, with focus on the first control', async ({ page }) => {
    await open(page, '/moments');
    await runButton(page, 'asking').click();
    await expect(scene(page, 'asking').getByText(answer)).toBeVisible();
    await footer(page, 'asking').getByRole('button', { name: 'Replay Asking' }).click();
    await expect(scene(page, 'asking').getByText(answer)).toHaveCount(0);
    await expect(runButton(page, 'asking')).toBeEnabled();
    await expect(runButton(page, 'asking')).toBeFocused();
    await expect(footer(page, 'asking').getByRole('button')).toHaveCount(0);
  });

  test('a scene keeps its state while another moment is on show', async ({ page }) => {
    await open(page, '/moments');
    await runButton(page, 'asking').click();
    await tab(page, 'Showing').click();
    await tab(page, 'Asking').click();
    await expect(scene(page, 'asking').getByText(answer)).toBeVisible();
  });
});

test.describe('a scene that fails', () => {
  test('says so in its own area, and the bar and the other scenes still work', async ({ page }) => {
    await page.addInitScript(() => ((window as Window & { __momentsFail?: string }).__momentsFail = 'thinking'));
    await open(page, '/moments');
    await tab(page, 'Thinking').click();
    await expect(panel(page).getByRole('alert')).toHaveText(
      'This moment didn’t load. Reload the page to try it again.',
    );
    await tab(page, 'Showing').click();
    await expect(panel(page).getByRole('alert')).toHaveCount(0);
    await runButton(page, 'showing').click();
    await expect(scene(page, 'showing').getByText(answer)).toBeVisible();
  });
});

test.describe('the name tags', () => {
  test('a tag is a 24px link to its Storybook Docs page, in a new tab, named in full', async ({ page, context }) => {
    // The tab opens Storybook's site; answer for it, so the test needs no network.
    await context.route('https://storybook.tabularui.com/**', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<title>Storybook</title>' }),
    );
    await open(page, '/moments');
    const tag = scene(page, 'asking').getByRole('link', {
      name: 'ChatThread in Storybook (opens in a new tab)',
      exact: true,
    });
    await expect(tag).toHaveText('ChatThread in Storybook ↗ (opens in a new tab)');
    // What shows is the name and the arrow.
    expect(
      await tag.evaluate((el) => {
        const shown = el.cloneNode(true) as HTMLElement;
        shown.querySelectorAll('.sr-only').forEach((s) => s.remove());
        return shown.textContent;
      }),
    ).toBe('ChatThread ↗');
    await expect(tag).toHaveAttribute('href', 'https://storybook.tabularui.com/?path=/docs/product-chatthread--docs');
    await expect(tag).toHaveAttribute('target', '_blank');
    const box = (await tag.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(24);
    expect(box.width).toBeGreaterThanOrEqual(24);
    const [opened] = await Promise.all([context.waitForEvent('page'), tag.click()]);
    expect(opened.url()).toBe('https://storybook.tabularui.com/?path=/docs/product-chatthread--docs');
  });

  test('every tag’s story is in Storybook’s index', async ({ request }, info) => {
    // Storybook writes its index from the stories alone, in about a second, with no server.
    const out = info.outputPath('index.json');
    execFileSync(
      'pnpm',
      ['--filter', 'tabular-ui-storybook', 'exec', 'storybook', 'index', '-o', out, '--quiet', '--disable-telemetry'],
      { cwd: fileURLToPath(new URL('../../..', import.meta.url)), stdio: 'pipe' },
    );
    const ids = Object.keys((JSON.parse(readFileSync(out, 'utf8')) as { entries: Record<string, unknown> }).entries);
    expect(ids.length).toBeGreaterThan(0);

    // Every scene is in the prerendered HTML, so every tag is too.
    const html = await (await request.get('/moments')).text();
    const tags = [...html.matchAll(/<a [^>]*data-slot="name-tag"[^>]*>/g)].map(([a]) =>
      new URL(a.match(/href="([^"]+)"/)![1].replaceAll('&amp;', '&')).searchParams.get('path')!,
    );
    expect(tags.length).toBeGreaterThan(0);
    for (const path of tags) expect(ids, path).toContain(path.replace(/^\/docs\//, ''));
  });
});

test.describe('the nudge dot', () => {
  test('isn’t in the prerendered HTML', async ({ request }) => {
    expect(await (await request.get('/moments')).text()).not.toContain('nudge-dot');
  });

  test('marks the next act, says it in hidden text, isn’t live, and doesn’t move', async ({ page }) => {
    await open(page, '/moments');
    const s = scene(page, 'asking');
    const dot = s.locator('[data-slot="nudge-dot"]');
    await expect(dot).toHaveCount(1);
    await expect(s.locator('[data-slot="nudge-step"]')).toHaveText('Next: run the agent');
    const facts = await dot.evaluate((el) => {
      const style = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      const run = el.parentElement!.querySelector('button')!.getBoundingClientRect();
      const live = el.closest('[aria-live], [role="log"], [role="status"], [role="alert"], [role="marquee"]');
      return {
        size: [box.width, box.height],
        round: style.borderRadius,
        before: run.left - box.right,
        animation: style.animationName,
        transition: style.transitionDuration,
        live: live !== null,
        hidden: el.getAttribute('aria-hidden'),
        focusable: el.tabIndex >= 0,
      };
    });
    expect(facts.size).toEqual([6, 6]);
    expect(parseFloat(facts.round)).toBeGreaterThanOrEqual(3);
    expect(facts.before).toBe(6);
    expect(facts.animation).toBe('none');
    expect(facts.transition).toBe('0s');
    expect(facts.live).toBe(false);
    expect(facts.hidden).toBe('true');
    expect(facts.focusable).toBe(false);
    // The run button reads its step first.
    await expect(runButton(page, 'asking')).toBeVisible();

    await runButton(page, 'asking').click();
    await expect(dot).toHaveCount(0);
    await expect(s.locator('[data-slot="nudge-step"]')).toHaveCount(0);
  });

  test('keeps its mark in forced colours', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await open(page, '/moments');
    const { dot, ink } = await scene(page, 'asking')
      .locator('[data-slot="nudge-dot"]')
      .evaluate((el) => {
        const probe = document.createElement('span');
        probe.style.color = 'CanvasText';
        document.body.append(probe);
        const ink = getComputedStyle(probe).color;
        probe.remove();
        return { dot: getComputedStyle(el).backgroundColor, ink };
      });
    expect(dot).toBe(ink);
  });
});

test.describe('a run', () => {
  test('its parts arrive at their times, on the scene’s clock', async ({ page }) => {
    await asAVisitor(page);
    await page.clock.install();
    await open(page, '/moments');
    await stopTheClock(page);
    const s = scene(page, 'asking');
    await runButton(page, 'asking').click();
    // 0ms: the agent's turn, working, and Send has become Stop.
    await expect(s.getByRole('log').getByText('Working…')).toBeVisible();
    await expect(s.getByRole('button', { name: 'Stop responding' })).toBeVisible();
    await page.clock.runFor(1199);
    await expect(s.getByText(answer)).toHaveCount(0);
    // 1200ms: the answer.
    await page.clock.runFor(1);
    await expect(s.getByText(answer)).toBeVisible();
    await expect(s.getByRole('button', { name: 'Stop responding' })).toBeVisible();
    await expect(footer(page, 'asking').getByRole('button')).toHaveCount(0);
    // 2000ms: the end. Stop is gone, and the footer shows.
    await page.clock.runFor(800);
    await expect(s.getByRole('button', { name: 'Stop responding' })).toHaveCount(0);
    await expect(footer(page, 'asking').getByRole('button', { name: 'Replay Asking' })).toBeVisible();
  });

  test('Stop holds what has arrived, and the footer shows', async ({ page }) => {
    await asAVisitor(page);
    await page.clock.install();
    await open(page, '/moments');
    await stopTheClock(page);
    const s = scene(page, 'asking');
    await runButton(page, 'asking').click();
    await page.clock.runFor(600);
    await s.getByRole('button', { name: 'Stop responding' }).click();
    await expect(s.getByRole('log').getByText('Stopped', { exact: true })).toBeVisible();
    await page.clock.runFor(5000);
    await expect(s.getByText(answer)).toHaveCount(0);
    await expect(footer(page, 'asking').getByRole('button', { name: 'Replay Asking' })).toBeVisible();
  });

  for (const how of ['reduced motion', 'an automated browser'] as const) {
    test(`under ${how}, the whole run is in place on the first frame`, async ({ page }) => {
      if (how === 'reduced motion') {
        await asAVisitor(page);
        await page.emulateMedia({ reducedMotion: 'reduce' });
      }
      await page.clock.install();
      await open(page, '/moments');
      await stopTheClock(page);
      await runButton(page, 'asking').click();
      // The clock never moves: nothing here waited for a timer.
      await expect(scene(page, 'asking').getByText(answer)).toBeVisible();
      await expect(footer(page, 'asking').getByRole('button', { name: 'Replay Asking' })).toBeVisible();
    });
  }

  test('a second press starts nothing', async ({ page }) => {
    await asAVisitor(page);
    await page.clock.install();
    await open(page, '/moments');
    await stopTheClock(page);
    const s = scene(page, 'asking');
    await runButton(page, 'asking').dblclick();
    await page.clock.runFor(600);
    // Locked, not removed: it keeps focus, and Enter on it does nothing. A press
    // that got through would restart the clock and push the answer to 1800ms.
    await runButton(page, 'asking').focus();
    await page.keyboard.press('Enter');
    await expect(runButton(page, 'asking')).toBeFocused();
    await page.clock.runFor(600);
    await expect(s.getByText(answer)).toBeVisible();
    await expect(s.getByRole('log').locator('[data-slot="agent-block"]')).toHaveCount(1);
  });
});
