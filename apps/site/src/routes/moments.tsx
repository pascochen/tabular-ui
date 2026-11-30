import { Rail, Section } from '../components/layout';
import { pages } from '../content';
import { kasane } from '../data';
import { pageMeta } from '../lib/meta';
import { MomentsBar } from '../moments';
import type { Route } from './+types/moments';

// "Starts fresh" since 2026-11-29 (owner): each scene opens at its own first frame, so a
// decision made in one isn't in the next, and the line says so. Kasane is named here since
// the same day (owner): people land on /moments from the old demo host without Home's
// introduction. It read "One agent run, in five moments. Each one starts fresh and waits for you."
const line = `One agent run on the books of ${kasane.company.name}, a fictional printer maker. Each moment starts fresh and waits for you.`;

export const meta: Route.MetaFunction = () =>
  pageMeta({ title: 'Moments · Tabular UI', description: line, path: pages.moments.href });

/**
 * The five moments of one agent run, a scene each
 * (docs/explorations/five-moments-demo/build-brief.md). It replaced the Kasane
 * demo on 2026-11-29.
 */
export default function Moments() {
  return (
    <Section rule={false}>
      <Rail size="reading" className="flex flex-col gap-[var(--site-gap)]">
        <div className="flex flex-col gap-[var(--gap-group)]">
          <h1 className="text-site-display-sm font-medium text-text-primary md:text-site-display">Moments</h1>
          <p className="max-w-[var(--site-w-prose)] text-site-lead text-text-secondary">{line}</p>
        </div>
        <MomentsBar />
      </Rail>
    </Section>
  );
}
