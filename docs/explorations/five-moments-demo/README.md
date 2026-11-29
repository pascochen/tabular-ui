# Five-moments demo: planning

2026-11-27. The owner wants to replace the Kasane demo (`apps/demo`) with a page of the five moments of an agent run: Asking, Thinking, Showing, Waiting and Recording. Each moment is an interactive scene, where the visitor can see how the agent runs. These are the planning notes, decided with the owner. The page to build is [`build-brief.md`](build-brief.md). **The page is built** at `/moments` on the site (2026-11-29, `bricks.md` stages 1 to 3). Retiring `apps/demo`, stage 4, is next.

Methods from the UX + AI library (Ileana Marcut) were run in this order, with her AI product principles as the standing bar:

1. **Interview me to sharpen an idea**: [`interview.md`](interview.md)
2. **Full flow mapper**, one map per moment: [`asking.md`](asking.md), [`thinking.md`](thinking.md), [`showing.md`](showing.md), [`waiting.md`](waiting.md), [`recording.md`](recording.md)
3. **State inventory**, the page and all five scenes, with ten findings, all settled on 2026-11-28: [`state-inventory.md`](state-inventory.md)
4. **Build brief (spec-first)**: the page to build, with every string and figure, the data model and the definition of done, all approved on 2026-11-28: [`build-brief.md`](build-brief.md)
5. **Break into bricks**: the build in 43 steps and four stages, each with its check, and the bricks that need extra care: [`bricks.md`](bricks.md)

Still to run, on a working draft: **Quick clarity check** and **Heuristic critique**.

## Read the decisions first

[`decisions.md`](decisions.md) holds the decisions that apply to every moment, and **it overrides the maps where they disagree**. It covers the nudge mark (a still ink dot, never a pulse), reduced motion (the acts stay, and each result lands whole), run timing (whole parts, 5s or less), Edit entry, where the page lives (a prerendered route of the site), and the pre-build checks with their results. Three of those decisions reverse ones made earlier in the maps, after the site's own rules were found: `docs/site.md` §6 and the Motion page.

## The page

- **Layout B: one bar of moments across the top**, rather than a rail down the left. The five moments are one run in order, so a bar read left to right is a timeline. A pinned side rail is the product chrome the page is meant to drop. A rail costs every pane about 200px. And on a phone a rail would fold into a bar anyway. The bar is the foundational `Tabs`, horizontal, and on a phone it scrolls sideways. The active moment's one line from the site sits under the bar.
- **One scene on screen at a time.** The five scenes are independent, so a visitor can jump to any moment, and each scene keeps its state while the page is open.
- **The visitor sets the pace.** A still ink dot marks the next thing to do, and nothing moves until they act. The exception is Thinking: there the agent works on its own after Run, and the visitor's clicks open what it did.
- **Component names are labelled on each scene**, each linking to its Storybook page in a new tab (↗).
- **Interaction over copy.** The words in a scene are kept to the minimum. The agent-voice rules still apply.
- **One story across the scenes, with no scene depending on another:** the duplicate KUS invoice MFL-58821, the failed bank-export read, the reversal proposal and its run log.

## What is still open

- `AttachmentRow`'s "the file name is the link" appears in no scene ([`showing.md`](showing.md), R5).
- ~~Waiting's keyboard path after each new turn passes on reading the code. Confirm it in the built demo.~~ Settled in #238 (brick 32): after each turn, the next Tab stop is the new turn, and `moments.spec.ts` checks it.
- ~~`ToolGroup` would read a stopped run as done, and the summary after a stop has no copy yet.~~ Settled in #232 (brick 1): a stopped group is `stopped`, and its line is the stopped call's own words, so it needs no new copy.
- Retiring `apps/demo` is decided (`build-brief.md` §7): `demo.tabularui.com` redirects to `/moments`, the site's links become "Moments" in the same tab, the fixture export moves out before the app and its Vercel project are deleted, and the page uses the site's `og.png`. It's one PR after the page ships.
