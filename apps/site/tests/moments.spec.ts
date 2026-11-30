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
/** Recording's quickest way to done: Don't post. */
const decline = (page: Page) => scene(page, 'recording').getByRole('button', { name: 'Don’t post' }).click();
const failedStep = (page: Page) =>
  scene(page, 'recording').locator('[data-slot="run-log-row"] button[aria-expanded][data-status="failed"]');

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
    // Kasane is named in the line (owner, 2026-11-29): people land here from the old demo host.
    expect(html).toContain(
      'One agent run on the books of Kasane, a fictional printer maker. Each moment starts fresh and waits for you.',
    );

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
  test('every moment’s scene is a thread, role="log" once it holds a turn, over a composer, in a frame', async ({
    page,
  }) => {
    await open(page, '/moments');
    for (const [id, title] of moments) {
      await tab(page, title).click();
      const frame = scene(page, id).locator('[data-slot="scene-frame"]');
      await expect(frame).toBeVisible();
      await expect(frame.locator('[data-slot="chat-thread"]')).toHaveCount(1);
      // Asking opens on an empty thread, which shows the starter in its place: the log comes with the first message.
      if (id !== 'asking') await expect(frame.getByRole('log')).toHaveCount(1);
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
    await open(page, '/moments#recording');
    const box = () =>
      scene(page, 'recording').evaluate((el) => {
        // Against the scene's own top: a press may scroll the page.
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
    await expect(footer(page, 'recording').getByRole('button')).toHaveCount(0);
    const before = await box();
    await decline(page);
    await expect(footer(page, 'recording').getByRole('button', { name: 'Replay Recording' })).toBeVisible();
    await expect(footer(page, 'recording').getByRole('button', { name: 'Start again: Asking' })).toBeVisible();
    expect(await box()).toEqual(before);
  });

  // The heuristic critique, 2026-11-29: with the file in its meta, the entry was cut to "A…".
  for (const width of [375, 1280]) {
    test(`at ${width}px, Showing's entry row shows the entry whole`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await open(page, '/moments#showing');
      const s = scene(page, 'showing');
      await s.getByRole('button', { name: 'Expand Overpaid $48,216.40' }).click();
      await s.getByRole('button', { name: 'Expand PAY-KUS-2608-0003' }).click();
      const name = s.getByRole('button', { name: /^API-KUS-2607-00011/ }).locator('[data-slot="truncated-text"]');
      await expect(name).toHaveText('API-KUS-2607-00011');
      expect(await name.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    });
  }

  test('“Next: Waiting” moves the bar and focuses its tab', async ({ page }) => {
    await open(page, '/moments#showing');
    const s = scene(page, 'showing');
    await s.getByRole('button', { name: 'Expand Overpaid $48,216.40' }).click();
    await s.getByRole('button', { name: 'Expand PAY-KUS-2608-0003' }).click();
    await s.getByRole('button', { name: /^API-KUS-2607-00011/ }).click();
    await footer(page, 'showing').getByRole('button', { name: 'Next: Waiting' }).click();
    await expect(tab(page, 'Waiting')).toHaveAttribute('aria-selected', 'true');
    await expect(tab(page, 'Waiting')).toBeFocused();
    await expect(page).toHaveURL(/#waiting$/);
  });

  test('only Recording’s leads on to the components, in the same tab', async ({ page }) => {
    await open(page, '/moments#recording');
    await decline(page);
    const browse = footer(page, 'recording').getByRole('link', { name: 'Browse components' });
    await expect(browse).toBeVisible();
    await expect(browse).toHaveAttribute('href', '/#components');
    await expect(browse).not.toHaveAttribute('target');
    for (const id of ['asking', 'thinking', 'showing', 'waiting'])
      await expect(footer(page, id).locator('a')).toHaveCount(0);
  });

  test('Recording’s reads “Start again: Asking”, and goes there', async ({ page }) => {
    await open(page, '/moments#recording');
    await decline(page);
    await footer(page, 'recording').getByRole('button', { name: 'Start again: Asking' }).click();
    await expect(tab(page, 'Asking')).toHaveAttribute('aria-selected', 'true');
    await expect(tab(page, 'Asking')).toBeFocused();
  });

  test('Replay goes back to the first frame, with focus on the first control', async ({ page }) => {
    await open(page, '/moments#recording');
    await decline(page);
    await expect(scene(page, 'recording').getByText('AI · Not posted')).toBeVisible();
    await footer(page, 'recording').getByRole('button', { name: 'Replay Recording' }).click();
    await expect(scene(page, 'recording').getByText('AI · Awaiting review')).toBeVisible();
    await expect(failedStep(page)).toBeFocused();
    await expect(footer(page, 'recording').getByRole('button')).toHaveCount(0);
  });

  test('a scene keeps its state while another moment is on show', async ({ page }) => {
    await open(page, '/moments#recording');
    await decline(page);
    await tab(page, 'Asking').click();
    await tab(page, 'Recording').click();
    await expect(scene(page, 'recording').getByText('AI · Not posted')).toBeVisible();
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
    await tab(page, 'Recording').click();
    await expect(panel(page).getByRole('alert')).toHaveCount(0);
    await decline(page);
    await expect(scene(page, 'recording').getByText('AI · Not posted')).toBeVisible();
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

  test('marks the next act, describes it, isn’t live, and doesn’t move', async ({ page }) => {
    await open(page, '/moments#thinking');
    const s = scene(page, 'thinking');
    const dot = s.locator('[data-slot="nudge-dot"]');
    await expect(dot).toHaveCount(1);
    // The step is the control's description, so it's read when the visitor reaches Run.
    await expect(runButton(page, 'thinking')).toHaveAccessibleDescription('Next: run the agent');
    const facts = await dot.evaluate((el) => {
      const style = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      const run = el.closest('button')!.getBoundingClientRect();
      const live =
        '[aria-live]:not([aria-live="off"]), [role="log"], [role="status"], [role="alert"], [role="marquee"]';
      const step = document.getElementById(el.closest('button')!.getAttribute('aria-describedby')!)!;
      return {
        size: [box.width, box.height],
        round: style.borderRadius,
        before: run.left - box.right,
        middle: box.top + box.height / 2 - (run.top + run.height / 2),
        animation: style.animationName,
        transition: style.transitionDuration,
        live: step.closest(live) !== null,
        hidden: el.getAttribute('aria-hidden'),
        focusable: el.tabIndex >= 0,
      };
    });
    expect(facts.size).toEqual([6, 6]);
    expect(parseFloat(facts.round)).toBeGreaterThanOrEqual(3);
    expect(facts.before).toBe(6);
    expect(Math.abs(facts.middle)).toBeLessThanOrEqual(0.5);
    expect(facts.animation).toBe('none');
    expect(facts.transition).toBe('0s');
    expect(facts.live).toBe(false);
    expect(facts.hidden).toBe('true');
    expect(facts.focusable).toBe(false);

    // After the act, the dot moves on: Run is no longer marked or described.
    await runButton(page, 'thinking').click();
    await expect(runButton(page, 'thinking').locator('[data-slot="nudge-dot"]')).toHaveCount(0);
    await expect(runButton(page, 'thinking')).toHaveAccessibleDescription('');
  });

  // The heuristic critique, 2026-11-29: drawn before its control, the dot landed on an agent
  // block's rail (Thinking, Waiting, Recording) or on the word before an inline control (Showing).
  const inThread: [string, string, () => (page: Page) => Promise<void>, 'center' | 'first-line'][] = [
    ['thinking', 'the reasoning line', () => (page) => runButton(page, 'thinking').click(), 'center'],
    ['showing', 'the first citation', () => async () => {}, 'center'],
    ['waiting', 'the question', () => async () => {}, 'first-line'],
    ['recording', 'the failed row', () => async () => {}, 'center'],
  ];
  for (const [id, what, arrive, align] of inThread) {
    test(`${id}: on ${what}, it sits in the thread's gutter, level with it, clear of the rail and the words`, async ({
      page,
    }) => {
      await open(page, `/moments#${id}`);
      await arrive()(page);
      const dot = scene(page, id).locator('[data-slot="nudge-dot"]');
      await expect(dot).toHaveCount(1);
      const f = await dot.evaluate((el, align) => {
        const viewport = el.parentElement!;
        const content = viewport.firstElementChild as HTMLElement;
        const target = el.closest('[data-slot="scene"]')!.querySelector<HTMLElement>('[data-nudge-target]')!;
        const box = el.getBoundingClientRect();
        const t = target.getBoundingClientRect();
        const v = viewport.getBoundingClientRect();
        const item = target.closest('[data-slot="message-scroller-item"]')!.getBoundingClientRect();
        const lineHeight = parseFloat(getComputedStyle(target).lineHeight);
        const level = align === 'first-line' ? t.top + lineHeight / 2 : t.top + t.height / 2;
        return {
          viewport: viewport.hasAttribute('data-message-scroller-viewport'),
          centreX: box.left + box.width / 2 - (v.left + viewport.clientLeft),
          gutter: parseFloat(getComputedStyle(content).paddingLeft),
          clear: item.left - box.right,
          level: box.top + box.height / 2 - level,
          // Clear of the band "Scroll to latest" fades, which MessageScroller gives as its scroll-padding.
          inView:
            box.top >= v.top &&
            box.bottom <= v.bottom - (parseFloat(getComputedStyle(viewport).scrollPaddingBottom) || 0),
        };
      }, align);
      expect(f.viewport).toBe(true);
      expect(Math.abs(f.centreX - f.gutter / 2)).toBeLessThanOrEqual(0.5);
      // Every turn starts at the gutter's edge, the agent block's rail included.
      expect(f.clear).toBeGreaterThan(0);
      expect(Math.abs(f.level)).toBeLessThanOrEqual(0.5);
      expect(f.inView).toBe(true);
    });
  }

  test('a step that arms out of the thread’s view scrolls the thread to it', async ({ page }) => {
    await open(page, '/moments#thinking');
    await runButton(page, 'thinking').click();
    const reasoning = scene(page, 'thinking').locator('[data-slot="agent-reasoning"] button[aria-expanded]');
    await expect(reasoning).toHaveAttribute('data-nudge-target', '');
    // The run ends with the plan at the bottom; the reasoning line is above it, in view.
    await expect
      .poll(() =>
        reasoning.evaluate((el) => {
          const viewport = el.closest('[data-message-scroller-viewport]')!;
          const v = viewport.getBoundingClientRect();
          const b = el.getBoundingClientRect();
          const band = parseFloat(getComputedStyle(viewport).scrollPaddingBottom) || 0;
          return b.top >= v.top && b.bottom <= v.bottom - band;
        }),
      )
      .toBe(true);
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
  // Each scene's own timings are tested with the scene. These are the clock's rules.
  const settled = (page: Page) => scene(page, 'thinking').getByText('Thought for 1s');

  test('in an automated browser, the whole run is in place on the first frame', async ({ page }) => {
    await page.clock.install();
    await open(page, '/moments#thinking');
    await stopTheClock(page);
    await runButton(page, 'thinking').click();
    // The clock never moves: nothing here waited for a timer.
    await expect(
      scene(page, 'thinking').getByText('Ask before sending Midwest Freight Logistics LLC a recovery request'),
    ).toBeVisible();
    await expect(scene(page, 'thinking').getByRole('button', { name: 'Stop responding' })).toHaveCount(0);
  });

  test('a second press starts nothing', async ({ page }) => {
    await asAVisitor(page);
    await page.clock.install();
    await open(page, '/moments#thinking');
    await stopTheClock(page);
    await runButton(page, 'thinking').dblclick();
    await page.clock.runFor(600);
    // Locked, not removed: it keeps focus, and Enter on it does nothing. A press
    // that got through would restart the clock and push the reasoning's end to 1800ms.
    await runButton(page, 'thinking').focus();
    await page.keyboard.press('Enter');
    await expect(runButton(page, 'thinking')).toBeFocused();
    await page.clock.runFor(600);
    await expect(settled(page)).toBeVisible();
    await expect(scene(page, 'thinking').getByRole('log').locator('[data-slot="agent-block"]')).toHaveCount(1);
  });
});

// ---------------------------------------------------------------------------
// The scenes (bricks.md, PR 3c onwards)
// ---------------------------------------------------------------------------

const field = (page: Page, id: string) => scene(page, id).getByRole('textbox', { name: 'Message' });
const log = (page: Page, id: string) => scene(page, id).getByRole('log');
const replay = (page: Page, id: string, title: string) =>
  footer(page, id).getByRole('button', { name: `Replay ${title}` });
const focusHeld = (page: Page) =>
  page.evaluate(() => document.activeElement !== null && document.activeElement !== document.body);

/** Whatever the dot marks, by the name it's reached by, and what it's described as. */
async function dotOn(page: Page, id: string) {
  const dot = scene(page, id).locator('[data-slot="nudge-dot"]');
  if ((await dot.count()) === 0) return null;
  return dot.evaluate((el) => {
    // The control carries data-nudge-target; inside the thread, the dot is in the gutter, not in it.
    const control = el.closest('[data-slot="scene"]')!.querySelector<HTMLElement>('[data-nudge-target]')!;
    const step = (control.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent ?? '')
      .join(' ')
      .trim();
    return { control: control.getAttribute('aria-label') ?? control.textContent!.trim(), step };
  });
}

const suggestions = [
  'Did we pay any supplier invoice twice?',
  'Explain the H1 operating profit gap',
  'Which files can you read?',
] as const;
// The brief's strings, as the data stands (build-brief.md §3.1).
const askingAnswers = [
  'Yes. KUS paid supplier invoice MFL-58821 twice, $48,216.40 each time: entries API-KUS-2607-00007 and API-KUS-2607-00011.',
  'H1 operating profit is ¥355m under budget. Exchange rates explain ¥317m of it.',
  'Fifteen files from Kasane’s close, from trial_balance_monthly.csv to bank_export_kjp_2026-09.csv.',
] as const;
const sampleFile = 'supplier_invoices_fy2026_h1.csv';
const suggestion = (page: Page, text: string) => scene(page, 'asking').getByRole('button', { name: text });

test.describe('the chat box', () => {
  // Outside Asking, the placeholder says the limit before anyone types (owner, 2026-11-29).
  test('says so outside Asking: each later moment answers one question', async ({ page }) => {
    await open(page, '/moments');
    await expect(field(page, 'asking')).toHaveAttribute('placeholder', 'Ask about Kasane’s books…');
    for (const id of ['thinking', 'showing', 'waiting', 'recording']) {
      await open(page, `/moments#${id}`);
      await expect(field(page, id)).toHaveAttribute('placeholder', 'This moment answers one question');
    }
  });
});

test.describe('Asking', () => {
  test('its first frame is in the HTML: the starter and the file, with no dot', async ({ request }) => {
    const html = await (await request.get('/moments')).text();
    // The line says what a pick does (owner, 2026-11-29): it fills the box, as ChatStarter's README has it.
    expect(html).toContain(
      'Ask about Kasane’s books, from the files it shared. A pick goes in the box for you to send.',
    );
    const at = suggestions.map((s) => html.indexOf(`>${s}<`));
    expect(at.every((i) => i > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(html).toContain(sampleFile);
    expect(html).not.toContain('nudge-dot');
  });

  test('once running, the dot is on the first question, and every tag is there', async ({ page }) => {
    await open(page, '/moments');
    expect(await dotOn(page, 'asking')).toEqual({ control: suggestions[0], step: 'Next: pick a question' });
    // The file is in the composer, uploaded: no badge, no progress.
    const composer = scene(page, 'asking').getByRole('list', { name: 'Attached files' });
    await expect(composer).toContainText(sampleFile);
    await expect(composer.getByRole('progressbar')).toHaveCount(0);
    for (const name of ['ChatThread', 'ChatStarter', 'ChatComposer', 'AttachmentRow']) {
      await expect(scene(page, 'asking').getByRole('link', { name: `${name} in Storybook` })).toHaveCount(1);
    }
  });

  for (const [i, question] of suggestions.entries()) {
    test(`“${question}”: pick, send, and its exact answer`, async ({ page }) => {
      await open(page, '/moments');
      await suggestion(page, question).click();
      // A pick fills the box and never sends. The starter goes, and the dot moves to Send.
      await expect(field(page, 'asking')).toHaveValue(question);
      await expect(field(page, 'asking')).toBeFocused();
      await expect(scene(page, 'asking').locator('[data-slot="chat-starter"]')).toHaveCount(0);
      expect(await dotOn(page, 'asking')).toEqual({ control: 'Send message', step: 'Next: send it' });
      await page.keyboard.press('Enter');
      await expect(log(page, 'asking').getByText(askingAnswers[i], { exact: true })).toBeVisible();
      await expect(log(page, 'asking')).toContainText(question);
      await expect(log(page, 'asking')).toContainText(sampleFile);
      await expect(log(page, 'asking').getByRole('link', { name: 'AgentBlock in Storybook' })).toHaveCount(1);
      await expect(replay(page, 'asking', 'Asking')).toBeVisible();
      expect(await dotOn(page, 'asking')).toEqual({
        control: 'Replay Asking',
        step: 'Next: replay to pick a question',
      });
      expect(await focusHeld(page)).toBe(true);
    });
  }

  test('Replay brings the starter and the file back, with focus on the first question', async ({ page }) => {
    await open(page, '/moments');
    await suggestion(page, suggestions[1]).click();
    await page.keyboard.press('Enter');
    await replay(page, 'asking', 'Asking').click();
    await expect(suggestion(page, suggestions[0])).toBeFocused();
    await expect(log(page, 'asking')).toHaveCount(0);
    await expect(scene(page, 'asking').getByRole('list', { name: 'Attached files' })).toContainText(sampleFile);
  });

  test('“Working…” holds for 1200ms, then the answer lands whole', async ({ page }) => {
    await asAVisitor(page);
    await page.clock.install();
    await open(page, '/moments');
    await stopTheClock(page);
    await suggestion(page, suggestions[0]).click();
    await page.keyboard.press('Enter');
    await expect(log(page, 'asking').getByText('Working…')).toBeVisible();
    await expect(scene(page, 'asking').getByRole('button', { name: 'Stop responding' })).toBeVisible();
    expect(await dotOn(page, 'asking')).toBeNull();
    await page.clock.runFor(1199);
    await expect(log(page, 'asking').getByText(askingAnswers[0])).toHaveCount(0);
    await page.clock.runFor(1);
    await expect(log(page, 'asking').getByText(askingAnswers[0])).toBeVisible();
    await expect(scene(page, 'asking').getByRole('button', { name: 'Stop responding' })).toHaveCount(0);
  });

  test('Stop during “Working…” leaves “Stopped”, with no spinner, and Replay', async ({ page }) => {
    await asAVisitor(page);
    await page.clock.install();
    await open(page, '/moments');
    await stopTheClock(page);
    await suggestion(page, suggestions[0]).click();
    await page.keyboard.press('Enter');
    await page.clock.runFor(600);
    await scene(page, 'asking').getByRole('button', { name: 'Stop responding' }).click();
    await expect(log(page, 'asking').getByText('Stopped', { exact: true })).toBeVisible();
    await expect(log(page, 'asking').locator('[data-slot="spinner"]')).toHaveCount(0);
    await expect(replay(page, 'asking', 'Asking')).toBeVisible();
    expect(await focusHeld(page)).toBe(true);
    await page.clock.runFor(5000);
    await expect(log(page, 'asking').getByText(askingAnswers[0])).toHaveCount(0);
  });

  test('typed text matches a question whatever its case, spaces or closing mark', async ({ page }) => {
    await open(page, '/moments');
    await field(page, 'asking').fill('did  we pay any supplier invoice twice');
    await page.keyboard.press('Enter');
    await expect(log(page, 'asking').getByText(askingAnswers[0], { exact: true })).toBeVisible();
  });

  test('anything else gets the scoped reply, and the dot goes to Replay', async ({ page }) => {
    await open(page, '/moments');
    await field(page, 'asking').fill('What did we spend on freight?');
    await page.keyboard.press('Enter');
    await expect(
      log(page, 'asking').getByText('This demo answers the three suggested questions. Replay to pick one.', {
        exact: true,
      }),
    ).toBeVisible();
    expect(await dotOn(page, 'asking')).toEqual({
      control: 'Replay Asking',
      step: 'Next: replay to pick a question',
    });
  });

  test('with the file removed, the question gets the no-file line', async ({ page }) => {
    await open(page, '/moments');
    await scene(page, 'asking')
      .getByRole('button', { name: `Remove ${sampleFile}` })
      .click();
    await suggestion(page, suggestions[0]).click();
    await page.keyboard.press('Enter');
    await expect(
      log(page, 'asking').getByText('There’s no file to read. Attach one with the paperclip.', { exact: true }),
    ).toBeVisible();
    await expect(log(page, 'asking').getByText(askingAnswers[0])).toHaveCount(0);
  });

  test('the paperclip attaches the sample: its badge runs for 1000ms, and Send waits', async ({ page }) => {
    await asAVisitor(page);
    await page.clock.install();
    await open(page, '/moments');
    await stopTheClock(page);
    const s = scene(page, 'asking');
    await s.getByRole('button', { name: `Remove ${sampleFile}` }).click();
    await suggestion(page, suggestions[0]).click();
    await s.getByRole('button', { name: 'Attach file' }).click();
    await expect(s.getByRole('progressbar', { name: `Uploading ${sampleFile}` })).toBeVisible();
    await expect(s.getByRole('button', { name: 'Send message' })).toBeDisabled();
    await page.clock.runFor(999);
    await expect(s.getByRole('button', { name: 'Send message' })).toBeDisabled();
    await page.clock.runFor(1);
    await expect(s.getByRole('progressbar')).toHaveCount(0);
    await expect(s.getByRole('button', { name: 'Send message' })).toBeEnabled();
    await s.getByRole('button', { name: 'Send message' }).click();
    await page.clock.runFor(1200);
    await expect(log(page, 'asking').getByText(askingAnswers[0], { exact: true })).toBeVisible();
  });
});

const thinkingRun = (page: Page) => scene(page, 'thinking').getByRole('button', { name: 'Run', exact: true });
const reasoningLine = (page: Page) =>
  scene(page, 'thinking').locator('[data-slot="agent-reasoning"] button[aria-expanded]');
const readsLine = (page: Page) =>
  scene(page, 'thinking').locator('[data-slot="tool-group"] button[aria-expanded]').first();

/** Thinking's settled turn, in order (build-brief.md §3.2), with both folds open. */
const thinkingParts = [
  'Thought for 1s',
  'Read the supplier invoices and payments for H1, matched each payment to its invoice, and looked for any invoice paid more than once.',
  'Read 2 of 3 files',
  'Read supplier_invoices_fy2026_h1.csv',
  'Read supplier_payments_fy2026_h1.csv',
  'Couldn’t read the columns in bank_export_kjp_2026-09.csv: it has no header row.',
  'I’ll take both payments as the payment file records them.',
  askingAnswers[0],
  'Recover the duplicate payment',
  'Ask where the reversal should go',
  'Propose the reversal of API-KUS-2607-00011',
  'Ask before sending Midwest Freight Logistics LLC a recovery request',
];

test.describe('Thinking', () => {
  test('its first frame: the question, its file, and Run with the dot', async ({ page }) => {
    await open(page, '/moments#thinking');
    await expect(log(page, 'thinking')).toContainText('Did we pay any supplier invoice twice?');
    await expect(log(page, 'thinking')).toContainText(sampleFile);
    expect(await dotOn(page, 'thinking')).toEqual({ control: 'Run', step: 'Next: run the agent' });
  });

  test('Run plays the whole turn: every part, in order, with its exact words', async ({ page }) => {
    await open(page, '/moments#thinking');
    await thinkingRun(page).click();
    await reasoningLine(page).click();
    await readsLine(page).click();
    const text = (await log(page, 'thinking').textContent())!;
    const at = thinkingParts.map((p) => text.indexOf(p));
    expect(
      at.filter((i) => i < 0),
      JSON.stringify(thinkingParts.filter((_, i) => at[i] < 0)),
    ).toEqual([]);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    for (const name of ['AgentBlock', 'AgentReasoning', 'Tool', 'AgentPlan']) {
      await expect(log(page, 'thinking').getByRole('link', { name: `${name} in Storybook` })).toHaveCount(1);
    }
  });

  test('each part arrives at its time, and the run ends at 4800ms', async ({ page }) => {
    await asAVisitor(page);
    await page.clock.install();
    await open(page, '/moments#thinking');
    await stopTheClock(page);
    const l = log(page, 'thinking');
    const stop = scene(page, 'thinking').getByRole('button', { name: 'Stop responding' });
    await thinkingRun(page).click();
    await expect(reasoningLine(page)).toHaveText(/Thinking/);
    await expect(stop).toBeVisible();
    const steps: [number, RegExp | string][] = [
      [1200, 'Reading supplier_invoices_fy2026_h1.csv'],
      [800, 'Reading supplier_payments_fy2026_h1.csv'],
      [800, 'Reading bank_export_kjp_2026-09.csv'],
      [600, 'Read 2 of 3 files'],
      [400, askingAnswers[0]],
      [400, 'Ask where the reversal should go'],
      [300, 'Propose the reversal of API-KUS-2607-00011'],
      [300, 'Ask before sending Midwest Freight Logistics LLC a recovery request'],
    ];
    for (const [wait, part] of steps) {
      await page.clock.runFor(wait - 1);
      await expect(l.getByText(part)).toHaveCount(0);
      await page.clock.runFor(1);
      await expect(l.getByText(part).first()).toBeVisible();
    }
    await expect(reasoningLine(page)).toHaveText('Thought for 1s');
    await expect(stop).toHaveCount(0);
  });

  test('under reduced motion, Run lands the settled turn at once, folded', async ({ page }) => {
    await asAVisitor(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.install();
    await open(page, '/moments#thinking');
    await stopTheClock(page);
    await thinkingRun(page).click();
    await expect(log(page, 'thinking').getByText(thinkingParts.at(-1)!)).toBeVisible();
    await expect(reasoningLine(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(readsLine(page)).toHaveAttribute('aria-expanded', 'false');
    expect(await dotOn(page, 'thinking')).toEqual({ control: 'Thought for 1s', step: 'Next: open the reasoning' });
  });

  test('the dot goes to the reasoning, then the reads, then Replay and Next show', async ({ page }) => {
    await open(page, '/moments#thinking');
    await thinkingRun(page).click();
    expect(await dotOn(page, 'thinking')).toEqual({ control: 'Thought for 1s', step: 'Next: open the reasoning' });
    await reasoningLine(page).click();
    expect(await dotOn(page, 'thinking')).toEqual({ control: 'Read 2 of 3 files', step: 'Next: open the reads' });
    await expect(replay(page, 'thinking', 'Thinking')).toHaveCount(0);
    await readsLine(page).click();
    expect(await dotOn(page, 'thinking')).toBeNull();
    await expect(replay(page, 'thinking', 'Thinking')).toBeVisible();
    await expect(footer(page, 'thinking').getByRole('button', { name: 'Next: Showing' })).toBeVisible();
  });

  test('if the reads are opened first, the dot goes to the reasoning', async ({ page }) => {
    await open(page, '/moments#thinking');
    await thinkingRun(page).click();
    await readsLine(page).click();
    expect(await dotOn(page, 'thinking')).toEqual({ control: 'Thought for 1s', step: 'Next: open the reasoning' });
  });

  test('a stop at 2400ms keeps what arrived, stops the read, and reads “stopped”', async ({ page }) => {
    await asAVisitor(page);
    await page.clock.install();
    await open(page, '/moments#thinking');
    await stopTheClock(page);
    await thinkingRun(page).click();
    await page.clock.runFor(2400);
    await scene(page, 'thinking').getByRole('button', { name: 'Stop responding' }).click();
    const l = log(page, 'thinking');
    await expect(l.getByText('Stopped reading supplier_payments_fy2026_h1.csv').first()).toBeVisible();
    await expect(l.locator('[data-slot="agent-block"]').getByText('stopped', { exact: true })).toBeVisible();
    await expect(l.locator('[data-slot="tool-group"]')).toHaveAttribute('data-status', 'stopped');
    await expect(replay(page, 'thinking', 'Thinking')).toBeVisible();
    await page.clock.runFor(5000);
    await expect(l.getByText('Reading bank_export_kjp_2026-09.csv')).toHaveCount(0);
    await expect(l.getByText(askingAnswers[0])).toHaveCount(0);
    await readsLine(page).click();
    await expect(l.getByText('Read supplier_invoices_fy2026_h1.csv')).toBeVisible();
  });

  test('back on Thinking after a second away, the run is where its clock is', async ({ page }) => {
    await asAVisitor(page);
    await page.clock.install();
    await open(page, '/moments#thinking');
    await stopTheClock(page);
    await thinkingRun(page).click();
    await page.clock.runFor(500);
    await tab(page, 'Asking').click();
    await page.clock.runFor(1000);
    await tab(page, 'Thinking').click();
    await expect(reasoningLine(page)).toHaveText('Thought for 1s');
    await expect(log(page, 'thinking').getByText('Reading supplier_invoices_fy2026_h1.csv').first()).toBeVisible();
  });

  test('typed text gets the scoped reply', async ({ page }) => {
    await open(page, '/moments#thinking');
    await field(page, 'thinking').fill('Who approved it?');
    await page.keyboard.press('Enter');
    await expect(
      log(page, 'thinking').getByText('This demo answers one question. Replay to see it again.', { exact: true }),
    ).toBeVisible();
  });
});

const showing = (page: Page) => scene(page, 'showing');
const mark = (page: Page, n: 1 | 2) => showing(page).getByRole('button', { name: new RegExp(`^Source ${n}: `) });
const tree = (page: Page) => showing(page).locator('[data-slot="lineage-tree"]');
const caret = (page: Page, name: string) => tree(page).getByRole('button', { name: `Expand ${name}` });
const kasaneData = JSON.parse(readFileSync(fileURLToPath(new URL('../data/kasane.json', import.meta.url)), 'utf8')) as {
  duplicatePayment: { pairs: { payment: string; entry: string }[]; entries: string[] };
};
const pairs = kasaneData.duplicatePayment.pairs;
const overpaid = 'Overpaid $48,216.40';

test.describe('Showing', () => {
  test('its first frame: the cited answer, the folded tree and the sources, with the dot on mark 1', async ({
    page,
  }) => {
    await open(page, '/moments#showing');
    const l = log(page, 'showing');
    await expect(l).toContainText('Yes. Invoice MFL-58821 was entered twice');
    await expect(mark(page, 1)).toHaveAccessibleName('Source 1: supplier_invoices_fy2026_h1.csv');
    await expect(mark(page, 2)).toHaveAccessibleName('Source 2: supplier_payments_fy2026_h1.csv');
    // Folded: the root alone, with no status on it.
    await expect(tree(page).getByRole('listitem')).toHaveCount(1);
    await expect(caret(page, overpaid)).toBeVisible();
    await expect(l).toContainText('Invoices after September: the supplier file covers H1.');
    await expect(l).toContainText('bank_export_kjp_2026-09.csv: it has no header row.');
    expect(await dotOn(page, 'showing')).toEqual({
      control: 'Source 1: supplier_invoices_fy2026_h1.csv',
      step: 'Next: open the source',
    });
    for (const name of ['InlineCitation', 'LineageTree', 'Sources', 'AttachmentRow']) {
      await expect(l.getByRole('link', { name: `${name} in Storybook` })).toHaveCount(1);
    }
  });

  test('the tree pairs each payment with the entry kasane.json says it settles', async ({ page }) => {
    await open(page, '/moments#showing');
    await caret(page, overpaid).click();
    for (const { payment } of pairs) await caret(page, payment).click();
    for (const { payment, entry } of pairs) {
      // The payment's own row, then its own list: not an ancestor's, which holds both.
      const children = tree(page).locator(`li:has(> div > button[aria-label="Collapse ${payment}"]) > ul`);
      await expect(children.getByRole('button', { name: new RegExp(`^${entry}`) })).toHaveCount(1);
    }
  });

  test.describe('a copy of the answer', () => {
    test.use({ permissions: ['clipboard-read', 'clipboard-write'] });
    test('leaves out the marks’ numbers', async ({ page }) => {
      await open(page, '/moments#showing');
      await showing(page)
        .getByRole('log')
        .locator('p')
        .first()
        .evaluate((p) => {
          const range = document.createRange();
          range.selectNodeContents(p);
          getSelection()!.removeAllRanges();
          getSelection()!.addRange(range);
        });
      await page.keyboard.press('ControlOrMeta+c');
      const copied = await page.evaluate(() => navigator.clipboard.readText());
      // The marks' own spaces may come along (decisions.md, check 1); their numbers may not.
      const plain = copied
        .replace(/\s+/g, ' ')
        .replace(/ ([,.])/g, '$1')
        .trim();
      expect(plain).toBe('Yes. Invoice MFL-58821 was entered twice and paid twice, $48,216.40 each time.');
    });
  });

  test('the dot follows the four acts down to the entry, then Replay and Next show', async ({ page }) => {
    await open(page, '/moments#showing');
    await mark(page, 1).click();
    await expect(page.getByRole('dialog')).toContainText('API-KUS-2607-00007 and API-KUS-2607-00011');
    expect(await dotOn(page, 'showing')).toEqual({ control: `Expand ${overpaid}`, step: 'Next: trace the amount' });
    // Escape closes the popover back to its mark.
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(mark(page, 1)).toBeFocused();
    await caret(page, overpaid).click();
    expect(await dotOn(page, 'showing')).toEqual({
      control: `Expand ${pairs[1].payment}`,
      step: 'Next: open the second payment',
    });
    await expect(footer(page, 'showing').getByRole('button')).toHaveCount(0);
    await caret(page, pairs[1].payment).click();
    const entry = tree(page).getByRole('button', { name: new RegExp(`^${pairs[1].entry}`) });
    expect((await dotOn(page, 'showing'))?.step).toBe('Next: select the entry');
    expect((await dotOn(page, 'showing'))?.control).toMatch(new RegExp(`^${pairs[1].entry}`));
    await entry.click();
    await expect(entry).toHaveAttribute('aria-current', 'true');
    expect(await dotOn(page, 'showing')).toBeNull();
    await expect(replay(page, 'showing', 'Showing')).toBeVisible();
    await expect(footer(page, 'showing').getByRole('button', { name: 'Next: Waiting' })).toBeVisible();
  });

  test('out of order, the dot goes to the first step still undone', async ({ page }) => {
    await open(page, '/moments#showing');
    await caret(page, overpaid).click();
    expect((await dotOn(page, 'showing'))?.step).toBe('Next: open the source');
    await mark(page, 1).click();
    await page.keyboard.press('Escape');
    expect(await dotOn(page, 'showing')).toEqual({
      control: `Expand ${pairs[1].payment}`,
      step: 'Next: open the second payment',
    });
  });

  test('Replay folds the tree, clears the entry and puts focus on mark 1', async ({ page }) => {
    await open(page, '/moments#showing');
    await caret(page, overpaid).click();
    await caret(page, pairs[1].payment).click();
    await tree(page)
      .getByRole('button', { name: new RegExp(`^${pairs[1].entry}`) })
      .click();
    await replay(page, 'showing', 'Showing').click();
    await expect(mark(page, 1)).toBeFocused();
    await expect(tree(page).getByRole('listitem')).toHaveCount(1);
    await expect(tree(page).locator('[aria-current]')).toHaveCount(0);
  });

  test('typed text gets the scoped reply', async ({ page }) => {
    await open(page, '/moments#showing');
    await field(page, 'showing').fill('And the third invoice?');
    await page.keyboard.press('Enter');
    await expect(
      log(page, 'showing').getByText('This demo answers one question. Replay to see it again.', { exact: true }),
    ).toBeVisible();
  });
});

const waiting = (page: Page) => scene(page, 'waiting');
const blocks = (page: Page) => log(page, 'waiting').locator('[data-slot="agent-block"]');
const option = (page: Page, name: string) =>
  waiting(page)
    .locator('[data-slot="question"]')
    .getByRole('button', { name: new RegExp(`^${name}`) });

/** Each answer, its label, its line and the proposal's period (build-brief.md §3.4). */
const waitingAnswers = [
  ['Post it in October', 'AI · Answered', 'Answered by you: Post it in October.', '2026-10'],
  ['Reopen September', 'AI · Answered', 'Answered by you: Reopen September.', '2026-09'],
  ['Skip', 'AI · Skipped', 'Skipped by you. I’ll post it in October.', '2026-10'],
  ['Choose for me', 'AI · Decided', 'I chose October: September’s close stays as signed off.', '2026-10'],
] as const;

/** The proposal's "What changes" line (owner, 2026-11-29), as Confirmation says it. */
const whatChanges = (page: Page) => waiting(page).locator('[data-slot="proposal-entry"] dl');

/** Answers, then waits for the proposal: in an automated browser it lands at once. */
async function toProposal(page: Page, answer = 'Post it in October') {
  await option(page, answer).click();
  await expect(waiting(page).getByRole('button', { name: 'Post entry' })).toBeVisible();
}

test.describe('Waiting', () => {
  test('its first frame: the question waits, with the dot on it as a whole', async ({ page }) => {
    await open(page, '/moments#waiting');
    await expect(blocks(page).first()).toContainText('AI · Awaiting your answer');
    await expect(blocks(page).first()).toContainText(
      'I found the duplicate: MFL-58821 was paid twice, $48,216.40 each time.',
    );
    await expect(blocks(page).first()).toContainText('September is closed. Where should the reversal go?');
    await expect(blocks(page).first()).toContainText('The open period. September’s close stays as it is.');
    await expect(blocks(page).first()).toContainText('The correction stays inside H1. September’s close is redone.');
    for (const name of ['Post it in October', 'Reopen September', 'Skip', 'Choose for me'])
      await expect(option(page, name)).toBeEnabled();
    const dot = waiting(page).locator('[data-slot="nudge-dot"]');
    await expect(dot).toHaveCount(1);
    // On the question, not inside an option.
    expect(await dot.evaluate((el) => el.closest('button'))).toBeNull();
    await expect(option(page, 'Post it in October')).toHaveAccessibleDescription(/Next: answer the agent/);
  });

  for (const [answer, label, line, period] of waitingAnswers) {
    test(`“${answer}”: ${label}, its line, and a proposal for ${period}`, async ({ page }) => {
      await open(page, '/moments#waiting');
      await toProposal(page, answer);
      await expect(blocks(page).first()).toContainText(label);
      await expect(blocks(page).first().getByText(line, { exact: true })).toBeFocused();
      await expect(waiting(page).locator('[data-slot="proposal-entry"]')).toContainText(`period ${period}`);
      await expect(whatChanges(page)).toHaveText(
        `What changesPost entry adds this entry to the ledger, in period ${period}.`,
      );
    });
  }

  test('“Working…” for 1000ms, then the proposal, with the dot on its actions', async ({ page }) => {
    await asAVisitor(page);
    await page.clock.install();
    await open(page, '/moments#waiting');
    await stopTheClock(page);
    await option(page, 'Post it in October').click();
    await expect(log(page, 'waiting').getByText('Working…')).toBeVisible();
    await page.clock.runFor(999);
    await expect(waiting(page).getByRole('button', { name: 'Post entry' })).toHaveCount(0);
    await page.clock.runFor(1);
    await expect(waiting(page).getByRole('button', { name: 'Post entry' })).toBeVisible();
    expect(await dotOn(page, 'waiting')).toEqual({ control: 'Don’t post', step: 'Next: review the entry' });
  });

  for (const [press, label, meta] of [
    ['Post entry', 'AI · Posted', 'posted by you'],
    ['Don’t post', 'AI · Not posted', 'declined by you'],
  ] as const) {
    test(`${press}: “${label}”, “${meta}”, focus on the entry, then the request`, async ({ page }) => {
      await open(page, '/moments#waiting');
      await toProposal(page);
      await waiting(page).getByRole('button', { name: press }).click();
      await expect(blocks(page).nth(1)).toContainText(label);
      await expect(blocks(page).nth(1)).toContainText(meta);
      await expect(waiting(page).locator('[data-proposal-actions]')).toHaveCount(0);
      // What posting would change is said while it waits, not once it's decided.
      await expect(whatChanges(page)).toHaveCount(0);
      await expect(waiting(page).locator('[data-slot="proposal-entry"]')).toBeFocused();
      await expect(blocks(page).nth(2)).toContainText('AI · Awaiting confirmation');
      expect(await dotOn(page, 'waiting')).toEqual({ control: 'Don’t send', step: 'Next: decide on the request' });
    });
  }

  test('Edit entry: focus on Period, an empty memo keeps the form open, Done goes back to Edit entry', async ({
    page,
  }) => {
    await open(page, '/moments#waiting');
    await toProposal(page);
    await waiting(page).getByRole('button', { name: 'Edit entry' }).click();
    const memo = waiting(page).getByRole('textbox', { name: 'Memo' });
    const period = waiting(page).getByRole('textbox', { name: 'Period' });
    await expect(period).toBeFocused();
    await memo.fill('');
    await waiting(page).getByRole('button', { name: 'Done' }).click();
    await expect(waiting(page).getByText('Enter a memo.')).toBeVisible();
    await expect(memo).toBeFocused();
    await memo.fill('Reverse MFL-58821');
    await period.fill('2026-11');
    await waiting(page).getByRole('button', { name: 'Done' }).click();
    await expect(waiting(page).getByRole('button', { name: 'Edit entry' })).toBeFocused();
    await expect(waiting(page).locator('[data-slot="proposal-entry"]')).toContainText('period 2026-11');
    await expect(whatChanges(page)).toContainText('in period 2026-11.');
  });

  for (const [press, label, line] of [
    ['Send request', 'AI · Sent', 'Sent once, by you. The next send asks again.'],
    ['Don’t send', 'AI · Not sent', 'Not sent. The request stays here.'],
  ] as const) {
    test(`${press}: “${label}”, its line, and “Next: Recording”`, async ({ page }) => {
      await open(page, '/moments#waiting');
      await toProposal(page);
      await waiting(page).getByRole('button', { name: 'Post entry' }).click();
      await expect(blocks(page).nth(2)).toContainText('Send a recovery request to Midwest Freight Logistics LLC?');
      await expect(blocks(page).nth(2)).toContainText('Nothing in the books. One email goes out.');
      await expect(blocks(page).nth(2)).toContainText('Midwest Freight Logistics LLC, by email. No one else.');
      await waiting(page).getByRole('button', { name: press }).click();
      await expect(blocks(page).nth(2)).toContainText(label);
      await expect(blocks(page).nth(2).getByText(line, { exact: true })).toBeFocused();
      await expect(footer(page, 'waiting').getByRole('button', { name: 'Next: Recording' })).toBeVisible();
      expect(await dotOn(page, 'waiting')).toBeNull();
    });
  }

  test('typed text never answers the wait: no reply, and the question stays open', async ({ page }) => {
    await open(page, '/moments#waiting');
    await field(page, 'waiting').fill('Post it in October');
    await page.keyboard.press('Enter');
    await expect(log(page, 'waiting')).toContainText('You:Post it in October');
    await expect(blocks(page)).toHaveCount(1);
    await expect(blocks(page).first()).toContainText('AI · Awaiting your answer');
    await expect(option(page, 'Post it in October')).toBeEnabled();
  });

  test('by keyboard, each new turn is the next Tab stop, and the thread shows it', async ({ page }) => {
    await open(page, '/moments#waiting');
    const inView = (selector: string) =>
      waiting(page).evaluate((el, sel) => {
        const box = el
          .querySelector('[role="log"]')!
          .closest('[data-slot="message-scroller"], [data-slot="chat-thread"]')!;
        const view = (box.querySelector('[data-slot="message-scroller-viewport"]') ?? box).getBoundingClientRect();
        const target = document.activeElement!.closest(sel) ?? document.activeElement!;
        const t = target.getBoundingClientRect();
        return t.top >= view.top - 1 && t.bottom <= view.bottom + 1;
      }, selector);
    await option(page, 'Post it in October').focus();
    await page.keyboard.press('Enter');
    await expect(waiting(page).getByRole('button', { name: 'Post entry' })).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(waiting(page).getByRole('button', { name: 'Don’t post' })).toBeFocused();
    expect(await inView('button')).toBe(true);
    await waiting(page).getByRole('button', { name: 'Post entry' }).focus();
    await page.keyboard.press('Enter');
    // Post's buttons are gone: focus is on the outcome, never dropped on the page.
    await expect(waiting(page).locator('[data-slot="proposal-entry"]')).toBeFocused();
    await expect(waiting(page).getByRole('button', { name: 'Send request' })).toBeVisible();
    await page.keyboard.press('Tab');
    // The next stop is in the request's turn: its tag, then its buttons.
    expect(
      await page.evaluate(() => document.activeElement?.closest('[data-slot="agent-block"]')?.textContent ?? ''),
    ).toContain('Send a recovery request');
    expect(await inView('a, button')).toBe(true);
  });
});

const recording = (page: Page) => scene(page, 'recording');
const runRows = (page: Page) => recording(page).locator('[data-slot="run-log-row"]');
const said = (page: Page) => recording(page).locator('p[role="status"]');
const postRow = (page: Page) => runRows(page).filter({ hasText: 'post reversal MFL-58821' });

/** Recording's four rows, untimed, as the brief gives them (build-brief.md §3.5). */
const recordingRows = [
  ['passed', 'read supplier_invoices_fy2026_h1.csv', '0.8s'],
  ['passed', 'read supplier_payments_fy2026_h1.csv', '0.8s'],
  ['failed', 'read bank_export_kjp_2026-09.csv', '0.6s'],
  ['agent-proposed', 'propose reversal MFL-58821', '1.2s'],
] as const;

test.describe('Recording', () => {
  test('its first frame: the waiting proposal, the four rows, and the dot on the failed one', async ({ page }) => {
    await open(page, '/moments#recording');
    const l = log(page, 'recording');
    await expect(l).toContainText('AI · Awaiting review');
    await expect(recording(page).locator('[data-slot="proposal-entry"]')).toContainText('period 2026-10');
    await expect(runRows(page)).toHaveCount(4);
    for (const [i, [status, name, duration]] of recordingRows.entries()) {
      const row = runRows(page).nth(i);
      await expect(row.locator(`[data-status="${status}"]`).first()).toBeAttached();
      await expect(row.locator('[data-slot="truncated-text"]')).toHaveText(name);
      await expect(row).toContainText(duration);
    }
    expect(await dotOn(page, 'recording')).toMatchObject({ step: 'Next: open the failed step' });
    await expect(failedStep(page)).toHaveAccessibleDescription(/Next: open the failed step/);
    for (const name of ['AgentBlock', 'RunLogRow', 'StatusBadge']) {
      await expect(l.getByRole('link', { name: `${name} in Storybook` })).toHaveCount(1);
    }
  });

  test('the failed row opens in place to its exact detail, and the dot goes to Post entry', async ({ page }) => {
    await open(page, '/moments#recording');
    await failedStep(page).click();
    await expect(failedStep(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(failedStep(page)).toBeFocused();
    await expect(recording(page).locator('[data-slot="run-log-detail"]')).toContainText(
      'Couldn’t read the columns in bank_export_kjp_2026-09.csv: it has no header row.',
    );
    expect(await dotOn(page, 'recording')).toEqual({ control: 'Post entry', step: 'Next: post the entry' });
  });

  test('Post: the new row runs, then passes at 1000ms with its check drawn, and says so once', async ({ page }) => {
    await asAVisitor(page);
    await page.clock.install();
    await open(page, '/moments#recording');
    await stopTheClock(page);
    await recording(page).getByRole('button', { name: 'Post entry' }).click();
    const l = log(page, 'recording');
    await expect(l).toContainText('AI · Posted');
    await expect(l).toContainText('posted by you');
    await expect(recording(page).locator('[data-slot="proposal-entry"]')).toBeFocused();
    // It mounts running: a row mounted passed would never draw its check (decisions.md, check 7).
    await expect(postRow(page).locator('[data-status="running"]').first()).toBeAttached();
    const row = await postRow(page).elementHandle();
    await expect(said(page)).toHaveText('');
    await page.clock.runFor(999);
    await expect(postRow(page).locator('[data-status="running"]').first()).toBeAttached();
    await page.clock.runFor(1);
    await expect(postRow(page).locator('[data-status="passed"]').first()).toBeAttached();
    await expect(postRow(page)).toContainText('1.0s');
    await expect(postRow(page).locator('[data-ticked]')).toHaveCount(1);
    // The same row, updated in place: its key is stable.
    expect(await row!.evaluate((el) => el.isConnected)).toBe(true);
    await expect(said(page)).toHaveText('Posted. Run log updated.');
    await expect(footer(page, 'recording').getByRole('button', { name: 'Start again: Asking' })).toBeVisible();
    // Held, then emptied, so it isn't read twice.
    await page.clock.runFor(7000);
    await expect(said(page)).toHaveText('');
  });

  test('under reduced motion, Post lands the row passed, and the mark swaps without being drawn', async ({ page }) => {
    await asAVisitor(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page, '/moments#recording');
    await recording(page).getByRole('button', { name: 'Post entry' }).click();
    await expect(postRow(page).locator('[data-status="passed"]').first()).toBeAttached();
    await expect(postRow(page).locator('[data-ticked]')).toHaveCount(0);
    await expect(said(page)).toHaveText('Posted. Run log updated.');
  });

  test('Don’t post: a skipped row, “declined by you”, said once', async ({ page }) => {
    await page.clock.install();
    await open(page, '/moments#recording');
    await stopTheClock(page);
    await decline(page);
    const l = log(page, 'recording');
    await expect(l).toContainText('AI · Not posted');
    await expect(l).toContainText('declined by you');
    await expect(postRow(page).locator('[data-status="skipped"]').first()).toBeAttached();
    await expect(said(page)).toHaveText('Not posted. Run log updated.');
    await expect(footer(page, 'recording').getByRole('button', { name: 'Start again: Asking' })).toBeVisible();
    expect(await dotOn(page, 'recording')).toBeNull();
    await page.clock.runFor(7000);
    await expect(said(page)).toHaveText('');
  });

  test('at 375px every cut row is a Tab stop that opens in place to its whole name', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await open(page, '/moments#recording');
    // Measured 2026-11-29: at 375px all four names are cut (build-brief.md §3.5).
    const cut = await runRows(page).evaluateAll((rows) =>
      rows
        .map((row, i) => {
          const t = row.querySelector<HTMLElement>('[data-slot="truncated-text"]')!;
          return t.scrollWidth > t.clientWidth ? i : -1;
        })
        .filter((i) => i >= 0),
    );
    expect(cut).toEqual([0, 1, 2, 3]);
    for (const i of cut) {
      const control = runRows(page).nth(i).locator('button[aria-expanded]');
      await expect(control).toHaveAttribute('tabindex', '0');
      await control.click();
      await expect(control).toHaveAttribute('aria-expanded', 'true');
      await expect(runRows(page).nth(i).locator('[data-slot="run-log-detail"]')).toContainText(recordingRows[i][1]);
    }
    // The dot marks the failed row only, whatever else is a control.
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-hydrated', 'true');
    expect(await recording(page).locator('[data-slot="nudge-dot"]').count()).toBe(1);
    await expect(failedStep(page)).toHaveAttribute('data-nudge-target', '');
  });

  test('typed text gets the scoped reply', async ({ page }) => {
    await open(page, '/moments#recording');
    await field(page, 'recording').fill('Who approved it?');
    await page.keyboard.press('Enter');
    await expect(
      log(page, 'recording').getByText('This demo answers one question. Replay to see it again.', { exact: true }),
    ).toBeVisible();
  });
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the five first frames are in order, each under its h2, with no bar and no dot', async ({ page }) => {
    await page.goto('/moments');
    await expect(page.getByRole('heading', { level: 2 })).toHaveText(moments.map(([, title]) => title));
    for (const [i, [id, title, line]] of moments.entries()) {
      const section = page.locator('[role="tabpanel"]').nth(i);
      await expect(section.getByRole('heading', { level: 2 })).toHaveText(title);
      await expect(section.getByRole('heading', { level: 2 })).toBeVisible();
      await expect(section.getByText(line, { exact: true })).toBeVisible();
      await expect(scene(page, id).locator('[data-slot="scene-frame"]')).toBeVisible();
    }
    await expect(page.locator('[data-slot="moments-strip"]')).toBeHidden();
    await expect(page.locator('[data-slot="nudge-dot"]')).toHaveCount(0);
    // Each first frame, as the scenes open on.
    await expect(scene(page, 'asking')).toContainText('Did we pay any supplier invoice twice?');
    await expect(scene(page, 'thinking').getByRole('button', { name: 'Run', exact: true })).toBeVisible();
    await expect(scene(page, 'showing')).toContainText('was entered twice');
    await expect(scene(page, 'waiting')).toContainText('September is closed. Where should the reversal go?');
    await expect(scene(page, 'recording')).toContainText('propose reversal MFL-58821');
  });
});
