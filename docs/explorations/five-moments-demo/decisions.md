# Five-moments demo: decisions across every moment (2026-11-27)

These override anything in the per-moment flow maps that says otherwise.

## Settled with the owner, 2026-11-27

1. **The nudge mark: a still ink dot.** A small solid dot in the ink of the primary action, beside the next control. It's not `StatusDot`'s ochre, which means "waits on you", and it adds no hue. It appears in place after the visitor's last click and **never loops or pulses**. Hidden text names the next step for screen readers ("Next: pick a question"). This replaces every "pulsing dot" in the maps, and Asking's assumption that the pulse stops after a few cycles.
   *Why:* the site's Motion page says "Waiting doesn't pulse" and "nothing loops but work in progress" (`apps/site/src/routes/motion.tsx`).
2. **Reduced motion: the visitor's acts stay, and what follows each one lands whole.** *(Sharpened 2026-11-28, owner, from the state inventory's finding 1.)* Every scene opens on its first frame and waits for the visitor, as it does with motion. Whatever the agent does after an act appears at once, as that response's rest frame, with no timed steps between: Thinking's Run shows the settled turn, folded. Waiting goes from an answer straight to the next wait, with no "Working…". Recording's new row arrives passed, and its mark swaps without being drawn. Replay goes back to the first frame. Nothing slides, fades or spins. This replaces Asking decision 10 and Thinking decision 3 (keep the timed steps).
   *Why:* `docs/site.md` §6 ("Reduced motion: the rest frame only. Replay jumps to the rest frame.") is written for specimens that play by themselves. Read literally in a scene the visitor drives, each scene would open finished, with nothing to do. The site's own interactive card, the Agent block, already keeps the press and shows its result at once. `apps/site/tests/quality.spec.ts` checks that nothing animates under reduced motion, and the demo's test will check the same, plus that each act's result is in place at once.
   *Cost, accepted:* a visitor with reduced motion never sees Thinking's in-progress states ("Thinking…", "Reading …"). The settled turn still shows what they became: "Thought for 4s" and "Read 1 of 2 files".
3. **Run timing: whole parts, 5s or less.** Each part arrives whole, as one step of the run: the reasoning line, each read, the answer, each plan step. Nothing appears letter by letter. Every scene's run is 5s or less (Thinking's 10–12s assumption is gone). Waiting's "Working…" between waits still fits.
   *Why:* §6 ("A run is 5 seconds or less and never loops") and the Motion page ("Text that has arrived is shown. No typewriter over a reply that is already here.").

## Settled from the site's own decisions (no new call needed)

4. **Edit entry (Waiting R6 flag): put it back, as the site already decided it (2026-10-26, owner).** Edit entry turns the entry's period and memo into `Field` and `Input`, with Done and Cancel. Done returns to the proposal, still waiting for Post. The amount stays read-only, with a line saying why: it's the duplicate's, from the data. Focus goes to the period field on Edit, and back to Edit entry on Done or Cancel. Source: `docs/site.md` (the Agent block card) and `Proposal` in `apps/site/src/specimens.tsx`. The site's proposal also writes a `RunLogRow` under it on Post or Don't post (`passed` or `skipped`), which hands Waiting on to Recording.
5. **What the demo claims (Waiting R9 flag): there's no conflict.** The site already shows Post entry live on the Agent block card and Send summary live on the Confirmation card, both approved by the owner on 2026-10-28. "The agent changes nothing" governs conversation copy and Thinking's wording ("reads", not "actions"). It doesn't stop the library's waits from being shown. The demo matches the site.

## Settled with the owner, 2026-11-28, from the state inventory

Items 6 to 14 settle findings 2 to 10 in [`state-inventory.md`](state-inventory.md). Finding 1 sharpened item 2 above. Items 10, 12 and 14 are build rules, which needed no call.

6. **A stop before the answer: the working line becomes "Stopped", in place.** Answers arrive whole (item 3), so in Asking a stop always lands before the answer. The agent's turn stays, and its "Working…" line turns into "Stopped": neutral, with no spinner. Replay appears, and focus returns to the field. This replaces Asking decision 6's "the partial answer stays", which assumed streaming.
   *Why:* it's the treatment Thinking decision 7 gives a stopped read (`Tool`'s `stopped` status), so a stop reads the same in every scene. The turn stays, so the thread still records that the agent was stopped.
7. **Off-script in Asking: the reply points to Replay.** `ChatStarter` shows only while the thread is empty, so after any send its questions are gone. The scoped reply says "This demo answers the three suggested questions. Replay to pick one." The dot goes to Replay, which brings the starter back. This replaces Asking decision 1's "the nudge returns to the first suggestion".
   *Why:* it uses only what exists. A reply that lists the questions as buttons would be a new pattern, a reply with suggested follow-ups, which nothing in `docs/components.md` has.
8. **Edit entry with an empty field: an error under it.** Done stays enabled. Pressing it with the memo or the period empty keeps the form open, shows `Field`'s error with its warning icon ("Enter a memo." / "Enter a period, like 2026-10."), keeps what was typed, and moves focus to the first empty field. In Waiting and Recording alike.
   *Why:* the site's `Proposal` (`apps/site/src/specimens.tsx`) sets the entry from the draft with no check, so an empty memo or period is posted. A disabled Done wouldn't say why it's off, and restoring the old value would undo the visitor's edit without a word. **The site has the same bug,** and it's fixed on the site, not here.

9. **Recording at phone width: the cut rows are controls.** Since #227, a run log row whose name is cut opens in place to the full name. At 375px the two passed reads are cut, so they're tap targets and Tab stops too, with their real names kept. The dot still marks only the failed row. Recording's "a passed row isn't a control" and its Tab path hold on desktop only.
   *Why:* the data stays real, and the scene shows the library's own fix where it matters.
10. **The nudge dot in forced colours: `forced-colors:bg-[CanvasText]`.** A build rule, with no call needed: it's how `StatusDot` keeps its mark, and the failure log says a mark drawn only by `background` is gone in forced colours.
11. **The page is a prerendered route of the site, and `apps/demo` is retired.** The page moves into `apps/site` as one of its routes. Its HTML is each scene's first frame, with no dot until hydration. Without JavaScript it shows the five first frames in order, each under its moment's name, with no bar. It inherits the site's tests on every route: reduced motion, forced colours, no JavaScript, 320px.
   *Why:* `apps/demo` is a client-only Vite app, so its first paint is blank until the script runs, and without JavaScript nothing shows. The site already prerenders, and its tests already hold the rules these decisions lean on.
   *Still open:* the route's path, what happens to the demo's URL and its Vercel project, the site's links to the demo, and `og.png` ([`interview.md`](interview.md), open item 8).
12. **A test for the Storybook labels.** A build rule: the build fails if any label's story id is missing from Storybook's `index.json`, so a renamed story never breaks a link silently.
13. **The bar on a phone scrolls sideways.** Measured in Storybook on 2026-11-28: the five tabs at `--text-sm` need 391px at 375px wide, where 343px is available, and 651px at 200% text. The bar stays one line, in a sideways-scrolling strip with an edge fade on whichever side still hides a tab (Combobox's scroll cue). The active tab scrolls into view. A focus ring within 3px of the strip's edge is drawn inside. It's built in the page, with no change to `Tabs`.
   *Why:* the five stay a timeline. A `Select` would hide that, and numbered tabs would be a new pattern. Each scene's "Next: …" also moves the visitor on.
14. **An error boundary per scene.** A build rule: a scene that fails says "This moment didn't load. Reload the page to try it again." in its own area, and the bar and the other four scenes keep working.

## Settled with the owner, 2026-11-28, for the build brief

15. **The route is `/moments`.** `tabularui.com/moments`, with `#asking` to `#recording` for the moments.
16. **Name tags are always shown, and quiet.** A one-line tag above each component: mono, `--text-xs`, secondary text, with ↗, linking to its Storybook Docs page in a new tab. This settles the interview's open item 4.
17. **Waiting's question: October, or reopen September.** "September is closed. Where should the reversal go?", with "Post it in October" and "Reopen September". Every answer leads to a proposal, and only its period differs (2026-10 or 2026-09). Skip and Choose for me pick October. This replaces Waiting R4's no-proposal branch, which disagreed with the site's proposal: it posts in October while September stays closed.
18. **Asking's three questions:** "Did we pay any supplier invoice twice?", "Explain the H1 operating profit gap" and "Which files can you read?". All three answers come from `kasane.json` as it is.

The brief also corrects two maps against the data, with no call needed. Thinking reads three files, "Read 2 of 3 files", as Recording's log and the site's Tool card do. Showing's tree puts the payments (`PAY-KUS-2608-0002`, `-0003`) in the middle and the entries at the leaves. See [`build-brief.md`](build-brief.md).

## Pre-build checks, run 2026-11-27

Storybook (port 6006) and the site's dev server (5174), driven by one-off Playwright scripts in Chromium at 375×812 (not kept), plus reading the code.

| # | Check | Result |
|---|---|---|
| 1 | The clipboard with a citation mark (Showing) | **Pass.** The real clipboard, after copying the `InlineCitation` Default story's paragraph: "Yes. Invoice MFL-58821 was entered twice and paid twice, $48,216.40 each time. ". The mark is `select-none`, so its "1" stays out. Only a trailing no-break space comes along (the mark's own space), which does no harm |
| 2 | The citation popover at 375px | **Pass.** 296px wide, from 5 to 301 of 375. The story's page scrolls sideways, but that's the story's fixed-width wrapper, not the popover |
| 3 | The proposal entry at 375px (Waiting, Recording) | **Pass, and the DataTable is gone.** The site's proposal, which the demo now reuses (decision 4), shows the entry as two lines of text (memo, then amount and period), not a `DataTable`. Waiting R6's "two-line entry in a DataTable" is replaced by it. At 375px nothing overflows: Don't post and Edit entry share a line, and Post entry wraps under them. Edit entry fits, and focus lands on Period |
| 4 | `RunLogRow` at 375px with the demo's names | **Fail: a library bug, not a demo one.** The name column gets about 140px. `read supplier_invoices_fy2026_h1.csv` needs 238px, and `read bank_export_kjp_2026-09.csv` needs 211px. Both truncate with no title and no tooltip, so on a phone the full name can't be read at all. It breaks the failure-log rule "Truncated text needs a way to be read, and a tooltip never opens on touch." The failed row's name can be read in its opened detail. Passed rows have no way |
| 5 | Waiting's keyboard path after a new turn | **Pass in the code; confirm in the built demo.** The outcome takes focus. The next agent turn is appended after it in DOM order, so it's the next Tab stop. `ChatThread`'s scroller (`autoScroll`) follows new content while the reader is at the bottom. To confirm once built: focus landing on the outcome doesn't fight the auto-scroll in a short scene |
| 6 | Whether Don't post still leads to the recovery request | **Yes (owner, 2026-11-27), as recommended.** The duplicate payment left the account whether or not the reversal is posted, so asking for the money back stands on its own. It's a separate action with its own permission. The agent's turn says the entry wasn't posted. Both branches keep reaching the Confirmation, so every visitor sees all three waits |
| 7 | The check mark is drawn on Post's new row (Recording) | **Pass, with one build rule.** `useTickOnPass` draws the check only when the same mounted badge goes from a working status (`running`) to `passed`. Build rule: the posting row mounts `running` with a stable `key` and then changes to `passed`. Never mount it already passed. Under reduced motion `tickIn` is `motion-safe`, so the mark swaps, as the rest-frame rule needs |

## Still open

- **Showing:** `AttachmentRow`'s "the file name is the link" is shown in no scene (Showing R5).

## Settled since the checks

- **Truncation (check 4): fixed in the library, 2026-11-27.** `RunLogRow` in pascochen/tabular-ui#227: a cut name shows in a tooltip on hover and keyboard focus, and the row opens in place to the full name (`LongNames` story, `run-log-row.spec.ts`). The seven other components that truncated with no tooltip in pascochen/tabular-ui#228: `AttachmentRow` opens in place as `RunLogRow` does, `LineageTree` opens a line under the row with the full name, `AgentCard`'s finding takes a tooltip and its link opens the finding on touch, `AccountMenu`'s header wraps, `Select` and `Combobox` wrap an option too long for the list, and `FilterChip` never cut. The demo uses `AttachmentRow` and `LineageTree`, so it inherits both fixes.
- **Check 6: Don't post still leads to the recovery request.** The owner approved the recommendation, 2026-11-27.
