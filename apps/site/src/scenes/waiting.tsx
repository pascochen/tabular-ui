import { useEffect, useState } from 'react';
import { ChatComposer, ChatThread, Confirmation, Question, type ChatTurn, type QuestionAnswer } from 'tabular-ui';

import { duplicatePayment as d, kasane } from '../data';
import { monthName } from '../lib/format';
import { useRun } from '../lib/run';
import { useProposal } from '../proposal-entry';
import { NameTag, Nudge, SceneLayout, sceneInset } from '../scene';
import { oneQuestionPlaceholder } from './script';

/**
 * Waiting (docs/explorations/five-moments-demo/build-brief.md §3.4; bricks.md
 * 29–32). Three waits in a row, each the visitor's to answer: where the
 * reversal goes, the proposal itself, and a recovery request to the supplier.
 * Between them the agent works for 1000ms. Typed text never answers a wait,
 * and gets no reply: the wait stays open above it (Waiting R10).
 */

const closed = kasane.company.lastClosedPeriod;
const open = kasane.company.openPeriod;
const closedMonth = monthName(closed);
const openMonth = monthName(open);

const question = `${closedMonth} is closed. Where should the reversal go?`;
const options = [
  {
    id: 'open',
    label: `Post it in ${openMonth}`,
    description: `The open period. ${closedMonth}’s close stays as it is.`,
  },
  {
    id: 'reopen',
    label: `Reopen ${closedMonth}`,
    description: `The correction stays inside H1. ${closedMonth}’s close is redone.`,
  },
];

/** Each answer's label, the line where the controls were, and the proposal's period (brief §3.4). */
function answered(answer: QuestionAnswer | null): { authorship: string; outcome?: string; period: string } {
  if (!answer) return { authorship: 'AI · Awaiting your answer', period: open };
  if (answer.kind === 'skip')
    return { authorship: 'AI · Skipped', outcome: `Skipped by you. I’ll post it in ${openMonth}.`, period: open };
  if (answer.kind === 'delegate')
    return {
      authorship: 'AI · Decided',
      outcome: `I chose ${openMonth}: ${closedMonth}’s close stays as signed off.`,
      period: open,
    };
  const option = options.find((o) => answer.kind === 'option' && o.id === answer.id) ?? options[0];
  return {
    authorship: 'AI · Answered',
    outcome: `Answered by you: ${option.label}.`,
    period: option.id === 'reopen' ? closed : open,
  };
}

const request = {
  title: `Send a recovery request to ${d.supplier}?`,
  changes: 'Nothing in the books. One email goes out.',
  // The data names no contact, so the line claims none (owner, 2026-11-28).
  reaches: `${d.supplier}, by email. No one else.`,
};
const sentLine = 'Sent once, by you. The next send asks again.';
const notSentLine = 'Not sent. The request stays here.';

/**
 * The proposal inside its turn. The turn's block is ChatThread's, so this is
 * the content only (`useProposal`). Once decided, its buttons are gone: focus
 * goes to the entry, the outcome, and the next Tab stop is the turn after it.
 */
function ProposalTurn({ period, onDecide }: { period: string; onDecide: (o: 'posted' | 'declined') => void }) {
  const [decided, setDecided] = useState(false);
  const proposal = useProposal({
    period,
    onDecide: (o) => {
      setDecided(true);
      onDecide(o);
    },
  });
  useEffect(() => {
    if (decided) proposal.entryRef.current?.focus();
  }, [decided, proposal.entryRef]);
  return proposal.content;
}

type Item = { kind: 'off-script'; id: number; text: string } | { kind: 'proposal' } | { kind: 'request' };

const questionControl = '[data-slot="question"]';
const firstOption = '[data-slot="question"] [role="group"] button';
const proposalActions = '[data-proposal-actions] > button';
const requestActions = '[data-slot="confirmation"] button';

export function WaitingScene() {
  const [answer, setAnswer] = useState<QuestionAnswer | null>(null);
  const [posted, setPosted] = useState<'posted' | 'declined' | null>(null);
  const [sent, setSent] = useState<'sent' | 'not-sent' | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  // "Working…" before each new turn (brief §3.4).
  const toProposal = useRun([0, 1000]);
  const toRequest = useRun([0, 1000]);

  const asked = answered(answer);

  const turn = (item: Item): ChatTurn[] => {
    if (item.kind === 'off-script') return [{ id: `o${item.id}`, role: 'user', text: item.text }];
    if (item.kind === 'proposal')
      return [
        {
          id: 'proposal',
          role: 'assistant',
          authorship:
            posted === 'posted' ? 'AI · Posted' : posted === 'declined' ? 'AI · Not posted' : 'AI · Awaiting review',
          meta: posted === 'posted' ? 'posted by you' : posted === 'declined' ? 'declined by you' : undefined,
          text: toProposal.ended ? (
            <ProposalTurn
              period={asked.period}
              onDecide={(o) => {
                setPosted(o);
                setItems((list) => [...list, { kind: 'request' }]);
                toRequest.start();
              }}
            />
          ) : undefined,
        },
      ];
    return [
      {
        id: 'request',
        role: 'assistant',
        authorship:
          sent === 'sent' ? 'AI · Sent' : sent === 'not-sent' ? 'AI · Not sent' : 'AI · Awaiting confirmation',
        text: toRequest.ended ? (
          <div className="flex flex-col">
            <NameTag name="confirmation" />
            <Confirmation
              {...request}
              confirmLabel="Send request"
              stopLabel="Don’t send"
              onConfirm={() => setSent('sent')}
              onStop={() => setSent('not-sent')}
              outcome={sent === 'sent' ? sentLine : sent === 'not-sent' ? notSentLine : undefined}
            />
          </div>
        ) : undefined,
      },
    ];
  };

  const turns: ChatTurn[] = [
    {
      id: 'ask',
      role: 'assistant',
      authorship: asked.authorship,
      text: (
        <div className="flex flex-col gap-[var(--gap-group)]">
          <div className="flex flex-col">
            <NameTag name="agent-block" />
            <p>
              I found the duplicate: <code>{d.supplierInvoice}</code> was paid twice,{' '}
              <span className="tabular-nums">{d.amountLabel}</span> each time.
            </p>
          </div>
          <div className="flex flex-col">
            <NameTag name="question" />
            {/* The dot's anchor: it marks the question as a whole, never one option (brief §3.4). */}
            <div data-nudge-anchor className="relative">
              <Question
                title={question}
                options={options}
                onAnswer={(a) => {
                  setAnswer(a);
                  setItems((list) => [...list, { kind: 'proposal' }]);
                  toProposal.start();
                }}
                outcome={asked.outcome}
              />
            </div>
          </div>
        </div>
      ),
    },
    ...items.flatMap(turn),
  ];

  const done = sent !== null;
  const [target, step, describes]: [string | null, string, string | undefined] = !answer
    ? [questionControl, 'answer the agent', firstOption]
    : !toProposal.ended
      ? [null, '', undefined]
      : !posted
        ? [proposalActions, 'review the entry', undefined]
        : !toRequest.ended || done
          ? [null, '', undefined]
          : [requestActions, 'decide on the request', undefined];

  return (
    <SceneLayout done={done} start={firstOption}>
      <Nudge step={step} target={target} describes={describes} align={answer ? 'center' : 'first-line'} />
      <div className={`${sceneInset} pt-[var(--gap-inline)]`}>
        <NameTag name="chat-thread" />
      </div>
      <ChatThread turns={turns} busy={toProposal.running || toRequest.running} />
      <div className={`${sceneInset} pb-[var(--pad-page-y)]`}>
        <ChatComposer
          onSend={(text) => setItems((list) => [...list, { kind: 'off-script', id: list.length, text }])}
          placeholder={oneQuestionPlaceholder}
        />
      </div>
    </SceneLayout>
  );
}
