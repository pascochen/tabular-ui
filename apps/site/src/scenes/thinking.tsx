import { useRef, useState } from 'react';
import {
  AgentReasoning,
  Button,
  ChatComposer,
  ChatThread,
  ToolGroup,
  type AgentPlanStep,
  type ChatTurn,
} from 'tabular-ui';

import { duplicatePayment as d, fileNamed, kasane } from '../data';
import { formatBytes } from '../lib/format';
import { useRun } from '../lib/run';
import { NameTag, Nudge, SceneLayout, sceneInset } from '../scene';
import { readCalls } from '../tool-reads';
import { duplicateAnswer, duplicateQuestion, oneQuestionPlaceholder, oneQuestionReply } from './script';

/**
 * Thinking (docs/explorations/five-moments-demo/build-brief.md §3.2; bricks.md
 * 22–25). Run, then the agent works on its own for 4.8s: its reasoning, three
 * reads with the bank export failing, the answer, and a plan. The visitor's
 * clicks open what it did.
 */

/** When each part arrives, in ms after Run (brief §3.2's table). */
const times = [0, 1200, 2000, 2800, 3400, 3800, 4200, 4500, 4800] as const;

const reasoning =
  'Read the supplier invoices and payments for H1, matched each payment to its invoice, and looked for any invoice paid more than once.';

const planSteps: AgentPlanStep[] = [
  { id: 'ask', label: 'Ask where the reversal should go' },
  {
    id: 'propose',
    label: (
      <>
        Propose the reversal of <code>{d.reverse}</code>
      </>
    ),
  },
  { id: 'request', label: `Ask before sending ${d.supplier} a recovery request` },
];

const sample = (() => {
  const file = kasane.files.find((f) => f.name === fileNamed('supplier_invoices_fy2026_h1.csv'))!;
  return { id: file.name, name: file.name, size: formatBytes(file.bytes) };
})();

const reasoningLine = '[data-slot="agent-reasoning"] button[aria-expanded]';
const readsLine = '[data-slot="tool-group"] button[aria-expanded]';

/** The thread's items after the question, in the order they happened. */
type Item = { kind: 'run' } | { kind: 'off-script'; id: number; text: string };

export function ThinkingScene() {
  const run = useRun(times);
  const [items, setItems] = useState<Item[]>([]);
  const [opened, setOpened] = useState({ reasoning: false, reads: false });
  // A second press before React re-renders adds no second turn; useRun's own lock starts no second run.
  const pressed = useRef(false);
  const r = run.reached;
  const stopped = run.stopped;

  const agentTurn: ChatTurn = {
    id: 'run',
    role: 'assistant',
    meta: stopped ? 'stopped' : undefined,
    text: (
      <div className="flex flex-col gap-[var(--gap-group)]">
        <div className="flex flex-col">
          <NameTag name="agent-block" />
          <NameTag name="agent-reasoning" />
          <AgentReasoning
            text={reasoning}
            // Stopped before it settled: no figure, so it names the section ("Reasoning").
            status={r >= 2 || stopped ? 'done' : 'streaming'}
            durationSeconds={r >= 2 ? times[1] / 1000 : undefined}
            onOpenChange={(open) => open && setOpened((o) => ({ ...o, reasoning: true }))}
          />
        </div>
        {r >= 2 && (
          <div className="flex flex-col">
            <NameTag name="tool" />
            <ToolGroup
              summary="Read 2 of 3 files"
              calls={readCalls(Math.min(r - 2, 3), { stopped })}
              onOpenChange={(open) => open && setOpened((o) => ({ ...o, reads: true }))}
            />
          </div>
        )}
        {r >= 6 && <p>{duplicateAnswer}</p>}
        {/* The plan is the turn's next part, a group's gap below: pull its tag down onto it. */}
        {r >= 7 && <NameTag name="agent-plan" className="-mb-[var(--gap-group)]" />}
      </div>
    ),
    plan:
      r >= 7
        ? {
            title: 'Recover the duplicate payment',
            description: '',
            steps: planSteps.slice(0, r - 6),
            status: r >= times.length || stopped ? 'ready' : 'streaming',
            showActions: false,
          }
        : undefined,
  };

  const turns: ChatTurn[] = [
    { id: 'q', role: 'user', text: duplicateQuestion, attachments: [sample] },
    ...items.flatMap((item): ChatTurn[] =>
      item.kind === 'run'
        ? r >= 1
          ? [agentTurn]
          : []
        : [
            { id: `o${item.id}`, role: 'user', text: item.text },
            { id: `p${item.id}`, role: 'assistant', text: oneQuestionReply },
          ],
    ),
  ];

  const done = (run.ended && opened.reasoning && opened.reads) || stopped;
  // The dot's order is fixed and it waits: the reasoning, then the reads (brief §3.2).
  const [target, step] = !run.started
    ? ['[data-scene-start]', 'run the agent']
    : stopped
      ? [null, '']
      : !opened.reasoning
        ? [reasoningLine, 'open the reasoning']
        : !opened.reads
          ? [readsLine, 'open the reads']
          : [null, ''];

  return (
    <SceneLayout done={done}>
      <Nudge step={step} target={target} />
      <div className={`${sceneInset} pt-[var(--gap-inline)]`}>
        <NameTag name="chat-thread" />
      </div>
      <ChatThread turns={turns} busy={run.running} />
      <div className={`${sceneInset} flex flex-col gap-[var(--gap-inline)] pb-[var(--pad-page-y)]`}>
        {/* Under the thread, not in it: ChatThread holds turns, and Run isn't one (bricks.md, 3c). */}
        <Button
          size="sm"
          data-scene-start
          disabled={run.started}
          focusableWhenDisabled
          onClick={() => {
            if (pressed.current) return;
            pressed.current = true;
            setItems((list) => [...list, { kind: 'run' }]);
            run.start();
          }}
          className="self-start"
        >
          Run
        </Button>
        <ChatComposer
          onSend={(text) => setItems((list) => [...list, { kind: 'off-script', id: list.length, text }])}
          busy={run.running}
          onStop={run.stop}
          placeholder={oneQuestionPlaceholder}
        />
      </div>
    </SceneLayout>
  );
}
