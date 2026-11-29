import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { prefersReducedMotion } from './playback';

/**
 * A scene's run on /moments (docs/explorations/five-moments-demo/build-brief.md
 * §2, §4; bricks.md 16).
 *
 * One clock per run: the time Run was pressed. Every part is derived from it,
 * never stored, so a run that went on while its tab was hidden, or while another
 * moment was on show, is shown at the part its clock has reached.
 *
 * - `times` are when each part arrives, in ms after the start, ascending. The
 *   last is the run's end. Every run is 5s or less (decisions.md item 3).
 * - Under reduced motion, and in an automated browser (`navigator.webdriver`),
 *   the run lands whole at once: the rest frame, with no timed steps (item 2).
 * - `start` acts once. A second press, however fast, starts nothing: the lock
 *   is a ref, so it holds before React has re-rendered.
 * - `stop` freezes the clock where it is, unless the run has already ended.
 */
export function useRun(times: readonly number[]) {
  const [run, setRun] = useState<{ startedAt: number; stoppedAt: number | null; instant: boolean } | null>(null);
  // The clock's last reading. Read when a part is due, never during render.
  const [now, setNow] = useState(0);
  const started = useRef(false);
  const end = times[times.length - 1] ?? 0;

  const start = useCallback(() => {
    if (started.current) return;
    started.current = true;
    const at = performance.now();
    setNow(at);
    setRun({ startedAt: at, stoppedAt: null, instant: instantRuns() });
  }, []);

  const stop = useCallback(() => {
    setRun((r) => {
      if (!r || r.instant || r.stoppedAt !== null) return r;
      const now = performance.now();
      return now - r.startedAt >= end ? r : { ...r, stoppedAt: now };
    });
  }, [end]);

  const elapsed = !run ? -1 : run.instant ? Infinity : (run.stoppedAt ?? now) - run.startedAt;
  const reached = times.filter((t) => t <= elapsed).length;
  const ended = run !== null && reached === times.length;
  const stopped = run?.stoppedAt != null;

  // Wake for the next part, and only that one: the clock decides what shows. A
  // hidden browser tab slows timers, so coming back reads the clock at once.
  const live = run !== null && !run.instant && !stopped && !ended;
  const due = live ? run.startedAt + times[reached] : null;
  useEffect(() => {
    if (due === null) return;
    const read = () => setNow(performance.now());
    // A timer can fire a fraction of a millisecond early; the part it was set for is due.
    const timer = setTimeout(() => setNow(Math.max(performance.now(), due)), Math.max(0, due - performance.now()));
    document.addEventListener('visibilitychange', read);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', read);
    };
  }, [due]);

  return {
    start,
    stop,
    /** Run has been pressed. */
    started: run !== null,
    /** How many parts have arrived. */
    reached,
    /** Started, not ended, not stopped: Send shows Stop. */
    running: run !== null && !ended && !stopped,
    ended,
    stopped,
  };
}

/** Whether a run lands whole at once: reduced motion, or an automated browser (brief §2). */
export function instantRuns(): boolean {
  return prefersReducedMotion() || (typeof navigator !== 'undefined' && navigator.webdriver === true);
}

const noSubscribe = () => () => {};

/**
 * False in the prerendered HTML and while the page hydrates, true after. For
 * what only the running page can honour, such as the nudge dot (state-inventory
 * §1, "First paint"), so the server's HTML and hydration agree.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
}
