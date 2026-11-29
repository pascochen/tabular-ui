import { useEffect, useState } from 'react';
import { ChatComposer, ChatThread, RunLogRow, type ChatTurn } from 'tabular-ui';

import { duplicatePayment as d, fileNamed, kasane } from '../data';
import { useAnnouncer } from '../lib/playback';
import { useRun } from '../lib/run';
import { LiveRegion } from '../playback';
import { useProposal } from '../proposal-entry';
import { NameTag, Nudge, SceneLayout, sceneInset } from '../scene';
import { oneQuestionReply } from './script';

/**
 * Recording (docs/explorations/five-moments-demo/build-brief.md §3.5; bricks.md
 * 33–35). The proposal still waits, and under it the run's log: two reads
 * passed, the bank export failed, the proposal made. Posting writes a new row
 * that runs, then passes; declining writes a skipped one.
 */

const bankFile = fileNamed('bank_export_kjp_2026-09.csv');

/** The run's four rows, untimed, as the site shows them. The durations match Thinking's timings. */
const rows = [
  { status: 'passed', name: `read ${fileNamed('supplier_invoices_fy2026_h1.csv')}`, duration: '0.8s' },
  { status: 'passed', name: `read ${fileNamed('supplier_payments_fy2026_h1.csv')}`, duration: '0.8s' },
  {
    status: 'failed',
    name: `read ${bankFile}`,
    duration: '0.6s',
    detail: `Couldn’t read the columns in ${bankFile}: it has no header row.`,
  },
  { status: 'agent-proposed', name: `propose reversal ${d.supplierInvoice}`, duration: '1.2s' },
] as const;

const postName = `post reversal ${d.supplierInvoice}`;

const failedRow = '[data-slot="run-log-row"] button[aria-expanded][data-status="failed"]';
const postEntry = '[data-proposal-actions] > button:last-child';

export function RecordingScene() {
  const [failedOpen, setFailedOpen] = useState(false);
  const [decision, setDecision] = useState<'posted' | 'declined' | null>(null);
  const [offScript, setOffScript] = useState<string[]>([]);
  const [focusEntry, setFocusEntry] = useState(false);
  const { announce, message } = useAnnouncer();
  // The posting row runs for 1000ms, then passes.
  const posting = useRun([0, 1000]);

  const proposal = useProposal({
    period: kasane.company.openPeriod,
    onDecide: (outcome) => {
      setDecision(outcome);
      // The buttons are gone: focus goes to the entry, the outcome.
      setFocusEntry(true);
      if (outcome === 'posted') posting.start();
      else announce('Not posted. Run log updated.');
    },
  });

  useEffect(() => {
    if (focusEntry) proposal.entryRef.current?.focus();
  }, [focusEntry, proposal.entryRef]);

  // Said once the row has passed, not when Post is pressed: that's when the log is updated.
  const posted = decision === 'posted' && posting.ended;
  useEffect(() => {
    if (posted) announce('Posted. Run log updated.');
  }, [posted, announce]);

  const turns: ChatTurn[] = [
    {
      id: 'run',
      role: 'assistant',
      authorship: proposal.authorship,
      meta: proposal.meta,
      text: (
        <div className="flex flex-col gap-[var(--gap-group)]">
          <div className="flex flex-col">
            <NameTag name="agent-block" />
            {proposal.content}
          </div>
          <div className="flex flex-col">
            <div className="flex flex-wrap gap-x-[var(--gap-group)]">
              <NameTag name="run-log-row" />
              <NameTag name="status-badge" />
            </div>
            <div className="flex flex-col">
              {rows.map((row) =>
                row.status === 'failed' ? (
                  <RunLogRow
                    key={row.name}
                    status="failed"
                    name={row.name}
                    duration={row.duration}
                    detail={row.detail}
                    onOpenChange={(open) => open && setFailedOpen(true)}
                  />
                ) : (
                  <RunLogRow key={row.name} status={row.status} name={row.name} duration={row.duration} />
                ),
              )}
              {/* One stable key: the row mounts running and then passes, so its check is
                  drawn (decisions.md, check 7). Under reduced motion it lands passed, and the
                  mark swaps. */}
              {decision === 'posted' ? (
                <RunLogRow
                  key="post"
                  status={posted ? 'passed' : 'running'}
                  name={postName}
                  duration={posted ? '1.0s' : undefined}
                />
              ) : decision === 'declined' ? (
                <RunLogRow key="post" status="skipped" name={postName} />
              ) : null}
            </div>
          </div>
        </div>
      ),
    },
    ...offScript.flatMap((text, i): ChatTurn[] => [
      { id: `o${i}`, role: 'user', text },
      { id: `r${i}`, role: 'assistant', text: oneQuestionReply },
    ]),
  ];

  const done = posted || decision === 'declined';
  const [target, step] = decision
    ? [null, '']
    : !failedOpen
      ? [failedRow, 'open the failed step']
      : [postEntry, 'post the entry'];

  return (
    <SceneLayout done={done} start={failedRow}>
      <Nudge step={step} target={target} />
      <div className={`${sceneInset} pt-[var(--gap-inline)]`}>
        <NameTag name="chat-thread" />
      </div>
      <ChatThread turns={turns} busy={posting.running} />
      <div className={`${sceneInset} pb-[var(--pad-page-y)]`}>
        <ChatComposer
          onSend={(text) => setOffScript((list) => [...list, text])}
          placeholder={`Ask about ${kasane.company.name}’s books…`}
        />
      </div>
      <LiveRegion message={message} />
    </SceneLayout>
  );
}
