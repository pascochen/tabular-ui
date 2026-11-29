import { Button, ChatComposer, ChatThread, type ChatTurn } from 'tabular-ui';

import { duplicatePayment } from '../data';
import { useRun } from '../lib/run';
import { NameTag, Nudge, SceneLayout, sceneInset } from '../scene';

/**
 * A stand-in scene, until each moment's own lands (bricks.md, PRs 3c–3e). It
 * exercises every part the scenes share: the frame, the dot, a run on its
 * clock, Stop, and the footer once the run is over. Its words are the brief's
 * own: Thinking's first frame and Run, and Asking's first answer.
 */

const question = 'Did we pay any supplier invoice twice?';

const answer = `Yes. ${duplicatePayment.entity} paid supplier invoice ${duplicatePayment.supplierInvoice} twice, ${duplicatePayment.amountLabel} each time: entries ${duplicatePayment.entries[0]} and ${duplicatePayment.entries[1]}.`;

/** The agent's turn opens at once, the answer lands at 1200ms, and the run ends at 2000ms. */
const placeholderTimes = [0, 1200, 2000] as const;

export function PlaceholderScene({ tags = false }: { tags?: boolean }) {
  const run = useRun(placeholderTimes);

  const turns: ChatTurn[] = [{ id: 'q', role: 'user', text: question }];
  if (run.reached >= 1) {
    turns.push({
      id: 'a',
      role: 'assistant',
      text: run.reached >= 2 ? answer : run.stopped ? 'Stopped' : undefined,
    });
  }

  return (
    <SceneLayout done={run.ended || run.stopped}>
      {tags && (
        <div className={`${sceneInset} pt-[var(--gap-inline)]`}>
          <NameTag name="chat-thread" />
        </div>
      )}
      <ChatThread turns={turns} busy={run.running} />
      <div className={`${sceneInset} flex flex-col gap-[var(--gap-inline)] pb-[var(--pad-page-y)]`}>
        <Nudge step="run the agent" on={!run.started}>
          <Button size="sm" data-scene-start disabled={run.started} focusableWhenDisabled onClick={run.start}>
            Run
          </Button>
        </Nudge>
        {tags && <NameTag name="chat-composer" />}
        <ChatComposer onSend={() => {}} disabled={!run.running} busy={run.running} onStop={run.stop} />
      </div>
    </SceneLayout>
  );
}
