import { useEffect, useRef, useState } from 'react';
import { AgentBlock, Button, Field, Input, RunLogRow } from 'tabular-ui';

import { duplicatePayment, fileNamed } from './data';
import { unreached } from './lib/unreached';
import { useAnnouncer, usePlayback } from './lib/playback';
import { LiveRegion, ReplayButton } from './playback';

type Outcome = 'waiting' | 'editing' | 'posted' | 'declined';
type FocusTarget = 'post' | 'edit' | 'period' | 'replay' | null;

/**
 * The agent's proposal. Until 2026-11-17 the hero was this too, as a teaser with
 * no buttons; it is now the sheet in hero-sheet.tsx (D6, reopened).
 * On the Agent block card it's live: it stops and waits, and the visitor is the
 * person it waits for (D6). On Agent block's pair it's fixed: the waiting plate
 * shows the three buttons, and the plate is inert, so they can't be pressed.
 * - **Post entry** sets the label to "AI · Posted" and meta to "posted by you",
 *   and writes a passed run log row with the entry's journal number (D1, D2).
 * - **Don't post** sets "AI · Not posted", "declined by you", and a skipped row:
 *   nothing reached the books.
 * - **Edit entry** turns the period and memo into fields; Done returns to the
 *   proposal with the change, still waiting. The amount stays read-only: it is
 *   the duplicate's, from data. Done with a field empty keeps the form open,
 *   marks each empty field with its `Field` error and focuses the first
 *   (owner, 2026-11-28): until then the entry posted with no memo or period.
 * - **Replay** then plays the run from the question back to the waiting proposal.
 *
 * `period` is the entry's period before any edit: the site's open period on the
 * Agent block card, the chosen one on the five-moments page.
 *
 * Each outcome is announced once, and focus moves to the control that replaces
 * the one pressed, so it is never dropped on the page.
 */
export function Proposal({ fixed, period }: { fixed?: 'waiting' | 'posted'; period: string }) {
  const d = duplicatePayment;
  const invoices = d.sources.find((s) => s.endsWith('.csv'));
  if (!invoices) throw new Error('kasane.json’s duplicate payment cites no invoice file');
  const defaults = { period, memo: 'Reverse the duplicate payment' };
  // A fixed proposal is a pair's plate, and takes no decision.
  // A fixed proposal still shows its buttons while it waits (owner, 2026-10-28): they are
  // the component's point, and the pair's plate is inert.
  const live = !fixed;

  // A pair's plate has up to four frames, ending on the entry.
  // The Agent block card leaves out the sources, to keep its row's height (owner, 2026-11-02).
  const frames = live ? 3 : 4;
  const { ref, frame, playing, play, run } = usePlayback({ frames, autoplay: !fixed });
  const { announce, message } = useAnnouncer();
  const [outcome, setOutcome] = useState<Outcome>(fixed ?? 'waiting');
  const [entry, setEntry] = useState(defaults);
  const [draft, setDraft] = useState(defaults);
  // Set when Done finds a field empty. Each error shows while its field is still empty.
  const [checked, setChecked] = useState(false);
  const [focusTarget, setFocusTarget] = useState<FocusTarget>(null);

  const postRef = useRef<HTMLButtonElement>(null);
  const editRef = useRef<HTMLButtonElement>(null);
  const memoRef = useRef<HTMLInputElement>(null);
  const periodRef = useRef<HTMLInputElement>(null);
  const replayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (focusTarget === 'post') postRef.current?.focus();
    if (focusTarget === 'edit') editRef.current?.focus();
    if (focusTarget === 'period') periodRef.current?.focus();
    if (focusTarget === 'replay') replayRef.current?.querySelector('button')?.focus();
  }, [focusTarget, outcome]);

  const decide = (next: 'posted' | 'declined') => {
    setOutcome(next);
    setFocusTarget('replay');
    announce(next === 'posted' ? `Posted as ${d.nextJournalId}.` : 'Not posted.');
  };

  const replay = () => {
    setOutcome('waiting');
    setEntry(defaults);
    setDraft(defaults);
    setChecked(false);
    setFocusTarget(null);
    play(() => {
      if (live) setFocusTarget('post');
      announce('Awaiting review.');
    });
  };

  const decided = outcome === 'posted' || outcome === 'declined';
  const authorship =
    outcome === 'posted' ? 'AI · Posted' : outcome === 'declined' ? 'AI · Not posted' : 'AI · Awaiting review';
  const meta = outcome === 'posted' ? 'posted by you' : outcome === 'declined' ? 'declined by you' : undefined;

  const memoMissing = checked && !draft.memo.trim();
  const periodMissing = checked && !draft.period.trim();
  const done = () => {
    const memo = draft.memo.trim();
    const period = draft.period.trim();
    if (!memo || !period) {
      // The form stays, with what was typed. Focus moves here rather than through
      // focusTarget: Edit entry already set it to 'period', so setting it again would not refocus.
      setChecked(true);
      (memo ? periodRef : memoRef).current?.focus();
      return;
    }
    setEntry({ memo, period });
    setChecked(false);
    setOutcome('waiting');
    setFocusTarget('edit');
  };

  return (
    <div ref={ref} className="flex flex-1 flex-col gap-[var(--gap-group)]">
      <div aria-busy={playing || undefined} className="flex flex-1 flex-col justify-center gap-[var(--gap-group)]">
        {/* A part the run hasn't reached yet is hidden, not absent, so the plate
            keeps its rest height while it plays and Replay never makes it jump. */}
        <div>
          <AgentBlock authorship={authorship} meta={meta}>
            <div className="flex flex-col gap-[var(--gap-group)]">
              <p>
                Yes. Invoice <code>{d.supplierInvoice}</code> was entered twice and{' '}
                {d.paid.every(Boolean) ? 'paid twice' : 'paid once'}, {d.amountLabel} each time.
              </p>
              {live ? null : (
                <p className="text-text-secondary" {...unreached(frame < 2)}>
                  Found in <code>{fileNamed(invoices)}</code>. I can reverse the second entry, <code>{d.reverse}</code>,
                  so the supplier owes it back.
                </p>
              )}
              <div {...unreached(frame < frames - 1)}>
                <div className="flex flex-col gap-[var(--gap-bonded)] border border-border p-[var(--pad-card)]">
                  <p className="text-xs font-medium text-text-secondary">
                    {outcome === 'posted' ? 'Journal entry' : 'Proposed journal entry'}
                  </p>
                  {outcome === 'editing' ? (
                    <div className="flex flex-col gap-[var(--gap-field)] pt-1">
                      <Field label="Memo" error={memoMissing ? 'Enter a memo.' : undefined}>
                        {(p) => (
                          <Input
                            {...p}
                            ref={memoRef}
                            value={draft.memo}
                            onChange={(e) => setDraft({ ...draft, memo: e.target.value })}
                          />
                        )}
                      </Field>
                      <Field label="Period" error={periodMissing ? 'Enter a period, like 2026-10.' : undefined}>
                        {(p) => (
                          <Input
                            {...p}
                            ref={periodRef}
                            content="mono"
                            value={draft.period}
                            onChange={(e) => setDraft({ ...draft, period: e.target.value })}
                          />
                        )}
                      </Field>
                      <p className="text-text-secondary">
                        {d.amountLabel}. The amount is the duplicate’s, and can’t be changed here.
                      </p>
                      <div className="flex flex-wrap justify-end gap-[var(--gap-inline)]">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setDraft(entry);
                            setChecked(false);
                            setOutcome('waiting');
                            setFocusTarget('edit');
                          }}
                        >
                          Cancel
                        </Button>
                        <Button size="sm" onClick={done}>
                          Done
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <p className="font-medium text-text-primary">{entry.memo}</p>
                      <p className="text-text-secondary">
                        {d.amountLabel}, period {entry.period}
                        {outcome === 'posted' ? (
                          <>
                            , <code>{d.nextJournalId}</code>
                          </>
                        ) : null}
                      </p>
                    </>
                  )}
                  {/* As every decision in the library (Dialog's footer, AgentPlan, Confirmation):
                      right-aligned, the action last, the others ghost. */}
                  {outcome === 'waiting' ? (
                    <div className="mt-2 flex flex-wrap justify-end gap-[var(--gap-inline)]">
                      <Button size="sm" variant="ghost" onClick={() => decide('declined')}>
                        Don’t post
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        ref={editRef}
                        onClick={() => {
                          setDraft(entry);
                          setOutcome('editing');
                          setFocusTarget('period');
                        }}
                      >
                        Edit entry
                      </Button>
                      <Button size="sm" ref={postRef} onClick={() => decide('posted')}>
                        Post entry
                      </Button>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          </AgentBlock>
        </div>
        {/* The run log row, written once a person decides (D6). Nothing holds its
            place before then: the dashed slot was removed (owner, 2026-10-26). */}
        {outcome === 'posted' ? (
          <RunLogRow status="passed" name={d.nextJournalId} />
        ) : outcome === 'declined' ? (
          <RunLogRow status="skipped" name={d.reverse} />
        ) : null}
      </div>
      {decided && live ? (
        <div ref={replayRef} className="flex justify-end">
          <ReplayButton title="Agent block" run={run} onClick={replay} />
        </div>
      ) : null}
      <LiveRegion message={message} />
    </div>
  );
}
