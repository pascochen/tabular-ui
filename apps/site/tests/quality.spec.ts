import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { expect, test, type Page } from '@playwright/test';

import { deferHydration } from '../src/lib/defer-hydration';
import { canonicalUrl, siteOrigin, socialImage } from '../src/lib/meta';
import { componentPages, routes } from './routes';

/**
 * Step 5b's checks (docs/site.md §11 and §12): metadata, the sitemap, robots
 * and the social image, then the page-level accessibility checks the axe run
 * in pages.spec.ts doesn't cover, and the internal link check.
 */

const pagesOnly = routes.filter((route) => route !== '/404');

/**
 * Every redirect Vercel answers on this site's own host (vercel.json): the test server serves files
 * only. A rule with `has` answers only another host (the old demo's), so it is left out: its `/`
 * would otherwise send Home's links to /moments.
 */
const redirects = (
  JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')) as {
    redirects: { source: string; destination: string; has?: unknown[] }[];
  }
).redirects.filter((r) => !r.has);

async function open(page: Page, route: string) {
  await page.goto(route);
  await expect(page.locator('html')).toHaveAttribute('data-hydrated', 'true');
}

/**
 * D4: in forced colours, every plate and every site control or link with a
 * ground of its own keeps a border. Marks them first, while grounds still show.
 */
async function keepsVisibleEdges(page: Page) {
  const marked = await page.evaluate(() => {
    let n = 0;
    for (const el of document.querySelectorAll('[data-plate], button, a')) {
      const target = el.matches('[data-plate]') ? el.parentElement! : el;
      const bg = getComputedStyle(target).backgroundColor;
      const filled = !/rgba\(0, 0, 0, 0\)|transparent/.test(bg);
      const site = el.matches('[data-plate]') || !el.closest('[data-plate]');
      if (site && (el.matches('[data-plate]') || filled) && target.getClientRects().length > 0) {
        target.setAttribute('data-edge-check', '');
        n++;
      }
    }
    return n;
  });
  expect(marked).toBeGreaterThan(0);
  await page.emulateMedia({ forcedColors: 'active' });
  expect(await page.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(true);
  const edgeless = await page.locator('[data-edge-check]').evaluateAll((els) =>
    els
      .filter((el) => {
        const s = getComputedStyle(el);
        return !(['Top', 'Right', 'Bottom', 'Left'] as const).some(
          (side) =>
            s.getPropertyValue(`border-${side.toLowerCase()}-style`) !== 'none' &&
            parseFloat(s.getPropertyValue(`border-${side.toLowerCase()}-width`)) > 0,
        );
      })
      .map((el) => el.outerHTML.slice(0, 100)),
  );
  expect(edgeless).toEqual([]);
}

const meta = (page: Page, attr: 'name' | 'property', key: string) =>
  page.locator(`meta[${attr}="${key}"]`).getAttribute('content');

test.describe('metadata', () => {
  for (const route of pagesOnly) {
    test(`${route}: canonical URL, description and social tags`, async ({ page }) => {
      await page.goto(route);
      const canonical = page.locator('link[rel="canonical"]');
      await expect(canonical).toHaveCount(1);
      await expect(canonical).toHaveAttribute('href', canonicalUrl(route));
      // Long enough to say something, short enough not to be cut in a result.
      expect(await meta(page, 'name', 'description')).toMatch(/^.{40,160}$/);
      expect(await meta(page, 'property', 'og:url')).toBe(canonicalUrl(route));
      expect(await meta(page, 'property', 'og:title')).toBe(await page.title());
      expect(await meta(page, 'property', 'og:description')).toBe(await meta(page, 'name', 'description'));
      expect(await meta(page, 'property', 'og:image')).toBe(`${siteOrigin}${socialImage.path}`);
      expect(await meta(page, 'name', 'twitter:card')).toBe('summary_large_image');
    });
  }

  test('a page served with a trailing slash names the one without as canonical', async ({ page }) => {
    await page.goto('/principles/');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${siteOrigin}/principles`);
  });

  test('the 404 has no canonical URL or social tags, and asks not to be indexed', async ({ page }) => {
    await page.goto('/no-such-page');
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
    await expect(page.locator('meta[property^="og:"]')).toHaveCount(0);
    expect(await meta(page, 'name', 'robots')).toBe('noindex');
  });

  test('every page has its own title and description', async ({ page }) => {
    const titles = new Set<string>();
    const descriptions = new Set<string>();
    for (const route of pagesOnly) {
      await page.goto(route);
      titles.add(await page.title());
      descriptions.add((await meta(page, 'name', 'description'))!);
    }
    expect(titles.size).toBe(pagesOnly.length);
    expect(descriptions.size).toBe(pagesOnly.length);
  });

  test('Home’s description is the hero’s lead', async ({ page }) => {
    await page.goto('/');
    expect(await meta(page, 'name', 'description')).toBe(await page.locator('#hero-title + p').textContent());
  });
});

test.describe('sitemap, robots and the social image', () => {
  test('the sitemap lists every page once, at its canonical URL, and not the 404', async ({ request }) => {
    const response = await request.get('/sitemap.xml');
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('xml');
    const locs = [...(await response.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(locs.toSorted()).toEqual(pagesOnly.map(canonicalUrl).toSorted());
  });

  test('robots.txt allows everything and points at the sitemap', async ({ request }) => {
    const text = await (await request.get('/robots.txt')).text();
    expect(text).toMatch(/^User-agent: \*$/m);
    expect(text).toMatch(/^Allow: \/$/m);
    expect(text).toMatch(new RegExp(`^Sitemap: ${siteOrigin}/sitemap.xml$`, 'm'));
  });

  test('the social image is a 1200×630 PNG', async ({ request }) => {
    const response = await request.get(socialImage.path);
    expect(response.headers()['content-type']).toBe('image/png');
    const png = await response.body();
    // The IHDR chunk: width and height as 32-bit integers at bytes 16 and 20.
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([socialImage.width, socialImage.height]);
  });
});

test.describe('fonts', () => {
  // §12: preload only the faces the first screen uses, the sans body and the
  // serif heading. A preload whose URL isn't the one the stylesheet asks for
  // downloads the face twice; this checks each preloaded file is fetched once.
  test('the sans and the serif are preloaded, and each is fetched once', async ({ page }) => {
    const fetched: string[] = [];
    page.on('request', (r) => {
      if (r.url().endsWith('.woff2')) fetched.push(new URL(r.url()).pathname);
    });
    await open(page, '/');
    await page.waitForLoadState('networkidle');
    const preloads = await page
      .locator('link[rel="preload"][as="font"]')
      .evaluateAll((links) => links.map((l) => new URL((l as HTMLLinkElement).href).pathname));
    expect(preloads).toHaveLength(2);
    expect(preloads[0]).toMatch(/\/golos-text-latin-wght-normal-[\w-]+\.woff2$/);
    expect(preloads[1]).toMatch(/\/tabular-serif-500-[\w-]+\.woff2$/);
    for (const href of preloads)
      expect(
        fetched.filter((f) => f === href),
        href,
      ).toHaveLength(1);
  });

  // design-system.md §8.3 (2026-11-17): the library's headings are the sans,
  // and the site points --font-heading at the serif for its own. A specimen
  // shows the library as an app gets it, so a heading on a plate, a card's or
  // the hero's (data-plate) or a component page's pair (data-pair-plate), is
  // the sans. Home has card plates and the hero; Confirmation's page has a pair.
  test('the site’s headings are the serif, and a specimen’s are the sans', async ({ page }) => {
    for (const route of ['/', '/components/confirmation']) {
      await open(page, route);
      const headings = await page.locator('h1, h2, h3, h4, h5, h6').evaluateAll((els) =>
        els
          .filter((h) => h.getClientRects().length > 0 && h.textContent?.trim())
          .map((h) => ({
            specimen: h.closest('[data-plate], [data-pair-plate]') != null,
            family: getComputedStyle(h).fontFamily.split(',')[0].replace(/["']/g, ''),
            text: h.textContent!.trim().slice(0, 30),
          })),
      );
      const specimens = headings.filter((h) => h.specimen);
      const site = headings.filter((h) => !h.specimen);
      expect(specimens.length, `${route}: no specimen heading to check`).toBeGreaterThan(0);
      expect(
        specimens.filter((h) => h.family !== 'Golos Text Variable'),
        `${route}: a specimen heading not in the sans`,
      ).toEqual([]);
      // The Typography page's --font-heading card shows the library's sans on purpose; it isn't on these routes.
      expect(
        site.filter((h) => h.family !== 'Tabular Serif'),
        `${route}: a site heading not in the serif`,
      ).toEqual([]);
    }
  });

  // §12: the site's serif is the package's file cut to 600, 500 and 400 by
  // scripts/serif-trim.py. A page that asked for another weight, or text that
  // fell through to the package's own serif, would fetch another serif file
  // on load. Specimens play as they scroll in, so each page is scrolled first.
  // Every site heading is 500 since 2026-11-16 (§7), and every page has an
  // <h1>, so each fetches the 500, preloaded, once. The 600 is fetched at most
  // once, by MetricTile's figure, since the library's headings are the sans
  // (2026-11-17). The 400 waits for a citation.
  test('every page draws its serif from the two trimmed files alone', async ({ page }) => {
    const fetched: string[] = [];
    page.on('request', (r) => {
      if (r.url().endsWith('.woff2')) fetched.push(new URL(r.url()).pathname.split('/').pop()!);
    });
    for (const route of routes) {
      fetched.length = 0;
      await open(page, route);
      await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += 600) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 50));
        }
      });
      await page.waitForLoadState('networkidle');
      const serifs = fetched.filter((f) => /serif/.test(f));
      expect(
        serifs.filter((f) => /^tabular-serif-500-/.test(f)),
        route,
      ).toHaveLength(1);
      expect(serifs.filter((f) => /^tabular-serif-600-/.test(f)).length, route).toBeLessThanOrEqual(1);
      expect(
        serifs.filter((f) => !/^tabular-serif-(?:600|500)-/.test(f)),
        route,
      ).toEqual([]);
    }
  });

  // The 400 file exists for one place, Inline citation's popover number.
  test('the 400 serif loads when a citation opens, and the number is drawn in it', async ({ page }) => {
    await open(page, '/components/inline-citation');
    const fetched = page.waitForRequest((r) => /\/tabular-serif-400-[\w-]+\.woff2$/.test(r.url()));
    await page.locator('main button:not([inert] button)').filter({ hasText: /^1$/ }).first().click();
    await fetched;
    const number = page.getByRole('dialog').locator('h2 span').filter({ hasText: /^1$/ });
    await expect(number).toHaveCSS('font-weight', '400');
    await expect.poll(() => page.evaluate(() => document.fonts.check('400 16px "Tabular Serif"'))).toBe(true);
  });

  // The heading renders in the trimmed face, not a fallback, and the face kept
  // its optical sizes: the display cut at 60 is narrower than the text cut at 8
  // (docs/design-system.md §8.4).
  test('the hero heading renders in Tabular Serif, with its optical sizes', async ({ page }) => {
    await open(page, '/');
    await page.evaluate(() => document.fonts.ready);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    const { root } = await cdp.send('DOM.getDocument');
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#hero-title' });
    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
    expect(fonts.map((f) => f.familyName)).toEqual(['Tabular Serif']);
    const widths = await page.evaluate(() =>
      [8, 60].map((opsz) => {
        const span = document.createElement('span');
        span.textContent = 'Hamburgefonstiv';
        span.style.cssText = `font: 500 32px "Tabular Serif"; font-variation-settings: 'opsz' ${opsz}; position: absolute`;
        document.body.append(span);
        const width = span.getBoundingClientRect().width;
        span.remove();
        return width;
      }),
    );
    expect(widths[1]).toBeLessThan(widths[0] * 0.9);
  });

  // The trimmed files are generated and committed. They must come from the
  // serif the package installs now, and nobody edits them by hand: run
  // scripts/serif-trim.py when either check fails.
  test('the trimmed serif matches the installed package', () => {
    const fonts = new URL('../src/fonts/', import.meta.url);
    const manifest = JSON.parse(readFileSync(new URL('tabular-serif.json', fonts), 'utf8')) as {
      sourceSha256: string;
      sourceFile: string;
      files: Record<string, { sha256: string }>;
    };
    const hash = (url: URL) => createHash('sha256').update(readFileSync(url)).digest('hex');
    const source = new URL(
      `../../../packages/ui/node_modules/@fontsource-variable/source-serif-4/files/${manifest.sourceFile}`,
      import.meta.url,
    );
    expect(hash(source), 'the package serif changed: run scripts/serif-trim.py').toBe(manifest.sourceSha256);
    for (const [name, file] of Object.entries(manifest.files))
      expect(hash(new URL(name, fonts)), name).toBe(file.sha256);
  });
});

test.describe('hydration', () => {
  // §12: hydration starts after the page has painted. React Router's preloads
  // and its eager module script are replaced at build time by a loader
  // (src/lib/defer-hydration.ts), so no JavaScript competes with the CSS and
  // fonts the first paint needs.
  test('no page preloads modules or runs a module script on load', async ({ request }) => {
    for (const route of routes) {
      const html = await (await request.get(route)).text();
      expect(html, route).not.toContain('rel="modulepreload"');
      expect(html, route).not.toContain('<script type="module"');
      expect(html.match(/function hydrate\(\)/g), route).toHaveLength(1);
    }
  });

  test('every page fetches its scripts only after it has loaded, then hydrates', async ({ page }) => {
    for (const route of routes) {
      await open(page, route);
      const { loaded, firstScript } = await page.evaluate(() => {
        const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
        const scripts = performance
          .getEntriesByType('resource')
          .filter((r) => new URL(r.name).pathname.endsWith('.js'))
          .map((r) => r.startTime);
        return { loaded: navigation.loadEventStart, firstScript: Math.min(...scripts) };
      });
      expect(loaded, route).toBeGreaterThan(0);
      expect(firstScript, route).toBeGreaterThanOrEqual(loaded);
    }
  });

  // The transform throws on markup it doesn't know, so a React Router upgrade
  // that changes it fails the build instead of shipping a page that never
  // hydrates.
  test('the transform refuses markup it does not recognise', () => {
    const page = (body: string) => `<html><head></head><body>${body}</body></html>`;
    const boot = '<script type="module" async="">window.__reactRouterRouteModules = {};</script>';
    expect(() => deferHydration(page(''))).toThrow(/found 0/);
    expect(() => deferHydration(page(boot + boot))).toThrow(/found 2/);
    expect(() => deferHydration(page('<script type="module">import "/a.js";</script>'))).toThrow(/RouteModules/);
    const deferred = deferHydration(page('<link rel="modulepreload" href="/a.js"/>' + boot));
    expect(deferred).not.toContain('modulepreload');
    expect(deferred).toContain(String.raw`s.textContent="window.__reactRouterRouteModules = {};"`);
    expect(deferHydration(page(boot.replace('{}', '"</script>"')))).not.toMatch(/"<\/script>"/);
  });
});

test.describe('navigation', () => {
  // §11 asked for focus to move to the new page's <h1> after a client-side
  // route change. The site has none: every link is a plain <a>, so each one
  // loads a whole document, and the browser resets focus and announces the new
  // title itself. React Router's <Link> renders data-discover; none may appear.
  for (const route of routes) {
    test(`${route}: no client-side links`, async ({ page }) => {
      await page.goto(route);
      await expect(page.locator('a[data-discover]')).toHaveCount(0);
    });
  }

  test('following a link loads a new document', async ({ page }) => {
    await open(page, '/');
    await page.evaluate(() => ((window as { marker?: number }).marker = 1));
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Vocabulary' }).click();
    await expect(page).toHaveURL(/\/vocabulary$/);
    expect(await page.evaluate(() => (window as { marker?: number }).marker)).toBeUndefined();
  });
});

test.describe('links', () => {
  // Every internal link and its fragment resolve: a page the build has (or a
  // redirect Vercel answers) and an element with that id on it.
  test('every internal link goes to a page that exists, and every # to an element on it', async ({ page }) => {
    const targets = new Map<string, Set<string>>();
    for (const route of routes) {
      await page.goto(route);
      for (const href of await page.locator('a[href]').evaluateAll((as) => as.map((a) => a.getAttribute('href')!))) {
        if (/^[a-z]+:/.test(href)) continue;
        const url = new URL(href, `http://site${route}`);
        const path = url.pathname;
        if (!targets.has(path)) targets.set(path, new Set());
        if (url.hash) targets.get(path)!.add(url.hash.slice(1));
      }
    }
    for (const [path, ids] of targets) {
      const redirect = redirects.find((r) => r.source === path);
      const target = redirect ? new URL(redirect.destination, 'http://site') : null;
      const resolved = target ? target.pathname : path;
      if (target?.hash) ids.add(target.hash.slice(1));
      const response = await page.goto(resolved);
      expect(response?.status(), `${path} → ${resolved}`).toBe(200);
      for (const id of ids) await expect(page.locator(`[id="${id}"]`), `${resolved}#${id}`).toHaveCount(1);
    }
  });

  // §11: no two links share a name but go to different places, and ↗ marks
  // exactly the links to another site, hidden from assistive technology.
  //
  // One exception, approved by the owner on 2026-10-27 (after PR #31): on
  // Home, a built component's name in the jump index goes to its card
  // (`/#agent-plan`), and the same name as the card's title goes to its page. Both lead to the same
  // component, the jump index's label ("Components by moment") gives the first
  // its context (2.4.4), and the card it lands on holds the second.
  const jumpToCard = (route: string, name: string, hrefs: string[]) =>
    route === '/' &&
    hrefs.length === 2 &&
    hrefs.some((h) => h.endsWith(`/#${slug(name)}`)) &&
    hrefs.some((h) => h.endsWith(`/components/${slug(name)}`));
  const slug = (name: string) => name.toLowerCase().replace(/\s+/g, '-');
  for (const route of routes) {
    test(`${route}: one name, one destination; ↗ and a new tab on every external link and no other`, async ({
      page,
    }) => {
      await page.goto(route);
      const links = await page.locator('a[href]').evaluateAll((as) =>
        as
          .filter((a) => a.getClientRects().length > 0 || a.closest('[role="menu"]'))
          .map((a) => {
            const hidden = [...a.querySelectorAll('[aria-hidden="true"]')].map((el) => el.textContent ?? '');
            let name = a.getAttribute('aria-label') ?? a.textContent ?? '';
            for (const h of hidden) name = name.replace(h, '');
            const img = a.querySelector('img');
            if (!name.trim() && img) name = img.alt;
            return {
              name: name.replace(/\s+/g, ' ').trim(),
              href: new URL(a.getAttribute('href')!, location.href).href.replace(/\/$/, ''),
              external: new URL(a.getAttribute('href')!, location.href).origin !== location.origin,
              arrow: hidden.some((h) => h.includes('↗')),
              newTab: (a as HTMLAnchorElement).target === '_blank' && (a as HTMLAnchorElement).rel === 'noreferrer',
              saysSo: a.textContent?.includes('(opens in a new tab)') ?? false,
            };
          }),
      );
      const byName = new Map<string, Set<string>>();
      for (const link of links) {
        if (!byName.has(link.name)) byName.set(link.name, new Set());
        byName.get(link.name)!.add(link.href);
        expect(link.arrow, `${link.name} (${link.href})`).toBe(link.external);
        expect(link.newTab, `${link.name} (${link.href}): new tab`).toBe(link.external);
        expect(link.saysSo, `${link.name} (${link.href}): says so`).toBe(link.external);
      }
      for (const [name, hrefs] of byName) {
        if (jumpToCard(route, name, [...hrefs])) continue;
        expect([...hrefs], `"${name}"`).toHaveLength(1);
      }
    });
  }
});

test.describe('accessibility beyond axe', () => {
  test.describe('with reduced motion', () => {
    test.use({ reducedMotion: 'reduce' });
    for (const route of routes) {
      test(`${route}: nothing animates`, async ({ page }) => {
        await open(page, route);
        // Give anything that would start on load or on scroll a chance to.
        await page.mouse.wheel(0, 4000);
        await page.waitForTimeout(500);
        const running = await page.evaluate(
          () => document.getAnimations().filter((a) => a.playState === 'running').length,
        );
        expect(running).toBe(0);
      });
    }
  });

  // 2.4.11: nothing fixed or sticky can cover a focused element. The nav
  // scrolls away (D8); the skip link is fixed, but shows only while it has
  // focus itself, above the page. From 1024px a component page's list of
  // components is sticky (owner, 2026-10-28): it sits in its own column, so it
  // can't cover anything beside it. Lineage tree's bridge table has a sticky
  // header and foot (D11), but they stick only inside the table's own scroller,
  // so they can't cover anything while it doesn't overflow and holds nothing
  // focusable. This checks both.
  for (const route of routes) {
    const isComponent = componentPages.includes(route);
    test(`${route}: nothing fixed or sticky but the skip link${isComponent ? ' and the component list' : ''} (2.4.11)`, async ({
      page,
    }) => {
      await open(page, route);
      const pinned = await page.evaluate(() =>
        [...document.querySelectorAll('body *')]
          .filter((el) => ['fixed', 'sticky'].includes(getComputedStyle(el).position))
          .map((el) =>
            el.getAttribute('aria-labelledby') === 'component-list-title'
              ? 'Component list'
              : el.closest('[aria-labelledby="bridge-title"]')
                ? 'Bridge table'
                : el.closest('[aria-labelledby="copy-wash-title"]')
                  ? 'Copy wash table'
                  : el.textContent?.trim().slice(0, 40),
          ),
      );
      const hasBridge = route === '/components/lineage-tree';
      // Motion's copy wash is shown on the bridge's lines, with no total (D11): its header sticks
      // only inside its own scroller, as the bridge's does (2026-11-24).
      const hasCopyTable = route === '/foundations/motion';
      expect(pinned).toEqual([
        'Skip to content',
        ...(isComponent ? ['Component list'] : []),
        ...(hasBridge ? ['Bridge table', 'Bridge table'] : []),
        ...(hasCopyTable ? ['Copy wash table'] : []),
      ]);
      for (const owner of [hasBridge && 'bridge-title', hasCopyTable && 'copy-wash-title'].filter(Boolean)) {
        const scroller = await page.locator(`[aria-labelledby="${owner}"] table`).evaluate((table) => {
          const el = table.parentElement!;
          return {
            overflows: el.scrollHeight > el.clientHeight,
            focusable: el.querySelectorAll('a, button, input, select, textarea, [tabindex]').length,
          };
        });
        expect(scroller).toEqual({ overflows: false, focusable: 0 });
      }
      if (isComponent) {
        const list = (await page.locator('nav[aria-labelledby="component-list-title"]').boundingBox())!;
        const column = (await page.locator('nav[aria-labelledby="component-list-title"] + div').boundingBox())!;
        expect(list.x + list.width).toBeLessThan(column.x);
      }
    });
  }

  // D4: in forced colours, backgrounds are replaced by the system's, so an edge
  // a ground drew is gone. Every plate's frame, and every site control or link
  // with a ground of its own (a filled or tinted button), must keep a border.
  // Ghost and inline controls have no ground at rest: they read as text there.
  // Inside a plate are the library's components, whose own tests cover them,
  // and the failed run below.
  for (const route of ['/', '/components/agent-block', '/foundations/color', '/vocabulary']) {
    test(`${route}: in forced colours, every plate and filled control keeps a visible edge`, async ({ page }) => {
      await open(page, route);
      await keepsVisibleEdges(page);
    });
  }

  // A failed run shows its state by its tint alone, which forced colours
  // remove, so the library draws a 1px outline round the row and its open
  // error together (design-system §5, 2026-10-29). Until then an expanded
  // failed RunLogRow here had no edge at all. Painted, not just computed: the
  // row's screenshot changes when the outline is taken away.
  test('/components/run-log-row: in forced colours, the open failed run keeps an edge', async ({ page }) => {
    await open(page, '/components/run-log-row');
    await page.emulateMedia({ forcedColors: 'active' });
    const run = page
      .locator('[data-slot="run-log-row"]')
      .filter({ has: page.locator('[data-status="failed"]') })
      .filter({ has: page.locator('[data-slot="run-log-detail"]') })
      .first();
    await run.scrollIntoViewIfNeeded();
    expect(
      await run.evaluate((el) => {
        const s = getComputedStyle(el);
        return [s.outlineStyle, s.outlineWidth, s.outlineOffset];
      }),
    ).toEqual(['solid', '1px', '-1px']);
    const withEdge = await run.screenshot();
    await run.evaluate((el) => el.style.setProperty('outline-style', 'none', 'important'));
    expect(withEdge.equals(await run.screenshot()), 'the edge paints').toBe(false);
  });

  // design-system §4: selected text steps to primary, which is the wrong pair
  // on a solid fill, so text on one can't be selected.
  test("Color's fill samples can't be selected", async ({ page }) => {
    await open(page, '/foundations/color');
    const fills = page.locator('p[class*="bg-fill-"]');
    expect(await fills.count()).toBeGreaterThan(0);
    for (const value of await fills.evaluateAll((els) => els.map((el) => getComputedStyle(el).userSelect)))
      expect(value).toBe('none');
  });

  // On the Foundations pages the colours are the content: the mode panels and
  // the ramps opt out of forced colours, so a sample still shows its colour.
  test('in forced colours, Color still paints its samples', async ({ page }) => {
    await open(page, '/foundations/color');
    await page.emulateMedia({ forcedColors: 'active' });
    // The interactive fill is ink on the light panel's paper: forced colours
    // would paint both the system's canvas.
    const fill = page.locator('p.bg-fill-interactive').first();
    const [swatch, panel] = await fill.evaluate((el) => [
      getComputedStyle(el).backgroundColor,
      getComputedStyle(el.closest('[data-theme], .bg-canvas')!).backgroundColor,
    ]);
    expect(swatch).not.toBe(panel);
    const ramps = page.locator('li > span[aria-hidden="true"][style]');
    expect(await ramps.count()).toBeGreaterThan(0);
    for (const value of await ramps.evaluateAll((els) => els.map((el) => getComputedStyle(el).forcedColorAdjust)))
      expect(value).toBe('none');
  });
});

/**
 * §11 on the Foundations pages, in both states (docs/site.md §13, 6c). A reader
 * has the prerendered page until hydration, and a visitor without JavaScript
 * never gets anything else. Axe already runs in both, in pages.spec.ts, as do
 * the checks on the links themselves.
 */
test.describe('the Foundations pages, before and after hydration', () => {
  for (const route of [
    '/foundations/color',
    '/foundations/typography',
    '/foundations/density',
    '/foundations/motion',
  ]) {
    for (const state of ['before hydration', 'hydrated'] as const) {
      const hold = async (page: Page) => {
        if (state === 'before hydration') {
          await page.route(/\.js$/, (r) => r.abort());
          await page.goto(route);
          await expect(page.locator('html')).not.toHaveAttribute('data-hydrated');
        } else {
          await open(page, route);
        }
      };

      test(`${route}, ${state}: one h1, the landmarks, and the skip link first`, async ({ page }) => {
        await hold(page);
        await expect(page.locator('h1')).toHaveCount(1);
        await expect(page.locator('header')).toHaveCount(1);
        await expect(page.locator('main')).toHaveCount(1);
        await expect(page.locator('footer')).toHaveCount(1);
        for (const nav of await page.locator('nav').all()) await expect(nav).toHaveAccessibleName(/\S/);
        await page.keyboard.press('Tab');
        await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(page.locator('main')).toBeFocused();
      });

      test(`${route}, ${state}: no sideways scroll at 320px, and the links stay on one row`, async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 800 });
        await hold(page);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBe(0);
        const links = page.getByRole('navigation', { name: 'Foundations' }).getByRole('link');
        const tops = await links.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top));
        expect(new Set(tops).size).toBe(1);
      });

      test(`${route}, ${state}: nothing fixed or sticky but the skip link (2.4.11)`, async ({ page }) => {
        await hold(page);
        const pinned = await page.evaluate(() =>
          [...document.querySelectorAll('body *')]
            .filter((el) => ['fixed', 'sticky'].includes(getComputedStyle(el).position))
            .map((el) =>
              el.closest('[aria-labelledby="copy-wash-title"]')
                ? 'Copy wash table'
                : el.textContent?.trim().slice(0, 40),
            ),
        );
        // Motion's copy-wash table: its header sticks inside its own scroller, checked above.
        expect(pinned).toEqual(['Skip to content', ...(route === '/foundations/motion' ? ['Copy wash table'] : [])]);
      });

      test(`${route}, ${state}: in forced colours, every plate and filled control keeps a visible edge`, async ({
        page,
      }) => {
        await hold(page);
        await keepsVisibleEdges(page);
      });

      test.describe('with reduced motion', () => {
        test.use({ reducedMotion: 'reduce' });
        test(`${route}, ${state}: nothing animates`, async ({ page }) => {
          await hold(page);
          await page.mouse.wheel(0, 4000);
          await page.waitForTimeout(500);
          const running = await page.evaluate(
            () => document.getAnimations().filter((a) => a.playState === 'running').length,
          );
          expect(running).toBe(0);
        });
      });
    }
  }
});
