import { readFileSync } from 'node:fs';

import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, type Page, test } from '@playwright/test';

import { componentPages, routes } from './routes';

/** Page-level checks every route must pass (docs/site.md §11). The 5b checks are in quality.spec.ts. */

// WCAG 2.2 AA, every level up to it. No rule is disabled: an exception needs
// the owner's approval and a written reason.
const wcagTags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const widths = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'phone', width: 390, height: 844 },
];

for (const route of routes) {
  test.describe(route, () => {
    test('is light, English, and titled', async ({ page }) => {
      await page.goto(route);
      const html = page.locator('html');
      await expect(html).toHaveAttribute('data-theme', 'light');
      await expect(html).toHaveAttribute('lang', 'en');
      await expect(page).toHaveTitle(/\S/);
    });

    test('has one h1, headings in order, and the landmarks', async ({ page }) => {
      await page.goto(route);
      await expect(page.locator('h1')).toHaveCount(1);
      const levels = await page
        .locator('h1, h2, h3, h4, h5, h6')
        .evaluateAll((els) => els.map((el) => Number(el.tagName[1])));
      levels.forEach((level, i) => {
        if (i > 0) expect(level, `heading ${i} skips a level`).toBeLessThanOrEqual(levels[i - 1] + 1);
      });
      await expect(page.locator('header')).toHaveCount(1);
      await expect(page.locator('main')).toHaveCount(1);
      await expect(page.locator('footer')).toHaveCount(1);
      // Every nav has a name, from aria-label or from visible text it points at (aria-labelledby).
      for (const nav of await page.locator('nav').all()) await expect(nav).toHaveAccessibleName(/\S/);
    });

    test('the skip link is the first focusable element and lands on main', async ({ page }) => {
      await page.goto(route);
      await page.keyboard.press('Tab');
      const skip = page.getByRole('link', { name: 'Skip to content' });
      await expect(skip).toBeFocused();
      await expect(skip).toBeInViewport();
      await page.keyboard.press('Enter');
      await expect(page.locator('main')).toBeFocused();
    });

    test('content is in the HTML before JavaScript runs, and the HTML is this page’s own', async ({
      page,
      request,
    }) => {
      const body = await (await request.get(route)).text();
      expect(body).toMatch(/<h1[\s>]/);
      // A host that answers with another route's HTML makes React hydrate over the
      // wrong markup, and the page renders twice with no error.
      const served = body.match(/<title>([^<]*)<\/title>/)?.[1];
      await page.goto(route);
      await expect(page).toHaveTitle(served ?? '');
      await expect(page.locator('a[href="#main"]')).toHaveCount(1);
    });

    test('does not scroll sideways at 320px (1.4.10)', async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 800 });
      await page.goto(route);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBe(0);
    });

    // Twice: the page as it arrives, and hydrated. Hydration starts after the
    // first paint (src/lib/defer-hydration.ts), so the prerendered page is what
    // a reader has until then, and all a visitor without JavaScript ever gets.
    // Blocking the scripts holds it there; a long CodeView with no tab stop
    // showed up only in this state (2026-10-29).
    for (const { name, width, height } of widths) {
      test(`has no axe violations at WCAG 2.2 AA, ${name}, before hydration`, async ({ page }) => {
        await page.route(/\.js$/, (r) => r.abort());
        await page.setViewportSize({ width, height });
        await page.goto(route);
        await expect(page.locator('html')).not.toHaveAttribute('data-hydrated');
        const { violations } = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
        expect(violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);
      });

      test(`has no axe violations at WCAG 2.2 AA, ${name}, hydrated`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await page.goto(route);
        await expect(page.locator('html')).toHaveAttribute('data-hydrated', 'true');
        const { violations } = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
        expect(violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);
      });
    }
  });
}

test.describe('negative figures', () => {
  // §8.6. One text node at a time: the page's whole textContent runs a label
  // into its figure ("fewer yen-¥41,415,809"), and the letter before the hyphen
  // hides it. Code is left out: a command's flag or a CSS value is not a figure.
  const textNodes = (page: Page) =>
    page.evaluate(() => {
      const nodes: string[] = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        if (walker.currentNode.parentElement?.closest('pre, code, script, style')) continue;
        nodes.push(walker.currentNode.textContent ?? '');
      }
      return nodes;
    });

  for (const route of routes)
    test(`${route}: no figure is signed with a hyphen`, async ({ page }) => {
      await page.goto(route);
      expect((await textNodes(page)).filter((text) => /(?:^|[\s(])-[¥$€£\d]/.test(text))).toEqual([]);
    });

  // The test above passes on a page with no negatives, so one has to be seen.
  test('the typography page shows one, with the minus', async ({ page }) => {
    await page.goto('/foundations/typography');
    expect(await textNodes(page)).toContain('−¥41,415,809');
  });
});

test.describe('a path with no page', () => {
  test('answers 404 with the 404 page, rendered once', async ({ page, request }) => {
    const response = await request.get('/no-such-page');
    expect(response.status()).toBe(404);
    expect(await response.text()).toContain('Page not found');
    await page.goto('/no-such-page');
    await expect(page.locator('html')).toHaveAttribute('data-hydrated', 'true');
    await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
    await expect(page.locator('a[href="#main"]')).toHaveCount(1);
    // Owner copy, 2026-10-28: why, and one way on, to the grid the hero's button opens.
    const main = page.locator('#main');
    await expect(main.getByText('The link may be out of date, or the page may have moved.')).toBeVisible();
    await expect(main.getByRole('link')).toHaveCount(1);
    await expect(main.getByRole('link', { name: 'Browse components' })).toHaveAttribute('href', '/#components');
  });
});

test.describe('getting started', () => {
  test('shows the README’s own commands', async ({ page }) => {
    await page.goto('/getting-started');
    await expect(page.getByText('pnpm dlx shadcn@latest add https://tabularui.com/r/all.json')).toBeVisible();
    // Registry only (owner, 2026-10-28): no npm route.
    await expect(page.getByText('pnpm add tabular-ui')).toHaveCount(0);
    await expect(page.getByText("@import './components/tabular-ui/tokens.css';")).toBeVisible();
  });
});

test.describe('component pages', () => {
  for (const route of componentPages) {
    // A pair whose two plates read the same shows no change at all. The lineage
    // pair shipped that way once: LineageTree expands everything when
    // defaultExpanded is omitted, so its "before" was already open.
    test(`${route}: the before and after plates differ`, async ({ page }) => {
      await page.goto(route);
      await expect(page.locator('html')).toHaveAttribute('data-hydrated', 'true');
      const plates = page.locator('#pair-title ~ figure [data-theme="dark"]');
      await expect(plates).toHaveCount(2);
      const [before, after] = await plates.allInnerTexts();
      expect(before).not.toBe(after);
    });

    // Owner, 2026-10-28: a press never changes a plate. (Play does, since 2026-11-15:
    // tests/playback.spec.ts.) Run log row's "before" could be
    // pressed open, and then it read the same as its "after". A plate with a
    // control is inert; the pairs below hold none, except Inline citation, whose
    // caption asks the reader to press the mark (src/specimens.tsx, PairParts).
    // Focus is the check, not an aria snapshot: Playwright's snapshot still lists
    // an inert plate's buttons, while Chromium drops them from the tree.
    test(`${route}: a press can't change a plate`, async ({ page }) => {
      await page.goto(route);
      await expect(page.locator('html')).toHaveAttribute('data-hydrated', 'true');
      const live = ['/components/attachment-row', '/components/status-badge', '/components/inline-citation'];
      const focusable = await page.locator('#pair-title ~ figure [data-theme="dark"]').evaluateAll(
        (plates) =>
          plates.flatMap((plate) =>
            [...plate.querySelectorAll<HTMLElement>('button, a[href], input, textarea, select, [tabindex]')].filter(
              (control) => {
                control.focus();
                return document.activeElement === control;
              },
            ),
          ).length,
      );
      if (route === '/components/inline-citation') expect(focusable).toBeGreaterThan(0);
      else expect(focusable).toBe(0);
      if (!live.includes(route)) {
        await expect(page.locator('#pair-title ~ figure [data-theme="dark"]:not([inert])')).toHaveCount(0);
      }
    });
  }

  // The before plate is the proposal waiting for a person, so it shows the three
  // buttons that are the component's point (owner, 2026-10-28). The after plate
  // is posted, with none.
  test('agent block: the waiting plate shows its three buttons', async ({ page }) => {
    await page.goto('/components/agent-block');
    const [before, after] = await page.locator('#pair-title ~ figure [data-theme="dark"]').all();
    for (const label of ['Post entry', 'Edit entry', 'Don’t post']) {
      await expect(before.locator('button', { hasText: label })).toBeVisible();
    }
    // What posting changes, said while it waits (owner, 2026-11-29). The posted plate has none.
    await expect(before.locator('[data-slot="proposal-entry"] dl').first()).toHaveText(
      'What changesPost entry adds this entry to the ledger, in period 2026-10.',
    );
    await expect(after.locator(':scope > div > div').first().locator('dl')).toHaveCount(0);
    // Its first cell is what it shows. The before state sits invisibly beside it, to hold
    // the plate's height while Play runs (tests/playback.spec.ts).
    await expect(after.locator(':scope > div > div').first().locator('button')).toHaveCount(0);
    await expect(after.locator('button:visible')).toHaveCount(0);
  });
});

test.describe('the component grid', () => {
  // On Home since 2026-10-26 (owner): the overview, reached from the hero.
  test('is on Home, reached from the hero', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#components').getByRole('heading', { level: 2 })).toHaveText('15 components');
    await expect(page.getByRole('link', { name: 'Browse components' })).toHaveAttribute('href', '/#components');
  });
});

test.describe('Components in the nav', () => {
  // Owner, 2026-10-27: Components opens the run at its first component, and
  // previous and next walk it. Vercel answers /components with a 307 there;
  // the test server serves files only, so the redirect is checked in vercel.json.
  // Kept 2026-10-28, with the list beside each component page.
  test('opens the first component, and /components redirects to it', async ({ page }) => {
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'Main' });
    await expect(nav.getByRole('link', { name: 'Components' })).toHaveAttribute('href', '/components/chat-starter');
    await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Components' })).toHaveAttribute(
      'href',
      '/components/chat-starter',
    );
    const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')) as {
      redirects: { source: string; destination: string; permanent: boolean }[];
    };
    for (const source of ['/components', '/components/']) {
      expect(vercel.redirects).toContainEqual({ source, destination: '/components/chat-starter', permanent: false });
    }
    await page.goto('/components/chat-starter');
    await expect(nav.getByRole('link', { name: 'Components' })).toHaveAttribute('aria-current', 'page');
  });

  // Owner, 2026-11-18: the system and Get started on the left, then GitHub,
  // Storybook and Figma on the right. Get started is a page of this site, so no arrow. The
  // footer's Guide keeps the nav's names, destinations and order.
  test('the system and Get started on the left, the other sites on the right, and the footer in the same order', async ({
    page,
  }) => {
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'Main' });
    const [left, right] = await nav.getByRole('list').all();
    await expect(left.getByRole('listitem')).toHaveText(['Components', 'Foundations', 'Vocabulary', 'Get started']);
    await expect(right.getByRole('listitem')).toHaveText([/^GitHub/, /^Storybook/, /^Figma/]);
    await expect(left.getByRole('link', { name: 'Get started' })).toHaveAttribute('href', '/getting-started');
    await expect(left.getByRole('link', { name: 'Get started' })).not.toContainText('↗');
    const guide = page.getByRole('contentinfo').getByRole('list', { name: 'Guide' });
    await expect(guide.getByRole('link')).toHaveText(['Components', 'Vocabulary', 'Get started']);
    for (const name of ['Components', 'Vocabulary', 'Get started']) {
      // One name, one place: the footer goes where the nav does.
      await expect(guide.getByRole('link', { name })).toHaveAttribute(
        'href',
        (await nav.getByRole('link', { name }).getAttribute('href'))!,
      );
    }
    await page.goto('/getting-started');
    await expect(left.getByRole('link', { name: 'Get started' })).toHaveAttribute('aria-current', 'page');
  });

  test('on a phone, the menu has the same links in the same order, and no demo', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-hydrated', 'true');
    await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Menu' }).click();
    await expect(page.getByRole('menuitem')).toHaveText([
      'Components',
      'Foundations',
      'Vocabulary',
      'Get started',
      /^GitHub/,
      /^Storybook/,
      /^Figma/,
    ]);
    for (const name of [/^GitHub/, /^Storybook/, /^Figma/]) {
      await expect(page.getByRole('menuitem', { name }).locator('svg[aria-hidden="true"]')).toHaveCount(1);
    }
  });

  // Owner, 2026-11-18: each link off the site leads with its mark, hidden from
  // assistive tech, so the link's name stays its label.
  test('each link to another site leads with a hidden icon', async ({ page }) => {
    await page.goto('/');
    const [, right] = await page.getByRole('navigation', { name: 'Main' }).getByRole('list').all();
    for (const link of await right.getByRole('link').all()) {
      const first = link.locator(':scope > *').first();
      await expect(first).toHaveJSProperty('tagName', 'svg');
      await expect(first).toHaveAttribute('aria-hidden', 'true');
    }
    await expect(right.getByRole('link', { name: /^GitHub/ })).toHaveAccessibleName('GitHub (opens in a new tab)');
  });

  // Real gestures, because a target attribute is a claim about what a click does.
  // The other site is stubbed: this is about the tab, not whether Storybook is up.
  test.describe('a link to another site opens a new tab and leaves this page where it was', () => {
    test.beforeEach(async ({ context }) => {
      await context.route(/^https:\/\/(storybook\.tabularui\.com|github\.com|www\.figma\.com)\//, (route) =>
        route.fulfill({ contentType: 'text/html', body: '<title>Elsewhere</title>' }),
      );
    });

    test('from the bar, by click', async ({ context, page }) => {
      await page.goto('/getting-started');
      await expect(page.locator('html')).toHaveAttribute('data-hydrated', 'true');
      const opened = context.waitForEvent('page');
      await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'GitHub' }).click();
      await expect(await opened).toHaveURL('https://github.com/pascochen/tabular-ui');
      await expect(page).toHaveURL('/getting-started');
    });

    for (const [gesture, act] of [
      ['click', (item: Locator) => item.click()],
      ['Enter', (item: Locator) => item.press('Enter')],
    ] as const) {
      test(`from the phone menu, by ${gesture}`, async ({ context, page }) => {
        await page.setViewportSize({ width: 390, height: 800 });
        await page.goto('/getting-started');
        await expect(page.locator('html')).toHaveAttribute('data-hydrated', 'true');
        await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Menu' }).click();
        const item = page.getByRole('menuitem', { name: 'Storybook' });
        await item.focus();
        const opened = context.waitForEvent('page');
        await act(item);
        await expect(await opened).toHaveURL('https://storybook.tabularui.com/');
        await expect(page).toHaveURL('/getting-started');
      });
    }

    test('a page of this site stays in this tab', async ({ context, page }) => {
      await page.goto('/getting-started');
      await expect(page.locator('html')).toHaveAttribute('data-hydrated', 'true');
      await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Vocabulary' }).click();
      await expect(page).toHaveURL('/vocabulary');
      expect(context.pages()).toHaveLength(1);
    });
  });

  // At 1024px, where the bar first shows its links, everything sits inside its
  // border. At 768px, where they first showed until 2026-11-07, Instrument Sans's
  // labels ran 30px over, so the Menu holds them until 1024px.
  test('fits the page at 1024px', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 800 });
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-hydrated', 'true');
    const nav = page.getByRole('navigation', { name: 'Main' });
    const box = (await nav.boundingBox())!;
    const right = await nav.evaluate((el) =>
      Math.max(...[...el.querySelectorAll('*')].map((child) => child.getBoundingClientRect().right)),
    );
    // Inside the 1px border and the 16px padding, not just the page.
    expect(right).toBeLessThanOrEqual(box.x + box.width - 17);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1024);
  });

  test('at 768px, the links are in the Menu', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 800 });
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'Main' });
    await expect(nav.getByRole('button', { name: 'Menu' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Foundations' })).toBeHidden();
  });
});

test.describe('a component page', () => {
  // Owner, 2026-10-27: the menu's label counts what it holds, and the open menu
  // checks the page you're on, on the selection ground, with aria-current.
  // Below 1024px only, where the list beside the page doesn't fit (2026-10-28).
  test('below 1024px, the menu counts the components and marks the page you’re on', async ({ page }) => {
    await page.setViewportSize({ width: 1023, height: 800 });
    await page.goto('/components/agent-plan');
    await expect(page.getByRole('navigation', { name: `All ${componentPages.length} components` })).toBeHidden();
    await expect(page.locator('html')).toHaveAttribute('data-hydrated', 'true');
    await page.getByRole('button', { name: `All ${componentPages.length} components` }).click();
    const items = page.getByRole('menuitem');
    await expect(items).toHaveCount(componentPages.length);
    const current = page.locator('[role="menuitem"][aria-current="page"]');
    await expect(current).toHaveCount(1);
    await expect(current).toHaveText('Agent plan');
    await expect(current).toHaveAttribute('href', '/components/agent-plan');
    await expect(current.locator('svg')).toHaveCount(1);
    await expect(items.filter({ hasText: 'Agent block' }).locator('svg')).toHaveCount(0);
    // Every title starts at the same x, checked or not.
    const starts = await items.evaluateAll((els) =>
      els.map((el) => {
        const range = document.createRange();
        range.selectNodeContents(el.lastChild!);
        return range.getBoundingClientRect().left;
      }),
    );
    expect(new Set(starts).size).toBe(1);
  });

  // Owner, 2026-10-28 (variant A of the component-menu review): from 1024px every
  // built component is listed beside the page, and the list stays in view as the
  // page scrolls. The page you're on is ink, semibold, with a 2px ink rule and
  // aria-current.
  test('from 1024px, lists every component beside the page, and the list stays in view', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto('/components/agent-plan');
    const list = page.getByRole('navigation', { name: `All ${componentPages.length} components` });
    await expect(list).toBeVisible();
    await expect(page.getByRole('button', { name: `All ${componentPages.length} components` })).toBeHidden();
    const links = list.getByRole('list').getByRole('link');
    await expect(links).toHaveCount(componentPages.length);
    const current = list.locator('[aria-current="page"]');
    await expect(current).toHaveCount(1);
    await expect(current).toHaveText('Agent plan');
    await expect(current).toHaveCSS('border-left-width', '2px');
    await expect(current).toHaveCSS('font-weight', '600');
    await expect(list.getByRole('link', { name: /by moment/ })).toHaveCount(0);

    // Beside the reading column, not above it.
    const box = async (l: typeof list) => (await l.boundingBox())!;
    const title = page.getByRole('heading', { level: 1 });
    expect((await box(list)).x + (await box(list)).width).toBeLessThan((await box(title)).x);

    // Scrolled to the install command, the list is still in view, 24px from the top.
    await page.getByRole('heading', { name: 'Install' }).scrollIntoViewIfNeeded();
    // 200px, not 400 (2026-11-24): with a fourth Foundations link the footer is a row taller,
    // and 400 reached the end of the list's column, where a sticky list rightly leaves.
    await page.evaluate(() => window.scrollBy(0, 200));
    await expect.poll(async () => Math.round((await box(list)).y)).toBe(24);

    // At 1440px, wide enough for both, the reading column keeps its 1040px.
    await page.setViewportSize({ width: 1440, height: 900 });
    const column = list.locator('xpath=following-sibling::div[1]');
    await expect.poll(async () => Math.round((await box(column)).width)).toBe(1040);
  });

  // Owner, 2026-11-02: the list starts where every other page's content starts,
  // with the spare width to the right. Centred in the rail, it sat 73px in.
  for (const width of [1440, 1920]) {
    test(`at ${width}px, the component list starts on the same left edge as Foundations`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/foundations/color');
      const edge = (await page.getByRole('heading', { level: 1 }).boundingBox())!.x;
      await page.goto('/components/chat-starter');
      const list = page.getByRole('navigation', { name: `All ${componentPages.length} components` });
      expect((await list.boundingBox())!.x).toBe(edge);
    });
  }

  // Decision first (owner, 2026-10-27): when to use it and when not, before the
  // pair, and the README's own example under the install command.
  for (const route of componentPages) {
    test(`${route}: says when to use it and when not, then shows its usage`, async ({ page }) => {
      await page.goto(route);
      const use = page.getByRole('list', { name: 'Use it when', exact: true });
      const avoid = page.getByRole('list', { name: 'Don’t use it when', exact: true });
      await expect(use.getByRole('listitem')).toHaveCount(2);
      await expect(avoid.getByRole('listitem')).toHaveCount(2);
      // The lists come before the pair.
      const top = (l: typeof use) => l.evaluate((el) => el.getBoundingClientRect().top);
      const pairTop = await page.locator('#pair-title ~ figure').evaluate((el) => el.getBoundingClientRect().top);
      expect(await top(use)).toBeLessThan(pairTop);
      const usage = page.locator('pre').last();
      // Imports come from the folders the registry writes, never from the npm package.
      await expect(usage).toContainText("from '@/components/tabular-ui/");
      await expect(usage).not.toContainText("from 'tabular-ui'");
      // Each name is imported once. Chat starter's first import line listed
      // ChatComposerHandle twice: its generic matched the JSX-tag pattern.
      const imported = (await usage.innerText())
        .split('\n')
        .filter((line) => line.startsWith('import {'))
        .flatMap((line) => line.replace(/^import \{ | \} from .*$/g, '').split(', '))
        .map((name) => name.replace(/^type /, ''));
      expect(imported.length).toBe(new Set(imported).size);
    });
  }

  // Owner, 2026-10-27: each principle sits on the pages of the components
  // that carry it, with its check. A component that carries none shows nothing.
  test('shows the principles it carries, with their checks', async ({ page }) => {
    await page.goto('/components/agent-block');
    const rules = page.getByRole('region', { name: 'The rules it follows' });
    await expect(rules.getByRole('listitem')).toHaveCount(2);
    await expect(rules).toContainText('An agent stops before anything that posts to the ledger.');
    await expect(rules).toContainText('Check: Nothing reaches the books until a person presses Post.');
    await expect(rules.getByRole('link', { name: 'All 3 principles' })).toHaveAttribute('href', '/principles');

    await page.goto('/components/lineage-tree');
    await expect(page.getByRole('region', { name: 'The rule it follows' }).getByRole('listitem')).toHaveCount(1);

    await page.goto('/components/chat-starter');
    await expect(page.getByRole('heading', { name: /rules? it follows/ })).toHaveCount(0);
  });

  test('reads its usage from the component’s README', async ({ page }) => {
    await page.goto('/components/run-log-row');
    const readme = readFileSync(
      new URL('../../../packages/ui/src/components/product/RunLogRow/README.md', import.meta.url),
      'utf8',
    );
    const example = readme
      .match(/```tsx\n([\s\S]*?)```/)![1]
      .trim()
      .split('\n')[0];
    await expect(page.locator('pre').last()).toContainText(example);
    await expect(page.locator('pre').last()).toContainText(
      "import { RunLogRow } from '@/components/tabular-ui/components/product/RunLogRow';",
    );
  });
});

test.describe('the wordmark', () => {
  // It's a brand mark, used unchanged (CLAUDE.md, "Brand assets"). As a ghost
  // button it took the button's hover overlay, a grey wash over the mark
  // (owner, 2026-10-26). Hover now paints nothing.
  test('paints nothing over the mark on hover', async ({ page }) => {
    await page.goto('/');
    const home = page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Tabular UI' });
    await home.hover();
    const painted = await home.evaluate((el) => {
      const after = getComputedStyle(el, '::after');
      return {
        background: getComputedStyle(el).backgroundColor,
        after: after.content === 'none' ? 'none' : after.backgroundColor,
        image: getComputedStyle(el.querySelector('img')!).opacity,
      };
    });
    expect(painted).toEqual({ background: 'rgba(0, 0, 0, 0)', after: 'none', image: '1' });
  });
});

test.describe('the five moments', () => {
  // build-brief.md §7, "Retiring apps/demo" (owner, 2026-11-28): the demo's actions
  // lead to /moments, on this site, in the same tab. Nothing links to the old demo.
  test('the closing band and the footer lead to /moments in the same tab, and the nav has none', async ({
    page,
    request,
  }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-hydrated', 'true');
    await expect(page.getByRole('navigation', { name: 'Main' })).not.toContainText('Moments');
    const action = page
      .locator('section[aria-labelledby="closing-title"]')
      .getByRole('link', { name: 'See the five moments', exact: true });
    await expect(action).toHaveAttribute('href', '/moments');
    await expect(action).not.toHaveAttribute('target', /.*/);
    const footer = page
      .getByRole('contentinfo')
      .getByRole('list', { name: 'Live' })
      .getByRole('link', { name: 'Moments' });
    await expect(footer).toHaveAttribute('href', '/moments');
    await expect(footer).not.toHaveAttribute('target', /.*/);
    for (const route of routes)
      expect(await (await request.get(route)).text(), route).not.toContain('demo.tabularui.com');
  });

  // The conversational agent demo (owner, 2026-12-16): the hero's primary action and the
  // footer's Live column open it in a new tab, with the ↗ every external link carries.
  test('the hero and the footer open the conversational agent demo in a new tab', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-hydrated', 'true');
    const hero = page
      .locator('section[aria-labelledby="hero-title"]')
      .getByRole('link', { name: 'Try the demo (opens in a new tab)', exact: true });
    const footer = page
      .getByRole('contentinfo')
      .getByRole('list', { name: 'Live' })
      .getByRole('link', { name: 'Demo (opens in a new tab)', exact: true });
    for (const link of [hero, footer]) {
      await expect(link).toHaveAttribute('href', 'https://conversationalagent.app/');
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', 'noreferrer');
    }
  });

  // Links already shared still land (brick 42): demo.tabularui.com points at this project since
  // 2026-11-29, and every path on it redirects permanently (308) to /moments. Checked live with curl.
  // The root needs its own rule: on Vercel `/:path*` matched every deep path but not `/`, which
  // served this site's home with a 200.
  test('vercel.json sends every path on the old demo host to /moments, permanently', () => {
    const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')) as {
      redirects: { source: string; has?: { type: string; value: string }[]; destination: string; permanent: boolean }[];
    };
    const rules = config.redirects.filter((r) =>
      r.has?.some((h) => h.type === 'host' && h.value === 'demo.tabularui.com'),
    );
    expect(rules).toEqual(
      ['/', '/:path*'].map((source) => ({
        source,
        has: [{ type: 'host', value: 'demo.tabularui.com' }],
        destination: 'https://tabularui.com/moments',
        permanent: true,
      })),
    );
  });

  // The band names /moments in its own words: the page's line and the site's Kasane sentence (owner, 2026-11-29).
  test('is what the closing band describes', async ({ page }) => {
    await page.goto('/');
    const band = page.locator('section[aria-labelledby="closing-title"]');
    await expect(band.getByRole('heading', { level: 2 })).toHaveText('One agent run, in five moments');
    await expect(band.getByRole('paragraph')).toHaveText(
      'Kasane is a fictional printer maker. Each moment waits for you.',
    );
  });
});

test.describe('the Color page’s ramps', () => {
  // The page shows the eleven steps every ramp shares (owner, 2026-10-27).
  // Ledger's extra step, 925, the dark raised surface, stays in the palette,
  // theme.css and the spec, but not on this showcase page: on a shared
  // 12-column grid it had also pushed ledger's 950 out of line.
  test('line up step by step, and leave ledger-925 off the page', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/foundations/color');
    const ramps = page.locator('#ramps-title').locator('xpath=ancestor::section[1]');
    const x = (ramp: string, step: string) =>
      ramps
        .locator('li', { has: page.locator('p', { hasText: new RegExp(`^${ramp}`, 'i') }) })
        .locator('li', { has: page.locator(`code:text-is("${step}")`) })
        .first()
        .evaluate((el) => Math.round(el.getBoundingClientRect().left));
    for (const step of ['50', '500', '900', '950']) expect(await x('ledger', step)).toBe(await x('ivy', step));
    await expect(page.locator('main')).not.toContainText('925');
    // The ramp's name is capitalised; its note in brackets is not.
    // (getByText reads the DOM, not the rendered case, so check the computed style.)
    await expect(ramps.getByText('(the neutral)')).toHaveCSS('text-transform', 'none');
  });
});

test.describe('the Foundations pages', () => {
  // Owner, 2026-10-27 (option A of a navigation critique): the section's three
  // pages at reading size, then the page's title. The links had sat under the
  // lead at 13px beside a 64px title, and most visitors missed them. Owner,
  // 2026-11-02: no visible "Foundations" label above them; the nav keeps the name.
  for (const [route, current] of [
    ['/foundations/color', 'Color'],
    ['/foundations/typography', 'Typography'],
    ['/foundations/density', 'Density'],
    ['/foundations/motion', 'Motion'],
  ] as const) {
    test(`${route}: its pages come before the title, at 16px, with no section label`, async ({ page }) => {
      await page.goto(route);
      const nav = page.getByRole('navigation', { name: 'Foundations' });
      await expect(nav.getByRole('link')).toHaveText(['Color', 'Typography', 'Density', 'Motion']);
      await expect(nav.getByRole('link', { name: current })).toHaveAttribute('aria-current', 'page');
      await expect(nav.locator('[aria-current]')).toHaveCount(1);
      for (const link of await nav.getByRole('link').all()) {
        await expect(link).toHaveCSS('font-size', '16px');
        expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(36);
      }
      const top = async (l: ReturnType<typeof page.locator>) => (await l.boundingBox())!.y;
      const h1 = page.getByRole('heading', { level: 1 });
      await expect(h1).toHaveText(current);
      await expect(page.locator('main').getByText('Foundations', { exact: true })).toHaveCount(0);
      expect(await top(nav)).toBeLessThan(await top(h1));
    });
  }

  // D12: the look of the library's bordered tab, on real links. Twice, because
  // a reader has the prerendered page until hydration, and a visitor without
  // JavaScript never gets anything else. A TabsTrigger would pass the hydrated
  // run and do nothing in the other.
  for (const state of ['before hydration', 'hydrated'] as const) {
    test.describe(`its links, ${state}`, () => {
      for (const [route, current, target, targetRoute] of [
        ['/foundations/color', 'Color', 'Typography', '/foundations/typography'],
        ['/foundations/typography', 'Typography', 'Density', '/foundations/density'],
        ['/foundations/density', 'Density', 'Motion', '/foundations/motion'],
        ['/foundations/motion', 'Motion', 'Color', '/foundations/color'],
      ] as const) {
        const open = async (page: Page) => {
          if (state === 'before hydration') await page.route(/\.js$/, (r) => r.abort());
          await page.goto(route);
          const html = page.locator('html');
          if (state === 'before hydration') await expect(html).not.toHaveAttribute('data-hydrated');
          else await expect(html).toHaveAttribute('data-hydrated', 'true');
          return page.getByRole('navigation', { name: 'Foundations' });
        };
        const token = (page: Page, name: string) =>
          page.evaluate((n) => {
            // Resolved through a real element, so the value compares with computed styles.
            const probe = document.body.appendChild(document.createElement('div'));
            probe.style.color = `var(${n})`;
            const color = getComputedStyle(probe).color;
            probe.remove();
            return color;
          }, name);

        test(`${route}: every one is an <a> with an href, and goes to its page`, async ({ page }) => {
          const nav = await open(page);
          const tags = await nav.getByRole('link').evaluateAll((els) => els.map((el) => el.tagName));
          expect(tags).toEqual(['A', 'A', 'A', 'A']);
          await expect(nav.locator('button, [role="tab"], [role="tablist"]')).toHaveCount(0);
          await nav.getByRole('link', { name: target }).click();
          await expect(page).toHaveURL(targetRoute);
          await expect(page.getByRole('heading', { level: 1 })).toHaveText(target);
        });

        test(`${route}: the current page alone is ink, in one rectangle around the links`, async ({ page }) => {
          const nav = await open(page);
          const fill = await token(page, '--color-fill-interactive');
          const on = await token(page, '--color-on-interactive');
          const border = await token(page, '--color-border');
          for (const link of await nav.getByRole('link').all()) {
            const isCurrent = (await link.textContent()) === current;
            await expect(link).toHaveCSS('background-color', isCurrent ? fill : 'rgba(0, 0, 0, 0)');
            if (isCurrent) await expect(link).toHaveCSS('color', on);
            await expect(link).toHaveCSS('font-weight', '600');
            await expect(link).toHaveCSS('border-left-color', 'rgba(0, 0, 0, 0)');
          }
          const list = nav.getByRole('list');
          const frame = await list.evaluate((el) => {
            const s = getComputedStyle(el, '::before');
            return { top: s.borderTopWidth, bottom: s.borderBottomWidth, color: s.borderTopColor };
          });
          expect(frame).toEqual({ top: '1px', bottom: '1px', color: border });

          const boxes = await nav.getByRole('link').evaluateAll((els) =>
            els.map((el) => {
              const { left, right, bottom, height } = el.getBoundingClientRect();
              return { left, right, bottom, height };
            }),
          );
          // Neighbours touch, with no line between them.
          for (let i = 1; i < boxes.length; i++) expect(boxes[i].left).toBe(boxes[i - 1].right);
          // The strip is one control tall, and the links reach its edges.
          const strip = (await list.boundingBox())!;
          expect(strip.height).toBe(36);
          expect(strip.x + strip.width).toBe(boxes[boxes.length - 1].right);
          for (const box of boxes) {
            expect(box.height).toBe(36);
            expect(box.bottom).toBe(strip.y + strip.height);
          }
        });

        test(`${route}: the ring is inset, paper on ink on the current page`, async ({ page }) => {
          const nav = await open(page);
          const ring = await token(page, '--color-ring');
          const on = await token(page, '--color-on-interactive');
          const links = await nav.getByRole('link').all();
          await links[0].focus();
          // focus() from script doesn't match :focus-visible, so step with the keyboard.
          await page.keyboard.press('Shift+Tab');
          for (const link of links) {
            await page.keyboard.press('Tab');
            await expect(link).toBeFocused();
            await expect(link).toHaveCSS('outline-style', 'solid');
            await expect(link).toHaveCSS('outline-width', '2px');
            await expect(link).toHaveCSS('outline-offset', '-3px');
            await expect(link).toHaveCSS('outline-color', (await link.textContent()) === current ? on : ring);
          }
        });

        test(`${route}: in forced colours, the current page keeps a mark other than its fill`, async ({ page }) => {
          const nav = await open(page);
          await page.emulateMedia({ forcedColors: 'active' });
          for (const link of await nav.getByRole('link').all()) {
            const isCurrent = (await link.textContent()) === current;
            await expect(link).toHaveCSS('text-decoration-line', isCurrent ? 'underline' : 'none');
            await expect(link).toHaveCSS('border-top-style', 'solid');
          }
          const frame = await nav.getByRole('list').evaluate((el) => getComputedStyle(el, '::before').borderTopStyle);
          expect(frame).toBe('solid');
          await expect(nav.locator('[aria-current="page"]')).toHaveCSS('text-decoration-thickness', '2px');
        });
      }
    });
  }

  test('/foundations redirects to Color', async () => {
    // Vercel answers it with a 307; the test server serves files only.
    const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')) as {
      redirects: { source: string; destination: string; permanent: boolean }[];
    };
    // Both spellings: Vercel matches a redirect's source exactly, so on the
    // preview /foundations/ still answered 404 with only /foundations listed.
    for (const source of ['/foundations', '/foundations/']) {
      expect(vercel.redirects).toContainEqual({ source, destination: '/foundations/color', permanent: false });
    }
  });
});

test.describe('the jump index', () => {
  // Owner, 2026-10-27: each moment's name labels its group, as the footer's
  // column titles do. Only the components are links.
  test('labels each moment in words, and links only the components', async ({ page }) => {
    await page.goto('/');
    const index = page.getByRole('navigation', { name: 'Components by moment' });
    for (const moment of ['Asking', 'Thinking', 'Showing', 'Waiting', 'Recording']) {
      await expect(index.getByRole('link', { name: moment, exact: true })).toHaveCount(0);
      await expect(index.getByRole('list', { name: moment, exact: true })).toBeVisible();
    }
    await expect(index.getByRole('list', { name: 'Asking', exact: true }).getByRole('link')).toHaveText([
      'Chat starter',
      'Chat composer',
      'Chat thread',
    ]);
  });
});

test.describe('the footer', () => {
  // Owner, 2026-10-27: four link columns beside the brand, About in place of the
  // closing line, and Principles out of the footer (it keeps its page).
  test('has Guide, Foundations, Live and About, and no closing line', async ({ page }) => {
    await page.goto('/');
    const footer = page.getByRole('contentinfo');
    await expect(footer).toContainText('Components for agent-written, human-verified work.');
    const column = (name: string) => footer.getByRole('list', { name });
    await expect(column('Guide').getByRole('listitem')).toHaveText(['Components', 'Vocabulary', 'Get started']);
    await expect(column('Foundations').getByRole('listitem')).toHaveText(['Color', 'Typography', 'Density', 'Motion']);
    await expect(column('Live').getByRole('listitem')).toHaveText(['Moments', /^Demo/, /^Storybook/]);
    await expect(column('About').getByRole('listitem')).toHaveText([/^LinkedIn/, /^MIT license/, /^GitHub/]);
    const about = column('About');
    for (const [name, href] of [
      ['LinkedIn', 'https://www.linkedin.com/in/pascal-chenier/'],
      ['MIT license', 'https://github.com/pascochen/tabular-ui/blob/main/LICENSE'],
      ['GitHub', 'https://github.com/pascochen/tabular-ui'],
    ]) {
      await expect(about.getByRole('link', { name })).toHaveAttribute('href', href);
    }
    await expect(footer.getByRole('link', { name: 'Principles' })).toHaveCount(0);
    await expect(footer).not.toContainText('Open source under');
    await expect(footer.getByRole('link', { name: /Changelog/ })).toHaveCount(0);
    await expect(footer).not.toContainText(/v\d+\.\d+\.\d+/);
  });

  // Five across from lg; at tablet width the brand takes its own row above four
  // link columns, and a phone stacks them.
  for (const [width, columns, brandOwnRow] of [
    [1280, 5, false],
    [768, 4, true],
    [390, 1, true],
  ] as const) {
    test(`at ${width}px: ${columns} across`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      const footer = page.getByRole('contentinfo');
      const tops = await Promise.all(
        ['Guide', 'Foundations', 'Live', 'About'].map(async (name) =>
          Math.round((await footer.getByRole('list', { name }).boundingBox())!.y),
        ),
      );
      expect(new Set(tops).size).toBe(columns === 1 ? 4 : 1);
      // A column's title sits above its list, so the brand shares a row with the
      // columns when it starts above the first title's bottom.
      const brand = (await footer.getByRole('img', { name: 'Tabular UI' }).boundingBox())!;
      const title = (await footer.getByText('Guide', { exact: true }).boundingBox())!;
      expect(brand.y + brand.height <= title.y).toBe(brandOwnRow);
      const right = await footer.evaluate((el) =>
        Math.max(...[...el.querySelectorAll('*')].map((child) => child.getBoundingClientRect().right)),
      );
      expect(right).toBeLessThanOrEqual(width);
    });
  }
});

test.describe('standalone links', () => {
  // A link that stands alone (footer, jump index, section header) has no
  // underline at rest (owner, 2026-10-27). It rests at the secondary text
  // colour and on hover takes the underline and the primary ink (owner,
  // 2026-11-16: "the word takes the ink", docs/site.md §7, "Motion"). Until then
  // it rested at the body colour and hover changed no colour. A card's title is
  // a heading that links: it keeps its ink and only takes the underline. A link
  // inside a sentence is ink and always underlined. The nav's links are ghost
  // buttons, not standalone links.
  test('have no underline at rest, and take one on hover as the word takes the ink', async ({ page }) => {
    await page.goto('/getting-started');
    const inSentence = await page.locator('main p a[href*="storybook"]').evaluate((el) => {
      const s = getComputedStyle(el);
      return { color: s.color, line: s.textDecorationLine };
    });
    expect(inSentence.line).toBe('underline');
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-hydrated', 'true');
    // The two inks, read from elements that state them: the footer's column
    // heading is secondary, and the page's <h1> is primary.
    const colorOf = (selector: string) =>
      page
        .locator(selector)
        .first()
        .evaluate((el) => getComputedStyle(el).color);
    const secondary = await colorOf('footer p[id]');
    const primary = await colorOf('h1');
    expect(secondary).not.toBe(primary);
    const links = [
      { link: page.locator('#chat-starter').getByRole('link', { name: 'Chat starter' }), rest: primary },
      {
        link: page.locator('#components').getByRole('link', { name: 'All components in Storybook' }),
        rest: secondary,
      },
      {
        link: page.getByRole('navigation', { name: 'Components by moment' }).getByRole('link', { name: 'Agent plan' }),
        rest: secondary,
      },
      { link: page.getByRole('contentinfo').getByRole('link', { name: 'Vocabulary' }), rest: secondary },
    ];
    for (const { link, rest } of links) {
      const style = () =>
        link.evaluate((el) => {
          const s = getComputedStyle(el);
          return { color: s.color, line: s.textDecorationLine };
        });
      await page.mouse.move(0, 0);
      // Poll: the last link's ink may still be on its way back.
      await expect.poll(style).toEqual({ color: rest, line: 'none' });
      await link.hover();
      await expect.poll(style).toEqual({ color: primary, line: 'underline' });
    }
  });

  test('Home has no All / Built / To build filter', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#components').getByRole('tablist')).toHaveCount(0);
    await expect(page.locator('#components').getByRole('heading', { level: 4 })).toHaveCount(15);
  });
});
