# Five-moments page: bricks (2026-11-28)

Method: Break into bricks, UX + AI library.

The build in [`build-brief.md`](build-brief.md), cut into steps that can each be built and checked on their own. Each step builds on the one before. A step isn't done until its check passes.

## How to read it

- **Four stages, each its own PR,** merged to `main` before the next one starts. There are no stacked PRs: each one targets `main`.
  1. The library (brick 1).
  2. The data (bricks 2–3).
  3. The page (bricks 4–38), in five PRs, with the cut points marked below.
  4. Retiring `apps/demo` (bricks 39–43), after the page ships.
- **The check** is what "working" looks like. Most checks are a test in `apps/site/tests/moments.spec.ts`, written in that brick, **and the test is proved to fail on a broken build before the brick is done** (brief §7). A check that says "by eye" isn't in any test, so the PR says so.
- **A brick that adds UI** runs `pnpm lint` and `pnpm build` before it counts. Each stage's PR runs §10's checklist in `docs/design-system.md`.
- **⚠ marks a brick that needs extra care,** and says why.

## What needs extra care

- **No brick touches authentication, a database, or a real payment.** Nothing is fetched or stored. The page has no backend, and its payments, invoices and entries are Kasane's, which is fictional.
- **⚠ Bricks 2 and 39 touch the master Kasane dataset,** which lives outside the repo and isn't in git. CI doesn't have it. Back it up first, set `KASANE_DATA_DIR`, and run the export on an unchanged `main` first. The right copy gives no diff (`docs/site.md` A5).
- **⚠ Bricks 42 and 43 change production hosting,** and deleting the Vercel project can't be undone. The owner approves each one, at the time.

## One gap the brief leaves open

**A stopped read's group.** `ToolGroup` reads its state from its calls: running if one is running, failed if one failed, otherwise done. A group with a stopped call and no failure would read as **done**, a finished run, when it was stopped. Brick 1 has to give `ToolGroup` a stopped state too, and the summary after a stop needs copy. The pattern would be "Read 1 of 3 files", as "Read 2 of 3 files" counts after a failure. The owner settles it in brick 1's PR. *Settled in #232, 2026-11-28:* the group's `data-status` is `stopped`, and its line shows the stopped call's words ("Stopped reading `{file}`") in place of a summary, so no new copy was needed.

## Stage 1: the library (one PR)

| # | Brick | Working looks like |
|---|---|---|
| 1 | `Tool` gains `status: 'stopped'`: "Stopped reading `{file}`", neutral, no spinner. `ToolGroup` gets a stopped state and doesn't read as done. README, a `Stopped` story and tests (Thinking decision 7) | The story shows the stopped line with no spinner, in both modes. A test asserts the group's `data-status` isn't `done` with a stopped call. `pnpm --filter tabular-ui contrast` passes. Storybook's a11y run is clean |

## Stage 2: the data (one PR)

| # | Brick | Working looks like |
|---|---|---|
| 2 | ⚠ **The baseline:** run `export-fixtures.mjs` from the master dataset on unchanged `main` | No diff in `apps/site/data/kasane.json` or in the story fixtures. If there's a diff, stop: it's the wrong copy of the dataset |
| 3 | The export writes each duplicate payment's entry beside it in `kasane.json`: `PAY-KUS-2608-0002` → `API-KUS-2607-00007`, `-0003` → `-00011`. `src/data.ts` exposes the pairs | The diff is that one field and nothing else. `data.spec.ts` asserts the two pairs. The site's tests pass |

## Stage 3: the page

### PR 3a: the shell

| # | Brick | Working looks like |
|---|---|---|
| 4 | `Proposal` moves out of `src/specimens.tsx` into its own module and takes `period` as a prop. The Agent block card passes `openPeriod` | No visible change: `pages.spec.ts` and `playback.spec.ts` pass unchanged, and Home's Agent block card looks the same by eye. #231's empty-field errors still show |
| 5 | `/moments`: `routes/moments.tsx` with the title "Moments · Tabular UI", the `h1` "Moments" and its line. In `src/routes.ts`, the sitemap and `tests/routes.ts` | The quality, forced-colours and no-JavaScript suites pass on it. The prerendered HTML holds the heading. `/sitemap.xml` lists it |
| 6 | The bar: `Tabs` with five triggers, and the active moment's line under it, from `moments` in `src/content.ts`. Each scene is a placeholder | Arrow keys move through the tabs. Each tab shows its own line, exactly |
| 7 | The fragment: no fragment or an unknown one opens Asking and sets `#asking`. A tab change uses `replaceState` | `/moments#waiting` loaded from another URL opens Waiting. `#nope` lands on `#asking`. After three tab changes, Back leaves the page |
| 8 | The bar at phone width: a sideways strip, an edge fade on the side that hides a tab, and the active tab scrolled into view (`decisions.md` item 13) | At 375px the strip scrolls and the page doesn't. At 320px nothing scrolls the page sideways. At 200% text it's still one line. Fading on the right side only, at the start, is checked by eye |
| 9 | The bar's focus ring near the strip's edge is drawn inside | The first and last tabs, focused at 375px, have a whole ring: the outline offset is negative, read from the computed style |

### PR 3b: the parts every scene uses

| # | Brick | Working looks like |
|---|---|---|
| 10 | The scene frame: a `ChatThread` over a `ChatComposer`, bordered, the width of Home's Agent block card | Each placeholder sits in the frame. The thread is `role="log"` |
| 11 | The footer: Replay and "Next: {moment}", hidden until the scene is done, with their space held | Showing the footer moves nothing: the frame's height is the same before and after. "Next: Thinking" moves the bar and focuses its tab |
| 12 | An error boundary per scene, with "This moment didn't load. Reload the page to try it again." (`role="alert"`) | A placeholder made to throw shows the message. The bar and the other four scenes still work |
| 13 | The name tag: mono, `--text-xs`, secondary, "↗" `aria-hidden`, linking to `storybookDocs(name)` in a new tab | The accessible name is "{Name} in Storybook (opens in a new tab)", the site's external-link form (owner, 2026-11-29). It opens a new tab. Its target is 24px or more |
| 14 | The tag test: every tag's story id is in Storybook's `index.json` | It passes, and it fails when one id is misspelled |
| 15 | The nudge dot: 6px, `--color-fill-interactive`, `forced-colors:bg-[CanvasText]`, with an `sr-only` "Next: {step}" | The dot shows in forced colours. Its text is read, it isn't a live region, and nothing on it animates |
| 16 | The run helper: one clock per scene, from which each part is derived. Reduced motion and `navigator.webdriver` land each result whole at once. A double press acts once | A test scene's three parts arrive at their times. Under reduced motion they're all in place on the first frame. A double click gives one run |

### PR 3c: Asking and Thinking

| # | Brick | Working looks like |
|---|---|---|
| 17 | Asking's first frame: `ChatStarter`, the three questions in order, the composer holding the file, the dot on question 1, the tags | The prerendered HTML holds the starter. There's no dot until hydration |
| 18 | Pick, send, "Working…" for 1200ms, then the answer. All three questions | Each of the three ends with its exact answer and Replay. Focus never drops |
| 19 | Stop during "Working…" | The line reads "Stopped", with no spinner, and Replay shows |
| 20 | Off-script text and the matching rule | "did we pay any supplier invoice twice" (lower case, no "?") gets answer 1. Other text gets the scoped reply, and the dot goes to Replay |
| 21 | The removed file and the paperclip | A send with no file gets the no-file line. The paperclip's badge runs for 1000ms, and Send is disabled meanwhile |
| 22 | Thinking's run: Run, then 4800ms of parts, with the three reads and "Read 2 of 3 files" | At the end every part is there, in order, with the exact strings. Under reduced motion Run lands the end frame, folded |
| 23 | Thinking's dot order | The dot goes reasoning, then reads, then Replay. If the reads are opened first, it goes to the reasoning |
| 24 | Thinking's stop. Needs brick 1 | A stop at 2400ms shows "Stopped reading `supplier_payments_fy2026_h1.csv`", what had arrived stays, and the meta reads "stopped" |
| 25 | Leaving Thinking mid-run, and a hidden tab | Back on Thinking after 1s away, it's at the frame its clock has reached, not the start |

### PR 3d: Showing and Waiting

| # | Brick | Working looks like |
|---|---|---|
| 26 | Showing's first frame: the answer with two citations, the tree folded with the pairs from brick 3, Sources with what wasn't checked | The tree's pairs come from `kasane.json`: a test fails when the pair is swapped |
| 27 | Showing's copy | A copy of the answer leaves out the marks' numbers. The clipboard itself is tested, as in pre-build check 1 |
| 28 | Showing's four acts: mark 1, the root, the second payment, the entry | The dot follows each act. Selecting the entry shows Replay. Escape closes the popover back to its mark |
| 29 | Waiting's question and its four answers | Each answer gives its exact label, its line and its period: both options, Skip and Choose for me |
| 30 | Waiting's proposal: "Working…" for 1000ms, then Post, Don't post or Edit entry | Each branch reads as on the site. Edit entry shows "Enter a memo." on an empty memo. Focus lands on Period, and returns to Edit entry |
| 31 | Waiting's confirmation and its outcome | Send and Don't send each give their exact line, and "Next: Recording". Off-script text leaves the wait open |
| 32 | Waiting's keyboard path after each new turn | After each turn, the next Tab stop is the new turn, and the focus doesn't fight the thread's auto-scroll. This settles the README's open item |

### PR 3e: Recording, and the page whole

| # | Brick | Working looks like |
|---|---|---|
| 33 | Recording's first frame: the proposal and four rows, with the dot on the failed row, which opens in place | The failed row's detail reads exactly. Then the dot goes to Post entry |
| 34 | Post: a new row with a stable `key`, `running`, then `passed` at 1000ms, with its check drawn, and announced | The check is drawn: the row mounts `running`, never `passed` (pre-build check 7). "Posted. Run log updated." is announced once, then emptied. Under reduced motion the mark swaps |
| 35 | Don't post: a `skipped` row, announced | "Not posted. Run log updated." is announced once, then emptied |
| 36 | **The [check]:** which rows are cut at 375px without timestamps | The cut rows are measured and written into the brief. Each one opens in place and is a Tab stop |
| 37 | The page with no JavaScript | With JavaScript off, the five first frames are in order, each under its `h2`, with no bar and no dot |
| 38 | `docs/site.md` gains the page's section, and §10's checklist runs | The checklist's results are in the PR, with what only a person can check listed as still to do |

## Stage 4: retiring `apps/demo` (after the page ships)

| # | Brick | Working looks like |
|---|---|---|
| 39 | ⚠ `export-fixtures.mjs` and what it reads move out of `apps/demo`. Its demo-only outputs go | From the master dataset, the moved script gives no diff in `kasane.json` or the story fixtures |
| 40 | The site's links: the footer reads "Moments", and Home's buttons read "See the five moments", all to `/moments` in the same tab. `external.demo` and `DemoAction` change with them | `pages.spec.ts` asserts the new labels and hrefs, with no `target`. Nothing in `apps/site` names `demo.tabularui.com` |
| 41 | The docs: `README.md`, `tools.md`, `packages/ui/README.md`, `docs/site.md` and `CLAUDE.md`'s file structure stop pointing to `apps/demo` | A grep for `apps/demo` and `demo.tabularui.com` finds only history: the failure log, `docs/reviews/` and these notes |
| 42 | ⚠ `demo.tabularui.com` redirects permanently to `tabularui.com/moments`, once the page is live | `curl -I https://demo.tabularui.com` returns a 308 to `/moments`, and a deep path redirects too |
| 43 | ⚠ `apps/demo` and its Vercel project are deleted, with the owner's approval at the time | `pnpm lint`, `pnpm build` and `pnpm test` pass from a clean clone, in CI's order. The workspace has no `apps/demo`. The redirect from brick 42 still works |

## Conclusion

- 43 bricks in four stages. Each stage goes to `main` as its own PR, and the page goes in five.
- First: `Tool`'s `stopped` state. It needs `ToolGroup` to stop reading a stopped run as done, and the summary after a stop needs copy, both settled in its PR.
- Nothing touches authentication, a database or a real payment. The care goes to the master dataset (bricks 2 and 39) and to production hosting (42 and 43).
- After the page is built: **Quick clarity check** and **Heuristic critique**.
