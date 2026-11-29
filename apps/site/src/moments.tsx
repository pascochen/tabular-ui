import { useCallback, useEffect, useRef, useState } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from 'tabular-ui';

import { moments } from './content';
import { useHydrated } from './lib/run';
import { Scene } from './scene';
import { AskingScene } from './scenes/asking';
import { RecordingScene } from './scenes/recording';
import { ShowingScene } from './scenes/showing';
import { ThinkingScene } from './scenes/thinking';
import { WaitingScene } from './scenes/waiting';

/**
 * The five-moments page's bar and scenes
 * (docs/explorations/five-moments-demo/build-brief.md §2, §3).
 */

type MomentId = (typeof moments)[number]['id'];

const first = moments[0].id;
const isMoment = (value: string): value is MomentId => moments.some((m) => m.id === value);

/**
 * The moment on show, kept in the URL's fragment (`#asking` … `#recording`).
 * A tab change replaces the entry rather than pushing one, so Back leaves the
 * page instead of stepping through tabs. With no fragment, or one that names
 * no moment, it opens the first and writes its fragment.
 *
 * The prerendered HTML always shows the first moment: the fragment never
 * reaches the server, so it is read once the page runs.
 */
function useMomentFragment() {
  const [active, setActive] = useState<MomentId>(first);

  useEffect(() => {
    const read = () => {
      const hash = decodeURIComponent(window.location.hash.slice(1));
      if (isMoment(hash)) {
        setActive(hash);
      } else {
        setActive(first);
        // The router keeps its own entry state: pass it on, or its next navigation loses its place.
        window.history.replaceState(window.history.state, '', `#${first}`);
      }
    };
    read();
    // A link to #waiting on this page, or a fragment typed in, changes the moment too.
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);

  const select = useCallback((id: MomentId) => {
    setActive(id);
    window.history.replaceState(window.history.state, '', `#${id}`);
  }, []);

  return [active, select] as const;
}

/**
 * The bar's sideways strip (decisions.md item 13). The five tabs need more room
 * than a phone has, so the list scrolls inside the strip and the page doesn't.
 * Whichever end still hides a tab is masked, as Combobox masks a list's hidden
 * rows: `data-overflow-x-start` / `data-overflow-x-end`, set from scroll and
 * resize. Set on the element, not through state: they change on every scroll.
 * The list is observed as well as the strip, since larger text widens the list
 * without resizing the strip.
 */
function useStripEdges() {
  return useCallback((el: HTMLElement | null) => {
    if (!el) return;
    const update = () => {
      // 1px, not 0: a fractional scrollLeft at either end must not leave a fade.
      const right = el.scrollWidth - el.clientWidth - el.scrollLeft;
      el.toggleAttribute('data-overflow-x-start', el.scrollLeft > 1);
      el.toggleAttribute('data-overflow-x-end', right > 1);
    };
    update();
    el.addEventListener('scroll', update, { passive: true });
    const resize = new ResizeObserver(update);
    resize.observe(el);
    if (el.firstElementChild) resize.observe(el.firstElementChild);
    return () => {
      el.removeEventListener('scroll', update);
      resize.disconnect();
    };
  }, []);
}

/**
 * Scrolls the strip, never the page, until a tab is clear of the faded ends:
 * the selected one when it changes, and whichever one the arrow keys focus.
 * The strip's `scroll-padding` is the fade's depth, read here rather than
 * restated.
 */
function reveal(strip: HTMLElement, tab: HTMLElement | null) {
  if (!tab) return;
  const pad = parseFloat(getComputedStyle(strip).scrollPaddingInlineStart) || 0;
  const start = tab.offsetLeft - pad;
  const end = tab.offsetLeft + tab.offsetWidth + pad - strip.clientWidth;
  if (strip.scrollLeft > start) strip.scrollLeft = start;
  else if (strip.scrollLeft < end) strip.scrollLeft = end;
}

/**
 * Without JavaScript the page is its five first frames, in order, each under its
 * moment's name, with no bar (brief §5; decisions.md item 11). The prerendered
 * HTML is the tabbed page, which is what a visitor with JavaScript sees before
 * hydration too, so nothing jumps when it hydrates. A style that applies only
 * when scripting is off undoes the tabs: the bar goes, every panel shows, and
 * each heading, visually hidden beside its tab, is shown. The panels it shows
 * are readable too: until hydration they carry no `inert` (MomentsBar).
 */
const withoutScript = [
  '[data-moments] [data-slot="moments-strip"] { display: none; }',
  '[data-moments] [data-pending-hidden] { display: flex !important; }',
  '[data-moments] [role="tabpanel"] + [role="tabpanel"] { margin-top: var(--site-section-y); }',
  '[data-moments] [data-moment-heading] { position: static; width: auto; height: auto; margin: 0; padding: 0; overflow: visible; clip: auto; clip-path: none; white-space: normal; }',
].join(' ');

export function MomentsBar() {
  const hydrated = useHydrated();
  const [active, select] = useMomentFragment();
  const edges = useStripEdges();
  const strip = useRef<HTMLDivElement | null>(null);
  // Set by a scene's "Next: …": the moment whose tab takes focus once it's on show.
  const focusOn = useRef<MomentId | null>(null);

  // After Base UI has marked the new tab selected.
  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    const tab = el.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    reveal(el, tab);
    if (focusOn.current === active) {
      focusOn.current = null;
      tab?.focus();
    }
  }, [active]);

  /** "Next: {moment}": the bar moves to that moment, and focus goes to its tab (brief §2). */
  const next = (id: MomentId) => {
    const following = moments[(moments.findIndex((m) => m.id === id) + 1) % moments.length].id;
    focusOn.current = following;
    select(following);
  };

  return (
    <div data-moments>
      <noscript dangerouslySetInnerHTML={{ __html: `<style>${withoutScript}</style>` }} />
      <Tabs value={active} onValueChange={(value) => isMoment(String(value)) && select(value as MomentId)}>
        <div
          ref={(el) => {
            strip.current = el;
            return edges(el);
          }}
          onFocus={(e) => {
            if (e.target.getAttribute('role') === 'tab') reveal(e.currentTarget, e.target);
          }}
          data-slot="moments-strip"
          className={[
            // `relative` makes the strip each tab's offsetParent, for reveal().
            'relative overflow-x-auto overscroll-x-contain',
            // The "more this way" cue: a mask, so the page's own ground shows through, over
            // 24px (--h-row-xs), the depth Combobox fades a list's hidden rows over.
            'data-[overflow-x-start]:mask-l-from-[calc(100%-var(--h-row-xs))]',
            'data-[overflow-x-end]:mask-r-from-[calc(100%-var(--h-row-xs))]',
            'scroll-px-[var(--h-row-xs)]',
          ].join(' ')}
        >
          <TabsList aria-label="Moments" className="w-max min-w-full">
            {moments.map((m) => (
              <TabsTrigger
                key={m.id}
                value={m.id}
                // The strip clips anything outside it, a ring included, so the ring
                // is drawn inside the tab (CLAUDE.md, failure log).
                className="focus-visible:outline-offset-[calc(var(--ring-width)*-1)]"
              >
                {m.title}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        {moments.map((m) => (
          // Kept mounted: a scene keeps its state while the page is open (brief §2).
          <TabsContent
            key={m.id}
            value={m.id}
            keepMounted
            className="flex flex-col gap-[var(--gap-group)] data-[pending-hidden]:hidden"
            // Until the page runs, a hidden panel is hidden by a class, not by `hidden` and
            // `inert`: no style can undo `inert`, and without JavaScript every panel shows
            // (withoutScript). Hydration renders the same, then the panel takes both.
            render={(props) => {
              if (hydrated) return <div {...props} />;
              const { hidden, inert, ...rest } = props as typeof props & { inert?: boolean };
              return <div {...rest} data-pending-hidden={hidden || inert ? '' : undefined} />;
            }}
          >
            {/* The moment's name, as the section's heading: the tab shows it, and a scene's own
              headings (Question's title, the plan's) sit under it, not under the page's h1.
              500, as every site heading is: the serif's 400 file waits for a citation (§12). */}
            <h2 data-moment-heading className="sr-only text-site-heading-sm font-medium text-text-primary">
              {m.title}
            </h2>
            <p className="text-site-body text-text-secondary">{m.line}</p>
            <Scene id={m.id} onNext={() => next(m.id)}>
              {m.id === 'asking' ? (
                <AskingScene />
              ) : m.id === 'thinking' ? (
                <ThinkingScene />
              ) : m.id === 'showing' ? (
                <ShowingScene />
              ) : m.id === 'waiting' ? (
                <WaitingScene />
              ) : (
                <RecordingScene />
              )}
            </Scene>
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
