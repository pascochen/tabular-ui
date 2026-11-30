# Five-moments page: build brief (2026-11-28)

Method: Build brief (spec-first), UX + AI library.

This is the spec to build from. It gathers the five flow maps, [`decisions.md`](decisions.md) and [`state-inventory.md`](state-inventory.md) into one buildable page, with the exact copy and data.

- **Where it disagrees with the maps,** this brief wins, and the reason is given in place.
- **The state inventory still holds** for every state's accessibility detail. This brief points to it rather than repeating it.
- **Every string and detail is approved** (owner, 2026-11-28). The one item marked **[check]**, a measurement to take in the built page, was measured on 2026-11-29 (§3.5).

## 1. Overview

- **Who:** designers first, then engineers and recruiters, visiting tabularui.com.
- **Their job:** see how Tabular UI's agent components behave at each moment of one agent run, and reach each component's Storybook page.
- **The goal:** they leave finding the agent components intuitive, smooth and minimal. The interaction is what's on show, not the copy.
- **What it replaces:** the Kasane demo, `apps/demo`, which is retired (`decisions.md` item 11).

### Where and how it's built

- **The route:** `/moments` on the site, in `apps/site`, added to `src/routes.ts` as `route('moments', 'routes/moments.tsx')` and prerendered with every other route (owner, 2026-11-28). Each moment has a fragment: `#asking`, `#thinking`, `#showing`, `#waiting`, `#recording`.
- **Imports:** the page imports `tabular-ui` as any app does, never by path into `packages/ui/src`.
- **Data:** every figure, ID and file name comes from `apps/site/data/kasane.json` through `src/data.ts`, as on the rest of the site. Nothing in `src/` types a figure. The strings in this brief that hold data show where it comes from, as `{expression}`.
- **No backend.** All state is in memory, in the page. Nothing is fetched, and there's no randomness and no AI. Each scene is a script.
- **Reuse:** the site's `Proposal` (in `src/specimens.tsx`) moves to its own module and serves the site's Agent block card, Waiting and Recording. It takes the period as a prop and carries #231's empty-field fix. The site's own `money`, `numberWord` and `fileNamed` helpers format and check the data.

## 2. User flow

### The page

| Step             | The visitor                                     | The page                                                                                                                                                                              |
| ---------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Arrive           | Opens `/moments`, or `/moments#{moment}`        | The site's nav, the page's heading, the bar of moments, the moment's line, then the scene at its first frame. With no fragment, or an unknown one, it opens Asking and sets `#asking` |
| Pick a moment    | Clicks a tab, or uses the arrow keys in the bar | The scene swaps. The fragment changes with `replaceState`, so Back leaves the page rather than stepping through tabs. A scene keeps its state while the page is open                  |
| Play a scene     | Follows the dot                                 | The scene's flow (below)                                                                                                                                                              |
| Finish a scene   | Reaches its last act                            | Replay and "Next: {moment}" appear                                                                                                                                                    |
| Next             | Clicks "Next: Thinking"                         | The bar moves to that moment, and focus goes to its tab                                                                                                                               |
| Replay           | Clicks Replay                                   | The scene goes back to its first frame, and focus goes to the scene's first control                                                                                                   |
| Open a component | Clicks a name tag                               | Its Storybook Docs page opens in a new tab                                                                                                                                            |
| Leave            | Navigates away or reloads                       | All state is lost. A reload opens every scene at its first frame                                                                                                                      |

### The scenes

Each scene's acts and responses are in §3, in order. The rules that apply to all of them:

- **The dot** marks the next act and moves only after an act (`decisions.md` item 1). When the visitor acts out of order, it goes to the next act still undone.
- **Runs:** a response to an act arrives in whole parts, on the timings given, and every run is 5s or less.
- **Under reduced motion,** the visitor's acts stay, and each response lands whole at once (`decisions.md` item 2).
- **Under `navigator.webdriver`,** it behaves as under reduced motion.
- **Off-script:** text typed into a composer and sent gets the scoped reply. In Waiting, the open wait stays open.
- **The placeholder:** Asking's reads "Ask about {kasane.company.name}’s books…". In Thinking, Showing, Waiting and Recording it reads "This moment answers one question" (owner, 2026-11-29, from the heuristic critique), so the limit shows before anyone types.
- **Stop** turns the working line into "Stopped" in place (`decisions.md` item 6).

## 3. Screens and content

### The page frame

| Element            | Content                                                                                                                                                                                                                                                                                                                                                                                               | Notes                                                                                                                                                                                                                                                                                                                                                    |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `<title>`          | "Moments · Tabular UI"                                                                                                                                                                                                                                                                                                                                                                                | The site's pattern, "{Page} · Tabular UI", as every route's `meta` has it                                                                                                                                                                                                                                                                                |
| Heading (`h1`)     | "Moments"                                                                                                                                                                                                                                                                                                                                                                                             |                                                                                                                                                                                                                                                                                                                                                          |
| One line under it  | "One agent run on the books of {kasane.company.name}, a fictional printer maker. Each moment starts fresh and waits for you."                                                                                                                                                                                                                                                                         | "Starts fresh" added 2026-11-29 (owner), after the heuristic critique: each scene opens at its own first frame, so a decision made in one isn't in the next. Kasane named the same day (owner): people land here from the old demo host, without Home's introduction. It read "One agent run, in five moments. Each one starts fresh and waits for you." |
| The bar            | `Tabs`, horizontal, five triggers: "Asking", "Thinking", "Showing", "Waiting", "Recording"                                                                                                                                                                                                                                                                                                            | Below 391px of room, the list sits in a sideways-scrolling strip with an edge fade on whichever side hides a tab (`decisions.md` item 13)                                                                                                                                                                                                                |
| The moment's line  | The `line` from `moments` in `src/content.ts`, exactly: "Suggested questions, the box you type in, and the conversation." / "The agent’s plan and reads, as it works." / "What an answer rests on, down to the entry." / "Where the run stops until you answer or approve." / "The run’s log and where it stands."                                                                                    | `--color-text-secondary`                                                                                                                                                                                                                                                                                                                                 |
| The scene          | One `ChatThread` above one `ChatComposer`, in a bordered frame the width of Home's Agent block card                                                                                                                                                                                                                                                                                                   | The composer sits in every scene, idle unless the scene uses it                                                                                                                                                                                                                                                                                          |
| The scene's footer | Replay: `Button` `variant="outline"` `size="sm"`, text "Replay", accessible name "Replay {Moment}". Next: `Button` `variant="ghost"` `size="sm"`, "Next: {Moment}", with Phosphor `ArrowRight`. Recording's reads "Start again: Asking", with a link "Browse components" beside it, to `/#components` in the same tab (`buttonVariants` ghost, small; added 2026-11-29, after the heuristic critique) | Hidden until the scene is done, or until a Stop. Their space is held, so nothing jumps                                                                                                                                                                                                                                                                   |

**Name tags.** A tag sits on one line above each component it names, and is always shown (owner, 2026-11-28).

- **Look:** mono, `--text-xs`, `--color-text-secondary`, with "↗" after the name. It's a link, `href={storybookDocs(name)}` from `src/component-list.ts`, opening in a new tab.
- **Accessible name:** "{Name} in Storybook (opens in a new tab)". The "↗" is `aria-hidden`. This is the site's form for every link to another site (`ExternalMark`, `docs/site.md` §11, held by `quality.spec.ts`); it replaced "{Name} in Storybook, opens in a new tab" (owner, 2026-11-29, in #236).
- **The tags in each scene:**
  - **Asking:** ChatStarter, ChatComposer, AttachmentRow, ChatThread, AgentBlock.
  - **Thinking:** AgentBlock, AgentReasoning, Tool, AgentPlan.
  - **Showing:** InlineCitation, LineageTree, Sources, AttachmentRow.
  - **Waiting:** Question, AgentBlock, Confirmation.
  - **Recording:** AgentBlock, RunLogRow, StatusBadge.

**The nudge dot.**

- **Look:** a 6px round dot (`--radius-full`) filled with `--color-fill-interactive`, with `forced-colors:bg-[CanvasText]`, set `--gap-control-icon` (6px) before the control it marks.
- **Inside the thread** (changed 2026-11-29, after the heuristic critique): the dot sits centred in the thread's left gutter (`--pad-page-x`), level with the control, because before the control it landed on an agent block's rail or on the word beside an inline control. A step that arms with its control out of the thread's view scrolls the thread to it, until the visitor scrolls the thread themselves.
- **Hidden text:** an `sr-only` span beside the control reads "Next: {step}", with the step named in each scene's table.
- **Accessibility:** it isn't a live region, and it takes no focus. It's built in the page, not in the library.

**A scene that fails** shows, in its own area: "This moment didn't load. Reload the page to try it again." (`role="alert"`, `decisions.md` item 14).

**The scoped reply**, in every scene but Waiting:

- **Asking:** "This demo answers the three suggested questions. Replay to pick one." The dot goes to Replay, whose hidden text reads "Next: replay to pick a question" (`decisions.md` item 7).
- **Thinking, Showing and Recording:** "This demo answers one question. Replay to see it again."

Each scoped reply is an `AgentBlock`, `authorship="AI"`.

### 3.1 Asking

**First frame.**

- **The starter:** `ChatStarter` in the thread's `empty` slot, with the description "Ask about {kasane.company.name}’s books, from the files it shared. A pick goes in the box for you to send." The first sentence is the site's own line; the second was added 2026-11-29 (owner, from the heuristic critique), so a pick that fills the box doesn't read as a click that failed. A pick still never sends, as ChatStarter's README has it.
- **Its suggestions, in this order** (owner, 2026-11-28):
  1. "Did we pay any supplier invoice twice?"
  2. "Explain the H1 operating profit gap"
  3. "Which files can you read?"
- **The composer:** empty, with placeholder "Ask about {kasane.company.name}’s books…". It already holds `{fileNamed('supplier_invoices_fy2026_h1.csv')}`, uploaded, with no badge.
- **The dot:** on suggestion 1, with hidden text "Next: pick a question".

| #   | Act                | Response                                                                                                                     | Dot after                 |
| --- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| 1   | Picks a suggestion | `fill`: the question is in the composer, unsent. The starter hides                                                           | Send: "Next: send it"     |
| 2   | Sends              | The question as a user turn with its file. A new `AgentBlock` turn, "Working…" with `Spinner`, for 1200ms. Send becomes Stop | —                         |
| 3   | (the run)          | The answer, whole (below). Stop becomes Send                                                                                 | Replay. The scene is done |

**The three answers.** Each is an `AgentBlock`, `authorship="AI"`.

1. "Yes. {duplicatePayment.entity} paid supplier invoice {duplicatePayment.supplierInvoice} twice, {duplicatePayment.amountLabel} each time: entries {entries[0]} and {entries[1]}." As the data stands: "Yes. KUS paid supplier invoice MFL-58821 twice, $48,216.40 each time: entries API-KUS-2607-00007 and API-KUS-2607-00011."
2. "H1 operating profit is {money(h1Gap.shortfall)} under budget. Exchange rates explain {money(h1Gap.exchangeRates)} of it." This is the site's own sentence, and as the data stands it reads ¥355m and ¥317m.
3. "{numberWord(kasane.files.length, { capitalize: true })} files from {kasane.company.name}’s close, from `trial_balance_monthly.csv` to `bank_export_kjp_2026-09.csv`." As the data stands: "Fifteen files from Kasane’s close, …"

**Matching:** a sent text matches a suggestion when it contains it, ignoring case, spaces and closing punctuation. Anything else gets the scoped reply.

| Other state                 | Content                                                                                                                                        |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Stop during "Working…"      | The line becomes "Stopped", neutral, with no spinner. Replay appears                                                                           |
| The file removed, then sent | The answer is replaced by "There’s no file to read. Attach one with the paperclip."                                                            |
| The paperclip               | Attaches the same sample file without the OS picker. Its badge reads RUNNING with progress for 1000ms, then clears. Send is disabled meanwhile |

### 3.2 Thinking

**First frame.**

- **The thread:** the user turn "Did we pay any supplier invoice twice?" with `supplier_invoices_fy2026_h1.csv` attached.
- **The action:** a `Button` `size="sm"` reading "Run", in the thread under the user turn.
- **The dot:** on Run, with hidden text "Next: run the agent".

**The run** starts on Run, takes 4800ms and stops on its own:

| ms   | What arrives                                                                                                                                                                                                                                                             |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0    | `AgentBlock`, `authorship="AI"`. `AgentReasoning` folded: "Thinking…" with a spinner. The dot moves to it: "Next: open the reasoning". Send becomes Stop                                                                                                                 |
| 0    | The reasoning text, whole: "Read the supplier invoices and payments for H1, matched each payment to its invoice, and looked for any invoice paid more than once."                                                                                                        |
| 1200 | The reasoning settles: "Thought for 1s". `ToolGroup`: "Reading `supplier_invoices_fy2026_h1.csv`"                                                                                                                                                                        |
| 2000 | Read 1 done. "Reading `supplier_payments_fy2026_h1.csv`"                                                                                                                                                                                                                 |
| 2800 | Read 2 done. "Reading `bank_export_kjp_2026-09.csv`"                                                                                                                                                                                                                     |
| 3400 | Read 3 failed, open in place: "Couldn’t read the columns in `bank_export_kjp_2026-09.csv`: it has no header row." Next step: "I’ll take both payments as the payment file records them." The group's summary: "Read 2 of 3 files". These are the site's own Tool strings |
| 3800 | The answer, whole: Asking's answer 1                                                                                                                                                                                                                                     |
| 4200 | `AgentPlan`, `showActions={false}`, titled "Recover the duplicate payment". Step 1: "Ask where the reversal should go"                                                                                                                                                   |
| 4500 | Step 2: "Propose the reversal of {entries[1]}"                                                                                                                                                                                                                           |
| 4800 | Step 3: "Ask before sending {supplier} a recovery request". The run ends. Stop becomes Send                                                                                                                                                                              |

**Three reads, not two.** The map had two reads and "Read 1 of 2 files". Recording's log has three reads, and the site's Tool card reads the same three files with this failure. The brief follows them, so Thinking and Recording tell one run.

**The dot's order** is fixed and it waits: first the reasoning line, then the group line ("Next: open the reads"). Once both are open, Replay and "Next: Showing" appear. If the visitor opens the reads first, the dot goes to the reasoning.

| Other state          | Content                                                                                                                                                                                                           |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stop during the run  | What has arrived stays. A read that was running reads "Stopped reading `{file}`", neutral, with no spinner (`Tool`'s new `stopped` status, Thinking decision 7). The block's meta reads "stopped". Replay appears |
| Under reduced motion | Run lands the 4800ms frame at once, folded. The dot goes to the reasoning line                                                                                                                                    |

### 3.3 Showing

**First frame**, at rest:

- **The question:** the user turn "Did we pay any supplier invoice twice?".
- **The answer** (`AgentBlock`, `authorship="AI"`): "Yes. Invoice {supplierInvoice} was entered twice¹ and paid twice², {amountLabel} each time." Each mark is an `InlineCitation`:
  - mark 1: `supplier_invoices_fy2026_h1.csv`, locator "{entries[0]} and {entries[1]}";
  - mark 2: `supplier_payments_fy2026_h1.csv`, locator "{payments[0]} and {payments[1]}".

  This is the sentence the clipboard check passed on (`decisions.md`, check 1). Two marks, where the map had one, so each file in Sources has the mark that cites it.

- **The lineage:** a `LineageTree`, folded (`defaultExpanded={[]}`), with no `status` on any node:
  - Root: "Overpaid {amountLabel}"
    - "{payments[0]}" → "{entries[0]}", meta "{supplierInvoice}"
    - "{payments[1]}" → "{entries[1]}", meta "{supplierInvoice}"
    - _Changed 2026-11-29, after the heuristic critique:_ the meta was "{supplierInvoice} · `supplier_invoices_fy2026_h1.csv`". A meta keeps its width and squeezes the name first, so the entry read "A…". The file is source 1, under the tree.

  **The pairing is the source data's:** the payments file in `apps/demo/data/documents.json` settles `API-KUS-2607-00007` with `PAY-KUS-2608-0002` and `-00011` with `-0003`. `kasane.json` carries only the order, so the export writes each payment's entry beside it, and the tree reads that pair, never the order.

- **Sources:** the two files, numbered 1 and 2, as `AttachmentRow`s with no `href`. `notChecked`:
  - "Invoices after September: the supplier file covers H1."
  - "`bank_export_kjp_2026-09.csv`: it has no header row."
- **The dot:** on mark 1, with hidden text "Next: open the source".

**The map corrected.** Showing R3 called the second level "the two payments" but gave them entry IDs. The data has both: payments `PAY-KUS-2608-0002` and `-0003`, and entries `API-KUS-2607-00007` and `-00011`. The tree now has the payments in the middle and the entries at the leaves.

| #   | Act                  | Response                                 | Dot after                                              |
| --- | -------------------- | ---------------------------------------- | ------------------------------------------------------ |
| 1   | Opens mark 1         | The citation's `Popover`                 | The root's caret: "Next: trace the amount"             |
| 2   | Opens the root       | The two payments                         | {payments[1]}'s caret: "Next: open the second payment" |
| 3   | Opens {payments[1]}  | {entries[1]}                             | Its name: "Next: select the entry"                     |
| 4   | Selects {entries[1]} | It's selected (`--color-bg-interactive`) | None. Replay and "Next: Waiting"                       |

### 3.4 Waiting

**First frame:**

- **The block:** `AgentBlock`, `authorship="AI · Awaiting your answer"`, opening with "I found the duplicate: {supplierInvoice} was paid twice, {amountLabel} each time."
- **The question:** `Question`, titled "{monthName(lastClosedPeriod)} is closed. Where should the reversal go?" (owner, 2026-11-28). As the data stands: "September is closed. Where should the reversal go?" Its options:

  | id       | Label                | Consequence line                                               |
  | -------- | -------------------- | -------------------------------------------------------------- |
  | `open`   | "Post it in October" | "The open period. September’s close stays as it is."           |
  | `reopen` | "Reopen September"   | "The correction stays inside H1. September’s close is redone." |

  Plus Skip and Choose for me.

- **The dot:** on the question as a whole, with hidden text "Next: answer the agent".

**This replaces Waiting R4's branches.** "Keep September locked" led to no proposal, while the site's proposal posts in October with September locked. Now every answer leads to a proposal, and only its period differs: `{openPeriod}` (2026-10) or `{lastClosedPeriod}` (2026-09).

| Answer             | The block's label | The line where the controls were                          | Period  |
| ------------------ | ----------------- | --------------------------------------------------------- | ------- |
| Post it in October | "AI · Answered"   | "Answered by you: Post it in October."                    | 2026-10 |
| Reopen September   | "AI · Answered"   | "Answered by you: Reopen September."                      | 2026-09 |
| Skip               | "AI · Skipped"    | "Skipped by you. I’ll post it in October."                | 2026-10 |
| Choose for me      | "AI · Decided"    | "I chose October: September’s close stays as signed off." | 2026-10 |

These labels follow the site's own Question card (`asked()` in `src/specimens.tsx`).

**Then, in order:**

1. **A new turn:** "Working…" for 1000ms, then the `Proposal` for the chosen period. The dot is on its actions: "Next: review the entry".
2. **Post entry or Don't post,** as on the site's Agent block card:
   - Post: "AI · Posted", meta "posted by you", and the actions go.
   - Don't post: "AI · Not posted", meta "declined by you".
   - Edit entry: Memo and Period as fields, with #231's empty-field errors ("Enter a memo.", "Enter a period, like 2026-10.").
   - While it waits, under the amount and period, a "What changes" line, as `Confirmation` lays it out: "Post entry adds this entry to the ledger, in period {period}." The period follows an edit and the Reopen choice. It goes once the entry is decided. Added 2026-11-29 (owner, from the heuristic critique): Post entry writes to the ledger in one click, and the recovery email, the lighter action, already said what it changes. The site's Agent block card shows it too.
3. **A new turn:** "Working…" for 1000ms, then a `Confirmation` in an `AgentBlock` `authorship="AI · Awaiting confirmation"`:
   - title: "Send a recovery request to {supplier}?" ("Midwest Freight Logistics LLC")
   - `changes`: "Nothing in the books. One email goes out."
   - `reaches`: "{supplier}, by email. No one else." The data names no contact, so the line claims none (owner, 2026-11-28)
   - `confirmLabel`: "Send request", `stopLabel`: "Don’t send"
   - The dot: "Next: decide on the request".
4. **The outcome:**
   - Send: "AI · Sent", "Sent once, by you. The next send asks again." (the site's own line).
   - Don't send: "AI · Not sent", "Not sent. The request stays here."

   Replay and "Next: Recording" appear.

### 3.5 Recording

**First frame:**

- **The proposal:** the waiting `Proposal`, period `{openPeriod}`.
- **The log under it:** four `RunLogRow`s, untimed, as the site shows them:

  | Status           | Name                                   | Duration | Detail                                                                            |
  | ---------------- | -------------------------------------- | -------- | --------------------------------------------------------------------------------- |
  | `passed`         | "read supplier_invoices_fy2026_h1.csv" | "0.8s"   | —                                                                                 |
  | `passed`         | "read supplier_payments_fy2026_h1.csv" | "0.8s"   | —                                                                                 |
  | `failed`         | "read bank_export_kjp_2026-09.csv"     | "0.6s"   | "Couldn’t read the columns in bank_export_kjp_2026-09.csv: it has no header row." |
  | `agent-proposed` | "propose reversal {supplierInvoice}"   | "1.2s"   | —                                                                                 |

  The durations match Thinking's timings.

- **The dot:** on the failed row, with hidden text "Next: open the failed step".

| #   | Act                  | Response                                                                                                                            | Dot after                              |
| --- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| 1   | Opens the failed row | Its detail, in place                                                                                                                | Post entry: "Next: post the entry"     |
| 2   | Post entry           | "AI · Posted", "posted by you". A new row "post reversal {supplierInvoice}", `running`, with a stable `key`                         | —                                      |
| 3   | (1000ms)             | The row becomes `passed`, "1.0s", and its check is drawn. Announced: "Posted. Run log updated."                                     | None. Replay and "Start again: Asking" |
| 2′  | Don't post           | "AI · Not posted", "declined by you". A row "post reversal {supplierInvoice}", `skipped`. Announced: "Not posted. Run log updated." | None. Replay and "Start again: Asking" |

**At 375px,** a row whose name is cut opens in place to the full name, and is a control (`decisions.md` item 9). The dot still marks only the failed row. _Measured 2026-11-29, without timestamps, in the built page:_ at 375px **all four rows are cut** (each name gets 109–130px of the 172–238px it needs), so all four are controls and Tab stops. At 320px the same four. The frame is never wider than Home's Agent block card (432px), so even at 1280px the two passed reads are cut (215px of 238px) and are controls: decision 9's "a passed row isn't a control" holds at no width. `moments.spec.ts` checks the four at 375px.

## 4. Data model

Everything below lives in the page's memory.

```ts
type MomentId = 'asking' | 'thinking' | 'showing' | 'waiting' | 'recording'; // from src/component-list.ts

interface PageState {
  active: MomentId; // from the fragment on load; 'asking' by default
  scenes: {
    asking: AskingState;
    thinking: ThinkingState;
    showing: ShowingState;
    waiting: WaitingState;
    recording: RecordingState;
  };
}

interface Turn {
  id: string;
  from: 'person' | 'agent';
  kind: string;
} // kind picks the turn's content

interface AskingState {
  attached: boolean; // the sample file is in the composer
  uploading: boolean; // the paperclip's 1000ms
  draft: string;
  turns: Turn[];
  phase: 'idle' | 'working' | 'answered' | 'stopped';
}

interface ThinkingState {
  startedAt: number | null; // Run's time; every part is derived from it
  stoppedAt: number | null;
  opened: { reasoning: boolean; reads: boolean };
  turns: Turn[]; // off-script replies after the run
}

interface ShowingState {
  citationOpen: 1 | 2 | null;
  expanded: string[]; // LineageTree node ids
  selected: string | null;
  turns: Turn[];
}

interface WaitingState {
  answer: { kind: 'option'; id: 'open' | 'reopen' } | { kind: 'skip' } | { kind: 'delegate' } | null;
  proposal: 'waiting' | 'editing' | 'posted' | 'declined' | null;
  entry: { memo: string; period: string };
  request: 'waiting' | 'sent' | 'not-sent' | null;
  resumingUntil: number | null; // the end of a "Working…"
  turns: Turn[];
}

interface RecordingState {
  failedOpen: boolean;
  proposal: 'waiting' | 'editing' | 'posted' | 'declined';
  entry: { memo: string; period: string };
  postRow: 'running' | 'passed' | 'skipped' | null;
  turns: Turn[];
}
```

- **Derived, never stored:** the dot's target, each run's parts (from `startedAt` and the clock), and whether the footer shows.
- **Where it's kept:** one state object for the page. A scene's state survives switching tabs. On return, a run that was going is shown at the frame its clock has reached, or at its end.
- **Replay** resets that one scene to its initial state.
- **Persisted:** nothing. No storage, no URL state but the fragment.
- **Tracked:** nothing. The page sends nothing anywhere.

## 5. Edge cases

The full list, with accessibility for each, is §1 and §2 of [`state-inventory.md`](state-inventory.md). The ones that change what's built:

| Case                           | What happens                                                                                      |
| ------------------------------ | ------------------------------------------------------------------------------------------------- |
| No fragment, or an unknown one | Asking, with `#asking` set                                                                        |
| A deep link                    | That scene at its first frame. Test it by loading it from another URL                             |
| No JavaScript                  | The five first frames in order, each under an `h2` with its moment's name, with no bar and no dot |
| A tab hidden mid-run           | The run continues from its clock on return                                                        |
| Leaving a scene mid-run        | On return, the frame its clock has reached                                                        |
| The visitor does nothing       | The scene waits. There's no countdown, and the dot stays                                          |
| A double click on any act      | Acts once. The first press locks or removes the control                                           |
| Off-script text                | The scoped reply. In Waiting, the wait stays open                                                 |
| A scene throws                 | Its error boundary's message. The other four keep working                                         |
| A Storybook story renamed      | The label test fails the build                                                                    |
| 375px                          | The bar scrolls. Cut names open in place. Nothing scrolls the page sideways at 320px              |
| 200% text                      | Rows grow. The bar scrolls. No text is clipped                                                    |

## 6. Style and accessibility

- **The system:** Tabular UI's own components and tokens, under `CLAUDE.md`'s rules.
  - Colour means state. The scene's chrome, the tags and the dot are neutral.
  - Agent content is an `AgentBlock`.
  - Figures carry `tabular-nums`, and font weight is at most 600.
  - No hand-styled `<button>`.
- **Layout:** the site's page layout, at its content width. Responsive from 320px.
- **Motion:** the site's Motion page and `docs/site.md` §6, as `decisions.md` items 1 to 3 read them. No pulse, no loop, no typewriter, and runs of 5s or less.
- **Keyboard:**
  - Every act is reachable with Tab, in reading order. The bar uses arrow keys (`Tabs`).
  - Enter sends, and Escape closes a popover back to its mark.
  - After an act, focus goes where the component sends it: an outcome, the field, or the control that replaces the one pressed. It's never dropped.
- **Focus rings:** `outline` with `outline-offset`. Within 3px of the bar's scroll edge, the ring is drawn inside.
- **Screen readers:**
  - The thread is `role="log"`.
  - Each change gets one announcement, held and then emptied.
  - The dot's step is hidden text, not a live region.
  - Tags have their full accessible names.
- **Targets** are at least 24px (WCAG 2.5.8). Contrast is measured on the ground each element sits on, in both modes.
- **Forced colours:** the dot keeps its mark, and every control keeps an edge.

## 7. Definition of done

**The page:**

- [ ] `/moments` is prerendered, in `src/routes.ts`, the sitemap and `tests/routes.ts`, so the site's quality, playback and forced-colours suites run on it.
- [ ] Each scene plays as §3 says, with the exact strings above, on both branches where it has two.
- [ ] `tests/moments.spec.ts` covers:
  - each scene's path to its end;
  - Stop in Asking and Thinking;
  - the scoped reply;
  - Waiting's four answers;
  - Recording's Post and Don't post;
  - reduced motion: each act's result is in place at once, and nothing animates;
  - the no-JavaScript page;
  - a deep link loaded from another URL;
  - 320px with no sideways page scroll;
  - the bar's scroll at 375px;
  - the dot in forced colours.
- [ ] A test that every name tag's story id exists in Storybook's `index.json`.
- [ ] Each test is proved to fail against a broken build, as the site's tests are.
- [ ] `docs/site.md` gains a section for the page, and §10's checklist in `docs/design-system.md` is run before the PR.

**The library:**

- [ ] `Tool` gains the `stopped` status, with its README, stories and tests (Thinking decision 7). This is a product component, so it lands in its own PR first.

**Retiring `apps/demo`** (owner, 2026-11-28), in one PR after `/moments` ships:

- [ ] `demo.tabularui.com` redirects permanently to `tabularui.com/moments`, so links already shared still land.
- [ ] The site's demo links go to `/moments` in the same tab: the footer's "Demo" reads "Moments", and Home's two "Open the demo" buttons read "See the five moments". `external.demo` in `src/content.ts` and `DemoAction` change with them, and `pages.spec.ts` follows.
- [ ] `export-fixtures.mjs` and the source data it reads move out of `apps/demo` first, since the script writes the site's `kasane.json` and the story fixtures. Then `apps/demo` and its Vercel project are deleted.
- [ ] `/moments` uses the site's one `og.png`, as every route does. The demo's `og-image.mjs` goes with the app.

**Data:**

- [ ] The export writes each duplicate payment's entry beside it in `kasane.json`, for Showing's tree.
- [x] Which Recording rows are cut at 375px without timestamps, measured in the built page: all four (§3.5, 2026-11-29).

## Conclusion

- One page at `/moments` on the site, prerendered, with five scenes in a bar, each paced by the visitor and labelled with its components.
- Every string and figure is written here, from the site's copy or from `kasane.json`, and the owner approved each one on 2026-11-28.
- Three corrections to the maps:
  - Thinking reads three files, as Recording and the site do.
  - Showing's tree puts payments in the middle and entries at the leaves, as the data does.
  - Waiting's every answer leads to a proposal, as the site's period rules do.
- Before the build: `Tool`'s `stopped` status in its own PR, and the pairing in the export.
- Next method: **Break into bricks**.
