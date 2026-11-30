import { useEffect, useRef, useState } from 'react';
import { Button, Field, Input } from 'tabular-ui';

import { duplicatePayment } from './data';
import { unreached } from './lib/unreached';

export type ProposalOutcome = 'waiting' | 'editing' | 'posted' | 'declined';

/**
 * The agent's proposed reversal, without the block around it: its sentence,
 * the entry, and Don't post, Edit entry and Post entry. The site's Agent block
 * card puts it in an `AgentBlock` (proposal.tsx). /moments' Waiting puts it in
 * a `ChatThread` turn, which draws the block itself: one block per turn.
 *
 * - **Post entry** and **Don't post** call `onDecide`. The caller says what's
 *   next and where focus goes, since the buttons are gone.
 * - **Edit entry** turns the period and memo into fields, with focus on Period.
 *   Done returns to the proposal with the change, still waiting, and focus on
 *   Edit entry. The amount stays read-only: it's the duplicate's, from the data.
 *   Done with a field empty keeps the form open, marks each empty field with
 *   its `Field` error and focuses the first (owner, 2026-11-28).
 *
 * `period` is the entry's period before any edit. `entryHidden` hides the entry
 * (not removes it, so the card keeps its height) while a specimen plays in.
 */
export function useProposal({
  period,
  fixed,
  onDecide,
  extra,
  entryHidden = false,
}: {
  period: string;
  fixed?: 'waiting' | 'posted';
  onDecide?: (outcome: 'posted' | 'declined') => void;
  /** A line between the sentence and the entry: the specimen's sources. */
  extra?: React.ReactNode;
  entryHidden?: boolean;
}) {
  const d = duplicatePayment;
  const defaults = { period, memo: 'Reverse the duplicate payment' };
  const [outcome, setOutcome] = useState<ProposalOutcome>(fixed ?? 'waiting');
  const [entry, setEntry] = useState(defaults);
  const [draft, setDraft] = useState(defaults);
  // Set when Done finds a field empty. Each error shows while its field is still empty.
  const [checked, setChecked] = useState(false);
  const [focusTarget, setFocusTarget] = useState<'post' | 'edit' | 'period' | null>(null);

  const postRef = useRef<HTMLButtonElement>(null);
  const editRef = useRef<HTMLButtonElement>(null);
  const memoRef = useRef<HTMLInputElement>(null);
  const periodRef = useRef<HTMLInputElement>(null);
  /** The entry's box: where a caller can send focus once the buttons have gone. */
  const entryRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (focusTarget === 'post') postRef.current?.focus();
    if (focusTarget === 'edit') editRef.current?.focus();
    if (focusTarget === 'period') periodRef.current?.focus();
  }, [focusTarget, outcome]);

  const decide = (next: 'posted' | 'declined') => {
    setOutcome(next);
    setFocusTarget(null);
    onDecide?.(next);
  };

  const reset = (focusPost = false) => {
    setOutcome('waiting');
    setEntry(defaults);
    setDraft(defaults);
    setChecked(false);
    setFocusTarget(focusPost ? 'post' : null);
  };

  const authorship =
    outcome === 'posted' ? 'AI · Posted' : outcome === 'declined' ? 'AI · Not posted' : 'AI · Awaiting review';
  const meta = outcome === 'posted' ? 'posted by you' : outcome === 'declined' ? 'declined by you' : undefined;

  const memoMissing = checked && !draft.memo.trim();
  const periodMissing = checked && !draft.period.trim();
  const done = () => {
    const memo = draft.memo.trim();
    const p = draft.period.trim();
    if (!memo || !p) {
      // The form stays, with what was typed. Focus moves here rather than through
      // focusTarget: Edit entry already set it to 'period', so setting it again would not refocus.
      setChecked(true);
      (memo ? periodRef : memoRef).current?.focus();
      return;
    }
    setEntry({ memo, period: p });
    setChecked(false);
    setOutcome('waiting');
    setFocusTarget('edit');
  };

  const content = (
    <div className="flex flex-col gap-[var(--gap-group)]">
      <p>
        Yes. Invoice <code>{d.supplierInvoice}</code> was entered twice and{' '}
        {d.paid.every(Boolean) ? 'paid twice' : 'paid once'}, {d.amountLabel} each time.
      </p>
      {extra}
      <div {...unreached(entryHidden)}>
        <div
          ref={entryRef}
          tabIndex={-1}
          data-slot="proposal-entry"
          className="flex flex-col gap-[var(--gap-bonded)] border border-border p-[var(--pad-card)] outline-none"
        >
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
              {/* What posting changes, as Confirmation says it for the recovery email
                  (owner, 2026-11-29, from the heuristic critique): Post entry writes to
                  the ledger in one click, so the proposal says so while it waits. Its
                  period follows an edit and Waiting's Reopen choice. */}
              {outcome === 'waiting' ? (
                <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-[var(--gap-group)]">
                  <dt className="text-text-secondary">What changes</dt>
                  <dd className="min-w-0 text-text-body">
                    Post entry adds this entry to the ledger, in period {entry.period}.
                  </dd>
                </dl>
              ) : null}
            </>
          )}
          {/* As every decision in the library (Dialog's footer, AgentPlan, Confirmation):
              right-aligned, the action last, the others ghost. */}
          {outcome === 'waiting' ? (
            <div data-proposal-actions className="mt-2 flex flex-wrap justify-end gap-[var(--gap-inline)]">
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
  );

  return { outcome, entry, authorship, meta, content, reset, entryRef };
}
