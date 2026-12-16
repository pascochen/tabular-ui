import { buttonVariants } from 'tabular-ui';

import { external, newTab } from '../content';
import { ExternalMark } from './layout';

/**
 * The hero's primary action since 2026-12-16 (owner): the conversational agent
 * demo, on another site, in a new tab, so it carries the ↗ every external link does.
 * The closing band keeps `MomentsAction`, so /moments is still one click from Home.
 */
export function DemoAction({ label }: { label: string }) {
  return (
    <a href={external.demo.href} {...newTab} className={buttonVariants({ size: 'lg' })}>
      {label}
      <ExternalMark />
    </a>
  );
}
