/**
 * Every route the tests visit (docs/site.md §11). A route is added here when
 * it's built; quality.spec.ts checks the sitemap against this list.
 */
export const componentPages = [
  'chat-starter',
  'chat-composer',
  'chat-thread',
  'agent-reasoning',
  'agent-plan',
  'tool',
  'lineage-tree',
  'attachment-row',
  'inline-citation',
  'sources',
  'question',
  'confirmation',
  'agent-block',
  'run-log-row',
  'status-badge',
].map((name) => `/components/${name}`);

export const routes = [
  '/',
  '/principles',
  ...componentPages,
  '/vocabulary',
  '/foundations/color',
  '/foundations/typography',
  '/foundations/density',
  '/foundations/motion',
  '/getting-started',
  '/moments',
  '/404',
];
