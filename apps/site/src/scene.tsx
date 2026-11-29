import { Component, createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRightIcon } from '@phosphor-icons/react';
import { Button } from 'tabular-ui';

import { ExternalMark } from './components/layout';
import { moments, newTab, storybookDocs } from './content';
import { cn } from './lib/cn';
import { useHydrated } from './lib/run';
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
 * can be missed by a reset written by hand. Focus then goes to the scene's
 * first control, which the scene marks with `data-scene-start` (brief §2).
 */
export function Scene({ id, onNext, children }: { id: MomentId; onNext: () => void; children: ReactNode }) {
  const moment = moments.find((m) => m.id === id)!;
  const [round, setRound] = useState(0);
  const area = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (round === 0) return;
    area.current?.querySelector<HTMLElement>('[data-scene-start]')?.focus();
  }, [round]);

  return (
    <SceneContext.Provider value={{ moment, replay: () => setRound((r) => r + 1), next: onNext }}>
      <div ref={area} data-slot="scene" data-moment={id}>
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
 */
export function SceneLayout({ done, children }: { done: boolean; children: ReactNode }) {
  return (
    <div className={cn(sceneWidth, 'flex flex-col gap-[var(--gap-group)]')}>
      <div data-slot="scene-frame" className={cn('aspect-[3/4]', panel, 'flex flex-col p-2')}>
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
      <ReplayButton title={moment.title} onClick={replay} />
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
      className={cn(
        'inline-flex min-h-[var(--h-row-xs)] items-center self-start font-mono text-xs',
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

/**
 * The nudge: a still ink dot before the control that's the scene's next act
 * (brief §3, "The nudge dot"; decisions.md items 1 and 10).
 *
 * - 6px and round, as `StatusDot`'s dot, in the primary action's ink, so it adds
 *   no hue. In forced colours it takes `CanvasText`: a mark drawn only by
 *   `background` is gone there otherwise (failure log).
 * - Set `--gap-control-icon` before the control, outside its box, so the control
 *   never moves when the dot comes or goes.
 * - Hidden text names the step, read when the visitor reaches the control. It
 *   isn't a live region, takes no focus, and nothing on it moves.
 * - Neither shows until the page has hydrated: the prerendered HTML has no dot
 *   (state-inventory §1, "First paint").
 */
export function Nudge({ step, on, children }: { step: string; on: boolean; children: ReactNode }) {
  const shown = useHydrated() && on;
  return (
    <span className="relative inline-flex max-w-full self-start">
      {shown && (
        <>
          <span
            aria-hidden="true"
            data-slot="nudge-dot"
            className="absolute top-1/2 right-full mr-[var(--gap-control-icon)] size-1.5 -translate-y-1/2 rounded-full bg-fill-interactive forced-colors:bg-[CanvasText]"
          />
          <span data-slot="nudge-step" className="sr-only">
            Next: {step}
          </span>
        </>
      )}
      {children}
    </span>
  );
}
