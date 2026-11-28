# Five-moments demo: state inventory (2026-11-28)

Method: State inventory (UX + AI library), with Ileana Marcut's AI product principles as the bar.

- **Screen:** the five-moments demo page: a `Tabs` bar of moments across the top, the active moment's one line under it, and one scene below. The scenes are Asking, Thinking, Showing, Waiting and Recording.
- **Platform:** the web. Desktop and a 375px phone, with mouse, touch, keyboard and screen reader, in dark and light.
- **Main job:** a visitor (a designer first, then an engineer or a recruiter) plays each moment and leaves finding the agent components intuitive, smooth and minimal, with a link from each component to Storybook.

Everything below follows the five flow maps and [`decisions.md`](decisions.md), which win where this file and they disagree, until the findings at the end are settled. **[assumed]** marks a state that rests on something not yet decided. **[check]** marks something to measure in the built page. **Finding** marks a state the maps don't handle yet. The findings are collected in §4.

## 0. Rules every state follows

These hold in every state below, so the tables don't repeat them.

- **The nudge.** A still ink dot beside the next control, and never a pulse. Hidden text beside the control names the step ("Next: pick a question"). It's read when the visitor reaches the control and isn't a live region, so it never interrupts. It moves only after the visitor acts, and it goes when the scene is done.
- **Reduced motion.** Each scripted response lands whole, as its rest frame, with no timed steps. Spinners stand still. Nothing slides or fades. Replay jumps to the first frame. **[assumed]** See finding 1: this is how `decisions.md` item 2 reads in a scene the visitor drives.
- **Automated browser** (`navigator.webdriver`). As under reduced motion, so captures are the same every time.
- **Timing.** Every run is 5s or less. Parts arrive whole, never letter by letter.
- **Focus.** A scene never takes focus when it opens: focus stays on the tab the visitor picked. After an act, focus goes where the component sends it, and it's never dropped.
- **Announcements.** One per change, held and then emptied. The thread is `role="log"`, so a new turn is read.
- **Colour.** No state is shown by colour alone. Each status carries its icon and its label, and the nudge is a shape with hidden text.
- **Copy.** Minimal, plain, in the agent-voice rules. The words aren't what's on show.

## 1. Page states

| State | What the visitor sees | How they move on | Accessibility |
|---|---|---|---|
| **First paint, before script** | The default scene's first frame, with no nudge dot. **[assumed]** The page is prerendered, as the site is. If it's a client-only Vite build, as `apps/demo` is today, this state is a blank page, which breaks "never show a blank". | The page hydrates, and the dot appears | The failure log: a state only script can clear never reaches server HTML. So nothing hides until the client acts, and the controls look the same before and after |
| **No JavaScript** | **Finding 7.** The five first frames in order, each under its moment's name, with no `Tabs` bar. Read top to bottom, they're the run. The labels still link to Storybook | — | Headings for each moment, so the run can be navigated by heading |
| **Default (no fragment)** | Asking, at its first frame. **[assumed]** Asking is the default | Pick a moment in the bar | The active tab is `aria-selected`. Focus isn't moved |
| **Deep link** (`#thinking`, …) | That scene, at its first frame. An unknown fragment opens Asking and rewrites the fragment | — | Test it by loading it from another URL (failure log). A view lands its own fragment on mount |
| **Switching moments** | The other scene, as the visitor left it. A run that was in progress is finished on return | Back to any moment | Arrow keys move through the bar (`Tabs`). The scene isn't announced, and the tab's name is enough |
| **Reload** | Every scene back at its first frame | — | — |
| **Tab hidden mid-run** | When they come back, the run picks up where it was and finishes. Elapsed figures count from their start, so they stay true | — | — |
| **Offline, after load** | Every scene still works, since nothing is fetched. A Storybook link opens a new tab that fails, and that's the browser's own message | Come back online | — |
| **Slow load** | The first frame from the server, with no dot until hydration (the first row) | — | Nothing announced. There's no spinner at page level |
| **A scene fails** (script error) | **Finding 10.** That scene's area says "This moment didn't load. Reload the page to try it again." The bar and the other four scenes still work | Reload, or pick another moment | The message is `role="alert"`. Focus isn't moved |
| **A Storybook label points to a missing story** | **Finding 8.** Storybook's own "not found" in the new tab | — | Prevent it rather than design it: a test that every label's story id is in Storybook's `index.json` |
| **Phone, 375px** | The bar holds five tabs. **[check]** Whether "Asking Thinking Showing Waiting Recording" fits at `--text-sm`. If it doesn't, the list scrolls sideways with an edge mask, and never wraps to two lines | Swipe the bar | Each tab stays at least 24px tall (WCAG 2.5.8) |
| **Text at 200%** | Rows and controls grow to fit their text (§7.6). The bar scrolls, as on a phone | — | WCAG 1.4.4. **[check]** No text is clipped in any scene |
| **Forced colours** | **Finding 6.** The nudge dot is drawn with a border or `forced-colors:bg-[CanvasText]`, as `StatusDot` does. A dot drawn only by `background` disappears | — | The failure log: a mark drawn only by `background` is gone in forced colours |
| **Dark or light** | The page follows the system. **[assumed]** Whether it has a toggle, as the site does | — | Both modes measured by `pnpm --filter tabular-ui contrast`. The dot's ink meets 3:1 against the canvas in each (WCAG 1.4.11) |

**Not applicable, and why.** *Permission denied:* the page asks for no browser permission. The paperclip attaches a sample file without opening the OS picker, and copying is the visitor's own act. *No results after a filter:* no scene has a filter. *Too much data:* the data is fixed. The one way a scene grows is off-script messages, which `MessageScroller` handles and Replay clears. *Stale or cached:* the scenes fetch nothing. A cached page after a deploy is covered by the Storybook-link test.

## 2. Scene states

Each scene has the same skeleton. A **first frame** with the dot on the first act. **In-progress** states while the agent responds. One or more **partial** states. An **error** state, when one belongs to the moment. And a **done** state with Replay and the next moment. Off-script input, typed into the composer, gets the scoped reply in every scene except Waiting (§2.4).

### 2.1 Asking

| State | What the visitor sees | How they move on | Accessibility |
|---|---|---|---|
| **First frame** | `ChatStarter` (one line, three questions) above `ChatComposer`, with the CSV attached and no badge. The dot is on the first question | Pick a question, or type one | The dot's hidden text: "Next: pick a question". Nothing is focused |
| **Draft** | The question fills the composer, not sent. The starter hides. The dot moves to Send | Send, edit the draft, or clear it (the starter returns) | Focus moves to the field (`fill`). Send is reachable with Tab, and Enter sends |
| **Working** | The question as a user turn with its file. A new turn, "Working…" with a `Spinner`. Send becomes Stop | Wait (5s or less), or Stop | The thread is `aria-busy` until the answer lands, then the finished turn is read once |
| **Answered** (done) | The answer in an `AgentBlock` (orchid rail, "AI"). Replay and "Next: Thinking". The dot goes | Replay, Next, or a follow-up (scoped reply) | Focus returns to the field (component). The answer is read as a new turn |
| **Stopped** (partial) | **Finding 2.** The answer arrives whole, so a stop always comes before it. The block shows "Stopped." and "stopped" in its meta line. Replay appears | Replay | Focus returns to the field. "Stopped." is read as the turn |
| **Off-script** (error) | The visitor's text as a user turn, then the scoped reply: "This demo answers the three suggested questions." **Finding 3.** The starter has gone, since it shows only on an empty thread, so the dot has nowhere to return. Proposed: the reply ends with the three questions as `Button`s, and the dot goes to the first. Picking one fills the composer, as the starter does | Pick one of the three, or Replay | The reply is read as a new turn. The three buttons are its last Tab stops |
| **No file** | The visitor removed the CSV and sent. The agent's turn: "There's no file to read. Attach one with the paperclip." | Paperclip, then send again | The removed file's row is announced gone (`AttachmentRow`) |
| **Re-attaching** (loading) | The sample CSV, with its badge at RUNNING and progress, clearing after about 1s **[assumed]**. Send stays disabled while it runs | Wait. Send enables | The badge's label says why Send is off. Progress is `aria-valuenow` |
| **Long content** | At 375px a question may be cut in the starter. Picking it fills the composer with the whole question, so it can always be read | — | `ChatStarter`'s labels use `TruncatedText` with `showOnControlFocus` |

### 2.2 Thinking

| State | What the visitor sees | How they move on | Accessibility |
|---|---|---|---|
| **First frame** | The question as a user turn. No agent turn yet. A Run `Button`, with the dot | Run | "Next: run the agent". Nothing is focused |
| **Running** (loading) | An `AgentBlock` opens. `AgentReasoning` folded, "Thinking…" with a spinner. The reads arrive under it, each whole, one `Tool` line at a time. The dot moves to the reasoning line as soon as it exists. Send becomes Stop. All of it is 5s or less | Open the reasoning, open the reads, or Stop | Live regions as the components hold them: "Thinking", then "Thought for 4s", the failure as it lands, the group's summary. Each is held and then emptied |
| **Failed read** (the moment's error, scripted) | The bank export's line in place, always open: "Couldn't read the columns in `bank_export_kjp_2026-09.csv`: it has no header row." and "I'll take both payments as the invoice file records them." The group: "Read 1 of 2 files" | Nothing to fix: it says what happens next. Open the reads | `XCircle` and the word "Couldn't" carry it, not the colour. Announced once, as it lands |
| **Stopped** (partial) | The block's meta: "stopped". A read that was running reads "Stopped reading …", neutral, with no spinner. **The library change from Thinking decision 7 (a `stopped` status on `Tool`) comes before the build.** Replay | Replay | The stopped line is announced once. Focus returns to the composer |
| **Settled** (done) | The answer, then `AgentPlan` with every step (no buttons). The dot stays on the first fold not yet opened. Once both are open, Replay and "Next: Showing" | Open what's left, Replay, Next | The plan's `aria-busy` clears. Its title is a heading |
| **Under reduced motion** | Run lands the settled turn at once, with everything folded. The dot goes to the reasoning line | As above | One announcement for the settled turn, not one per step |
| **Long content** | At 375px long file names wrap in the `Tool` lines, with the caret and spinner held to the first line. The plan's steps wrap | — | — |

### 2.3 Showing

Showing has no run and no error state, by design. "What wasn't checked" is the honest gap, and it's read, not handled.

| State | What the visitor sees | How they move on | Accessibility |
|---|---|---|---|
| **First frame** (at rest) | The question, then the settled answer with citation mark 1. A folded `LineageTree` and `Sources`: two numbered files and two not-checked lines. The dot is on mark 1 | Open the citation | The mark is named "Source 1: supplier_invoices_fy2026_h1.csv". "Next: open the source" |
| **Citation open** | A `Popover`: the figure, the file in mono, and the locator "API-KUS-2607-00007 and API-KUS-2607-00011". The dot moves to the lineage's caret | Escape, click outside, or the caret | Focus goes into the popover. Escape returns focus to the mark |
| **Tracing** (partial) | The tree opened one or two levels down, indented 12px a level. The dot is on the next caret on the path | The next caret | Each caret's `aria-expanded`. The tree's nesting comes through its lists |
| **Entry reached** (done) | The invoice entry selected and tinted. Replay (folds the tree, closes the popover, clears the selection) and "Next: Waiting" | Replay, Next | The selected node is announced as current |
| **Out of order** | A name selected before its caret, or the reads opened first. The dot goes to whatever on the path is still unopened | — | — |
| **Long content** | At 375px a model name or file name is cut. It shows whole in a tooltip on hover and keyboard focus, and on touch the row opens in place to it (`LineageTree`, `AttachmentRow`, since #228) | Tap the row | `TruncatedText` with `showOnControlFocus` |

### 2.4 Waiting

Off-script input doesn't get the scoped reply here. A wait stays open until it's answered, and typed text never answers it (Waiting R10).

| State | What the visitor sees | How they move on | Accessibility |
|---|---|---|---|
| **First frame: a question waits** | The agent's turn, "AI · Awaiting your answer". `Question`: "September is locked. Where should the correction go?", two options with their consequence lines, then Skip and Choose for me. The dot is on the question as a whole, never on one option | Answer, Skip, or Choose for me | "Next: answer the agent". The options are a group with a name |
| **Resuming** (loading) | The controls give way to "Answered by you: Reopen September." Then a new turn, "Working…", for about 1s | Wait | Focus moves to the outcome, so the answer is read back. The new turn is read when it lands |
| **A proposal waits** | `AgentBlock`, "AI · Awaiting review", meta "proposed 14:22". The entry as two lines (memo, then amount and period). Don't post, Edit entry, Post entry. The dot is on the actions | Post, Don't post, or Edit | The new turn's actions are the next Tab stops after the outcome |
| **Editing the entry** | Memo and Period as `Field`s, with the amount read-only and a line on why. Cancel, Done | Done, or Cancel | Focus goes to Period on Edit, and back to Edit entry on Done or Cancel |
| **An empty field** (error) | **Finding 4.** The site's edit accepts an empty memo or period and posts it. Proposed: Done stays enabled, and pressing it with a field empty shows `Field`'s error under it: "Enter a period, like 2026-10." / "Enter a memo." What was typed is kept | Fill the field, or Cancel | Focus moves to the first field with an error. The error is tied to its input (`aria-describedby`, `aria-invalid`), with its icon as well as its colour |
| **Posted / Not posted** | "Posted once, by you." and "AI · Posted". Or "Not posted. The entry stays here." and "AI · Not posted". Then a resume to the confirmation | Wait | Focus to the outcome |
| **No proposal** (Keep locked or Skip) | The agent's turn: it posts nothing, keeps September locked and lists the amount for review. Then a resume to the confirmation | Wait | Read as a new turn |
| **A confirmation waits** | `Confirmation`, "AI · Awaiting confirmation": "Send a recovery request to the supplier?", what changes, who it reaches. Don't send, Send request | Send, or Don't send | The dot's text: "Next: decide on the request" |
| **Done** | "Sent once, by you. The next send asks again." or "Not sent. The request stays here." Replay (back to the question, to try the other branch) and "Next: Recording" | Replay, Next | Focus to the outcome |
| **Typed while a wait is open** | The visitor's message as a user turn, then the scoped reply, and the wait stays open above it | Answer the wait | The reply is read. The wait's controls keep their place in Tab order |
| **Nothing happens** | The wait waits. No countdown, no auto-run | — | — |

### 2.5 Recording

| State | What the visitor sees | How they move on | Accessibility |
|---|---|---|---|
| **First frame** | The waiting proposal, and under it four `RunLogRow`s: two reads passed, the bank export failed and closed, the proposal proposed (agent rail). The dot is on the failed row | Open the failure | "Next: open the failed step" |
| **Failure open** | The error in mono, in place under the row: "Couldn't read the columns in `bank_export_kjp_2026-09.csv`: it has no header row." The rows below move down, and the reader's place stays. The dot moves to Post entry | Post, Don't post, or Edit | The row's `aria-expanded`. Focus stays on the row |
| **Posting** (loading) | "AI · Posted", "posted by you", and the actions go. A new row `post reversal MFL-58821` arrives **running** | Wait, about 1s | Focus goes to the control that replaces Post, as on the site |
| **Posted** (done) | The new row becomes **passed**, and its check is drawn in. Replay and "Start again: Asking" | Replay, or back to Asking | One announcement: "Posted. Run log updated." The new row mounts running with a stable `key`, so the tick is drawn (check 7) |
| **Not posted** (done) | "AI · Not posted", "declined by you", and a **skipped** row naming the invoice | Replay, or back to Asking | The same announcement form: "Not posted. Run log updated." |
| **Editing the entry** | As in Waiting, empty-field error included | — | As in Waiting |
| **Under reduced motion** | The new row arrives passed, and the mark swaps without being drawn | — | — |
| **Phone, 375px** | **Finding 5.** Since #227, a row whose name is cut opens in place to the full name. At 375px the two passed reads are cut, so they're controls too. The map's "a passed row isn't a control" and its Tab path (the failed row, then the proposal's actions) hold on desktop only | Tap any cut row | Each cut row is a Tab stop with `aria-expanded`. The dot still marks only the failed row |
| **Copying the log** | The rows copy as plain text, an open row's error included | — | `identifier-copy.spec.ts` |

## 3. AI principles this inventory leans on

- **5, recovery and repair:** every wait can be declined, every edit cancelled, and every scene replayed. The empty-field error keeps what was typed.
- **3, honesty about uncertainty, and 4, show your work:** the failed read says what happens next. Sources says what wasn't checked.
- **13, balance initiative:** only Thinking runs by itself, and only after Run. Every other change follows an act of the visitor's.
- **20, clarify when the AI is involved:** every agent turn carries the orchid rail and an "AI · …" label, in every state, including Stopped and the scoped reply.

## 4. Findings to settle before the build brief

1. **What reduced motion means in a scene the visitor drives.** `decisions.md` item 2 says "each scene shows its rest frame at once". Read literally, Asking would open already answered and the visitor would have nothing to do. This inventory reads it as: each scripted response lands whole, at once, after the act that starts it. The site's `quality.spec.ts` checks rest frames on its routes, so confirm the demo's reading, and what its test will check, with the owner.
2. **Stopped, now that parts arrive whole.** Asking decision 6 kept "the partial answer". With no streaming, a stop always comes before the answer, so the block would be empty. Proposed: "Stopped." as the block's one line.
3. **Off-script in Asking has nowhere to send the dot.** `ChatStarter` shows only while the thread is empty, so after any send it's gone. Proposed: the scoped reply ends with the three questions as `Button`s. This needs a check that it doesn't become a new pattern (a reply with suggested follow-ups), and that `docs/components.md` doesn't already have one.
4. **Edit entry accepts empty fields.** The site's `Proposal` (in `apps/site/src/specimens.tsx`) sets the entry from the draft with no check, so an empty memo or period can be posted. It's a site bug as well as a demo state. Proposed: `Field`'s error on Done, and the draft kept.
5. **Recording's keyboard path at phone width.** After #227 the cut passed rows are controls. Update Recording's map, and decide whether the dot ignores them, as proposed.
6. **The nudge dot in forced colours.** It needs `forced-colors:bg-[CanvasText]` or a border, as `StatusDot` has.
7. **Prerender, and the no-JavaScript page.** The demo is a client-only Vite app today. The first paint is blank until script runs. Decide whether the new page is prerendered like the site, and whether without script it shows the five first frames in order.
8. **A test for the Storybook labels.** Every label's story id must exist in Storybook's `index.json`, or a renamed story breaks a link silently.
9. **The bar at 375px and at 200% text.** Measure whether the five tabs fit, and give the list a sideways scroll with an edge mask if they don't.
10. **An error boundary per scene.** One failing scene says so in its own area, and the other four keep working.

## Conclusion

- The page has 15 page-level states and between 6 and 11 per scene, each designed above with what's seen, the way on, and how it's announced.
- Three states the maps miss come from the components themselves: a stop before a whole answer, an off-script reply with no starter left, and an entry posted with empty fields.
- Two come from this week's library work: Recording's cut rows are controls at phone width (#227), and the nudge dot must survive forced colours, as `StatusDot` does.
- Four are page-level and need a build decision: prerendering and the no-JavaScript page, the Storybook-link test, the bar's width, and an error boundary per scene.
- Finding 1 (reduced motion in a driven scene) changes the most states, so settle it first.
- Next methods: **Build brief (spec-first)**, then **Break into bricks**.
