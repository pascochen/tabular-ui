/** Hides a part the run hasn't reached: invisible, so it holds its space, and out of the accessibility tree. */
export function unreached(hidden: boolean) {
  return hidden ? { className: 'invisible', 'aria-hidden': true as const } : {};
}
