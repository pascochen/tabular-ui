import { useEffect, useRef, useState } from 'react';
import { AgentBlock, RunLogRow } from 'tabular-ui';

import { duplicatePayment, fileNamed } from './data';
import { unreached } from './lib/unreached';
import { useAnnouncer, usePlayback } from './lib/playback';
import { LiveRegion, ReplayButton } from './playback';
import { useProposal } from './proposal-entry';

/**
 * The agent's proposal, as the site's Agent block card shows it. Until
 * 2026-11-17 the hero was this too, as a teaser with no buttons; it is now the
 * sheet in hero-sheet.tsx (D6, reopened).
 * On the Agent block card it's live: it stops and waits, and the visitor is the
 * person it waits for (D6). On Agent block's pair it's fixed: the waiting plate
 * shows the three buttons, and the plate is inert, so they can't be pressed.
 * - **Post entry** sets the label to "AI · Posted" and meta to "posted by you",
 *   and writes a passed run log row with the entry's journal number (D1, D2).
 * - **Don't post** sets "AI · Not posted", "declined by you", and a skipped row:
 *   nothing reached the books.
 * - **Edit entry** and its fields are `useProposal`'s (proposal-entry.tsx).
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
  // A fixed proposal is a pair's plate, and takes no decision.
  // A fixed proposal still shows its buttons while it waits (owner, 2026-10-28): they are
  // the component's point, and the pair's plate is inert.
  const live = !fixed;

  // A pair's plate has up to four frames, ending on the entry.
  // The Agent block card leaves out the sources, to keep its row's height (owner, 2026-11-02).
  const frames = live ? 3 : 4;
  const { ref, frame, playing, play, run } = usePlayback({ frames, autoplay: !fixed });
  const { announce, message } = useAnnouncer();
  const [focusReplay, setFocusReplay] = useState(0);
  const replayRef = useRef<HTMLDivElement>(null);

  const proposal = useProposal({
    period,
    fixed,
    onDecide: (next) => {
      setFocusReplay((n) => n + 1);
      announce(next === 'posted' ? `Posted as ${d.nextJournalId}.` : 'Not posted.');
    },
    extra: live ? null : (
      <p className="text-text-secondary" {...unreached(frame < 2)}>
        Found in <code>{fileNamed(invoices)}</code>. I can reverse the second entry, <code>{d.reverse}</code>, so the
        supplier owes it back.
      </p>
    ),
    entryHidden: frame < frames - 1,
  });
  const { outcome } = proposal;

  useEffect(() => {
    if (focusReplay > 0) replayRef.current?.querySelector('button')?.focus();
  }, [focusReplay]);

  const replay = () => {
    proposal.reset();
    play(() => {
      if (live) proposal.reset(true);
      announce('Awaiting review.');
    });
  };

  const decided = outcome === 'posted' || outcome === 'declined';

  return (
    <div ref={ref} className="flex flex-1 flex-col gap-[var(--gap-group)]">
      <div aria-busy={playing || undefined} className="flex flex-1 flex-col justify-center gap-[var(--gap-group)]">
        {/* A part the run hasn't reached yet is hidden, not absent, so the plate
            keeps its rest height while it plays and Replay never makes it jump. */}
        <div>
          <AgentBlock authorship={proposal.authorship} meta={proposal.meta}>
            {proposal.content}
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
