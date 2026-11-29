import { buttonVariants } from 'tabular-ui';

import { pages } from '../content';

/**
 * The page's primary action, in the hero and the closing band: to /moments, the
 * five moments of one agent run, in the same tab. Until 2026-11-29 it was
 * `DemoAction`, which opened the Kasane demo in a new tab
 * (build-brief.md §7, "Retiring apps/demo").
 */
export function MomentsAction({ label }: { label: string }) {
  return (
    <a href={pages.moments.href} className={buttonVariants({ size: 'lg' })}>
      {label}
    </a>
  );
}
