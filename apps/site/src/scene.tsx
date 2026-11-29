import {
  Component,
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { ArrowRightIcon } from '@phosphor-icons/react';
import { Button } from 'tabular-ui';

import { ExternalMark } from './components/layout';
import { moments, newTab, storybookDocs } from './content';
import { cn } from './lib/cn';
import { panel, standaloneLink } from './lib/styles';
import { ReplayButton } from './playback';

/**
 * The parts every scene on /moments uses
 * (docs/explorations/five-moments-demo/build-brief.md §3, "The page frame";
 * bricks.md 10–15): the frame, the footer, the error boundary, the name tag and
 * the nudge dot. The run's clock is `useRun`, in lib/run.ts.
 */

export type MomentId = (typeof moments)[number]['id'];

type SceneApi = {
  moment: (typeof moments)[number];
  /** Back to the scene's first frame. */
  replay: () => void;
  /** To the next moment, with focus on its tab. */
  next: () => void;
  /** How many times Replay has been pressed: 0 on the first frame the page opened on. */
  round: number;
  /**
   * The scene's whole area, frame and footer, for the parts that find a control
   * in it. Kept as state, not a ref: an ancestor's ref is attached after its
   * children's effects run, so they'd read it empty on the first mount.
   */
  area: HTMLDivElement | null;
};

const SceneContext = createContext<SceneApi | null>(null);

function useScene(): SceneApi {
  const api = useContext(SceneContext);
  if (!api) throw new Error('A scene part must sit inside <Scene>');
  return api;
}

/**
 * One moment's scene, as the bar shows it: its error boundary, and Replay.
 *
 * Replay remounts the scene under a new key, so every part of it, its run's
 * clock included, is back at the first frame, and nothing a scene adds later
 * can be missed by a reset written by hand. `SceneLayout` then puts focus on
 * the scene's first control (brief §2).
 */
export function Scene({ id, onNext, children }: { id: MomentId; onNext: () => void; children: ReactNode }) {
  const moment = moments.find((m) => m.id === id)!;
  const [round, setRound] = useState(0);
  const [area, setArea] = useState<HTMLDivElement | null>(null);

  return (
    <SceneContext.Provider value={{ moment, replay: () => setRound((r) => r + 1), next: onNext, round, area }}>
      <div ref={setArea} data-slot="scene" data-moment={id}>
        <SceneBoundary key={round} moment={id}>
          {children}
        </SceneBoundary>
      </div>
    </SceneContext.Provider>
  );
}

declare global {
  interface Window {
    /**
     * A test seam: the moment named here throws while it renders, so
     * tests/moments.spec.ts can prove its boundary holds. Nothing sets it.
     */
    __momentsFail?: string;
  }
}

function Tripwire({ moment }: { moment: MomentId }) {
  if (typeof window !== 'undefined' && window.__momentsFail === moment) {
    throw new Error(`The ${moment} scene was made to fail (window.__momentsFail)`);
  }
  return null;
}

/**
 * A scene that throws says so in its own area, and the bar and the other four
 * keep working (decisions.md item 14). The message is an alert, and focus isn't
 * moved (state-inventory §1).
 */
class SceneBoundary extends Component<{ moment: MomentId; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return (
        <div className={cn(sceneSize, panel, 'flex items-center justify-center p-[var(--site-gap)]')}>
          <p role="alert" className="text-site-body text-text-body">
            This moment didn’t load. Reload the page to try it again.
          </p>
        </div>
      );
    }
    return (
      <>
        <Tripwire moment={this.props.moment} />
        {this.props.children}
      </>
    );
  }
}

/**
 * The frame's size. As wide as Home's Agent block card: a third of the wide
 * rail, less the two gaps between its cards (component-grid.tsx), derived from
 * the same tokens. A chat panel's shape, three wide to four tall, so the thread
 * has a height to scroll in, and the frame is the same height whatever the
 * scene holds.
 */
const sceneWidth = 'w-full max-w-[calc((var(--site-w-wide)-2*var(--site-gap))/3)]';
const sceneSize = `${sceneWidth} aspect-[3/4]`;

/**
 * A scene: its frame, then its footer (brief §3). The frame is a panel, as every
 * bordered frame on the site is (`SpecimenFrame`), holding a plate on the page's
 * canvas: one `ChatThread` over one `ChatComposer`, which the scene passes as
 * children with any name tags. The footer is Replay and "Next: {moment}",
 * hidden until `done`, with its space held.
 *
 * After Replay, focus goes to `start`, a selector for the scene's first
 * control in its area: `[data-scene-start]` unless the control is inside a
 * library component, which the page can't mark. It mounts after the scene's
 * parts, so the control is there to take it.
 */
export function SceneLayout({
  done,
  start = '[data-scene-start]',
  children,
}: {
  done: boolean;
  start?: string;
  children: ReactNode;
}) {
  const { round, area } = useScene();
  useEffect(() => {
    if (round === 0 || !area) return;
    // A control inside the thread can't take focus at once: the thread's
    // scroller hides its turns (`data-pending-scroll`) until its first scroll has
    // settled. Try again as the area changes, until focus has landed.
    const focus = () => {
      const control = area.querySelector<HTMLElement>(start);
      control?.focus();
      return control !== null && document.activeElement === control;
    };
    if (focus()) return;
    const watch = new MutationObserver(() => focus() && watch.disconnect());
    watch.observe(area, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-pending-scroll'] });
    return () => watch.disconnect();
    // Once, on the mount Replay causes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className={cn(sceneWidth, 'flex flex-col gap-[var(--gap-group)]')}>
      {/* min-h-0: an aspect ratio is only a preferred size, and a long thread would stretch the frame. */}
      <div data-slot="scene-frame" className={cn('aspect-[3/4] min-h-0', panel, 'flex flex-col p-2')}>
        <div className="flex min-h-0 flex-1 flex-col bg-canvas text-base text-text-body">{children}</div>
      </div>
      <SceneFooter done={done} />
    </div>
  );
}

/**
 * Replay and Next (brief §2, §3). `invisible`, not removed, until the scene is
 * done: the space stays, so nothing moves when they appear, and while hidden
 * they're out of the tab order and the accessibility tree. Recording's Next is
 * "Start again: Asking".
 */
function SceneFooter({ done }: { done: boolean }) {
  const { moment, replay, next } = useScene();
  const index = moments.findIndex((m) => m.id === moment.id);
  const last = index === moments.length - 1;
  const following = moments[last ? 0 : index + 1];
  return (
    <div
      data-slot="scene-footer"
      className={cn('flex flex-wrap items-center justify-between gap-[var(--gap-group)]', !done && 'invisible')}
    >
      {/* An anchor for the nudge dot: Replay clips its own overflow, for its wash. */}
      <span data-nudge-anchor className="relative inline-flex">
        <ReplayButton title={moment.title} onClick={replay} />
      </span>
      <Button variant="ghost" size="sm" onClick={next}>
        {last ? 'Start again' : 'Next'}: {following.title}
        <ArrowRightIcon aria-hidden="true" />
      </Button>
    </div>
  );
}

/** A thread or composer band's own inset inside the frame: the thread's, so the two line up. */
export const sceneInset = 'px-[var(--pad-page-x)]';

/** `chat-thread` → `ChatThread`: the name the library exports, as the tag shows it. */
function exportName(name: string): string {
  return name.replace(/(^|-)([a-z])/g, (_, __, c: string) => c.toUpperCase());
}

/**
 * A component's name tag: one line above the component it names, always shown
 * (brief §3, "Name tags"; decisions.md item 16). Mono, `--text-xs`, secondary,
 * linking to its Storybook Docs page in a new tab. The arrow is decoration, and
 * the name is the words, in the site's form for a link to another site
 * (`ExternalMark`, §11): "{Name} in Storybook (opens in a new tab)". The line is
 * `--h-row-xs` tall, so the link is a 24px target (WCAG 2.5.8).
 */
export function NameTag({ name, className }: { name: string; className?: string }) {
  return (
    <a
      href={storybookDocs(name)}
      {...newTab}
      data-slot="name-tag"
      // A tag inside the thread arrives with its turn: the log reads the turn, not the tag.
      aria-live="off"
      className={cn(
        // A line of its own, as wide as its words, in any parent: flex or not.
        'flex min-h-[var(--h-row-xs)] w-fit items-center font-mono text-xs',
        standaloneLink,
        className,
      )}
    >
      {/* One flex item, so the arrow's space isn't trimmed as a flex item's would be. */}
      <span>
        {exportName(name)}
        <span className="sr-only"> in Storybook</span>
        <ExternalMark />
      </span>
    </a>
  );
}

/** A dot's target: what `Nudge` finds in the scene's area. */
export const replayControl = '[data-slot="scene-footer"] button[aria-label^="Replay"]';

/**
 * The nudge: a still ink dot before the control that's the scene's next act
 * (brief §3, "The nudge dot"; decisions.md items 1 and 10).
 *
 * - `target` is a selector for that control in the scene's area, or null for
 *   no dot. A selector, because the next act is often a control inside a
 *   library component (a suggestion, Send, the reasoning line), which the page
 *   can't wrap. The dot is found again whenever the area's content changes.
 * - 6px and round, as `StatusDot`'s dot, in the primary action's ink, so it adds
 *   no hue. In forced colours it takes `CanvasText`: a mark drawn only by
 *   `background` is gone there otherwise (failure log).
 * - It's drawn inside the control (or its `data-nudge-anchor`), outside its
 *   border box, `--gap-control-icon` before it, so the control never moves and
 *   the dot scrolls with it.
 * - The step, "Next: {step}", is the control's description (`aria-describedby`),
 *   so it's read when the visitor reaches the control. Its text sits outside
 *   the thread, which is a live region (`role="log"`), so it's never announced.
 *   It takes no focus, and nothing on the dot moves.
 * - Neither exists until the page runs: the prerendered HTML has no dot
 *   (state-inventory §1, "First paint").
 */
export function Nudge({
  step,
  target,
  describes,
  align = 'center',
}: {
  step: string;
  target: string | null;
  /**
   * The control that takes the step as its description, when the dot marks
   * something that isn't one: Waiting's question as a whole describes its
   * first option. A selector in the same area; the target by default.
   */
  describes?: string;
  /** `first-line`: beside the target's first line, for a tall target. */
  align?: 'center' | 'first-line';
}) {
  const { area } = useScene();
  const id = useId();
  // What the selector found, kept with the selector it was found for, so a new
  // target never shows the old one's dot.
  const [found, setFound] = useState<{
    target: string;
    control: HTMLElement | null;
    described: HTMLElement | null;
  } | null>(null);
  const current = target && found?.target === target ? found : null;
  const control = current?.control ?? null;
  const described = current?.described ?? null;

  useLayoutEffect(() => {
    const root = area;
    if (!root || !target) return;
    const find = () => {
      const el = root.querySelector<HTMLElement>(target);
      const described = describes ? root.querySelector<HTMLElement>(describes) : el;
      setFound((prev) =>
        prev?.target === target && prev.control === el && prev.described === described
          ? prev
          : { target, control: el, described },
      );
    };
    // Before paint: a microtask runs ahead of the next frame.
    queueMicrotask(find);
    const watch = new MutationObserver(find);
    watch.observe(root, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, [area, target, describes]);

  useEffect(() => {
    if (!control || !described) return;
    const before = described.getAttribute('aria-describedby');
    described.setAttribute('aria-describedby', before ? `${before} ${id}` : id);
    return () => {
      if (before) described.setAttribute('aria-describedby', before);
      else described.removeAttribute('aria-describedby');
    };
  }, [control, described, id]);

  if (!control) return null;
  const host = control.closest<HTMLElement>('[data-nudge-anchor]') ?? control;
  // `right: 100%` is the padding box's edge: add the border, so the gap is from what shows.
  const border = parseFloat(getComputedStyle(host).borderLeftWidth) || 0;
  return (
    <>
      <span id={id} hidden data-slot="nudge-step">
        Next: {step}
      </span>
      {createPortal(
        <span
          aria-hidden="true"
          data-slot="nudge-dot"
          style={{
            right: `calc(100% + var(--gap-control-icon) + ${border}px)`,
            // Half a line down: the middle of the first line, in the target's own line height.
            ...(align === 'first-line' ? { top: '0.5lh' } : {}),
          }}
          className="pointer-events-none absolute top-1/2 size-1.5 -translate-y-1/2 rounded-full bg-fill-interactive forced-colors:bg-[CanvasText]"
        />,
        host,
      )}
    </>
  );
}
