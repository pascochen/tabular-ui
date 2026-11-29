import { useRef, useState } from 'react';
import { PaperclipIcon } from '@phosphor-icons/react';
import {
  ChatComposer,
  ChatStarter,
  ChatThread,
  IconButton,
  type ChatComposerProps,
  type ChatComposerHandle,
  type ChatTurn,
} from 'tabular-ui';

import { fileNamed, h1Gap, kasane } from '../data';
import { formatBytes, money, numberWord } from '../lib/format';
import { useRun } from '../lib/run';
import { NameTag, Nudge, replayControl, SceneLayout, sceneInset } from '../scene';
import { duplicateAnswer, duplicateQuestion } from './script';

/**
 * Asking (docs/explorations/five-moments-demo/build-brief.md §3.1; bricks.md
 * 17–21). A question picked from the starter, sent with the sample file, and
 * answered after "Working…". Every string is the brief's.
 */

/** The three suggestions, in the owner's order (2026-11-28). */
const suggestions = [duplicateQuestion, 'Explain the H1 operating profit gap', 'Which files can you read?'] as const;

/** Each suggestion's answer, in the same order. */
const answers: React.ReactNode[] = [
  duplicateAnswer,
  `H1 operating profit is ${money(h1Gap.shortfall)} under budget. Exchange rates explain ${money(h1Gap.exchangeRates)} of it.`,
  <>
    {numberWord(kasane.files.length, { capitalize: true })} files from {kasane.company.name}’s close, from{' '}
    <code>{fileNamed('trial_balance_monthly.csv')}</code> to <code>{fileNamed('bank_export_kjp_2026-09.csv')}</code>.
  </>,
];

const scopedReply = 'This demo answers the three suggested questions. Replay to pick one.';
const noFileReply = 'There’s no file to read. Attach one with the paperclip.';

/** The sample file: already in the composer on the first frame, and what the paperclip attaches. */
const sample = (() => {
  const file = kasane.files.find((f) => f.name === fileNamed('supplier_invoices_fy2026_h1.csv'))!;
  return { id: file.name, name: file.name, size: formatBytes(file.bytes) };
})();

/** Case, spaces and closing punctuation don't count (brief §3.1, "Matching"). */
const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[?.!…]+$/, '');

/** The suggestion a sent text asks, by index, or -1. It matches when it contains the suggestion. */
function matchSuggestion(text: string): number {
  const sent = normalize(text);
  return suggestions.findIndex((s) => sent.includes(normalize(s)));
}

type Reply = number | 'scoped' | 'no-file';
type Exchange = { id: number; text: string; file: boolean; reply: Reply; outcome?: 'answered' | 'stopped' };

/** "Working…" turned into "Stopped", in place: neutral, with no spinner (decisions.md item 6). */
const stoppedLine = <p className="text-sm text-text-secondary">Stopped</p>;

const replyText = (reply: Reply): React.ReactNode =>
  reply === 'scoped' ? scopedReply : reply === 'no-file' ? noFileReply : answers[reply];

const firstSuggestion = '[data-slot="chat-starter"] li:first-child button';
const sendButton = 'button[aria-label="Send message"]';

/** The paperclip's upload: its badge runs for 1000ms, with progress, then clears. */
const uploadTimes = [0, 250, 500, 750, 1000] as const;

export function AskingScene() {
  const composer = useRef<ChatComposerHandle>(null);
  const [draft, setDraft] = useState('');
  const [attached, setAttached] = useState(true);
  // The agent has a file once any message has carried one.
  const [fileSent, setFileSent] = useState(false);
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  // Working… then the reply, at 1200ms.
  const run = useRun([0, 1200]);
  const upload = useRun(uploadTimes);

  const uploading = upload.running;
  const attachments: NonNullable<ChatComposerProps['attachments']> = attached
    ? [{ ...sample, ...(uploading ? { status: 'running' as const, progress: (upload.reached - 1) * 25 } : {}) }]
    : [];

  const send = (text: string) => {
    const asked = matchSuggestion(text);
    const reply: Reply = asked < 0 ? 'scoped' : attached || fileSent ? asked : 'no-file';
    setExchanges((list) => [
      // The one before has ended or been stopped: Send is Stop while it runs.
      ...list.map((e) =>
        e.outcome ? e : { ...e, outcome: run.stopped ? ('stopped' as const) : ('answered' as const) },
      ),
      { id: list.length, text, file: attached, reply },
    ]);
    if (attached) setFileSent(true);
    // The composer has sent the file: the caller clears it (ChatComposer's README).
    setAttached(false);
    run.start();
  };

  const turns: ChatTurn[] = exchanges.flatMap((e, i): ChatTurn[] => {
    const live = !e.outcome;
    const arrived = live ? run.reached >= 2 : e.outcome === 'answered';
    const stopped = live ? run.stopped : e.outcome === 'stopped';
    return [
      { id: `q${e.id}`, role: 'user', text: e.text, attachments: e.file ? [sample] : undefined },
      {
        id: `a${e.id}`,
        role: 'assistant',
        text: arrived ? (
          <>
            {/* The block's tag arrives with its first reply: "Working…" shows only while the turn is empty. */}
            {i === 0 && <NameTag name="agent-block" />}
            <p>{replyText(e.reply)}</p>
          </>
        ) : stopped ? (
          stoppedLine
        ) : undefined,
      },
    ];
  });

  const done = exchanges.length > 0 && !run.running;
  const canSend = draft.trim() !== '' && !uploading;
  const [target, step] = run.running
    ? [null, '']
    : done
      ? [replayControl, 'replay to pick a question']
      : draft.trim() === ''
        ? [firstSuggestion, 'pick a question']
        : canSend
          ? [sendButton, 'send it']
          : [null, ''];

  return (
    <SceneLayout done={done} start={firstSuggestion}>
      <Nudge step={step} target={target} />
      <div className={`${sceneInset} pt-[var(--gap-inline)]`}>
        <NameTag name="chat-thread" />
      </div>
      <ChatThread
        turns={turns}
        busy={run.running}
        empty={
          draft.trim() === '' ? (
            <div className="flex flex-col">
              <NameTag name="chat-starter" />
              <ChatStarter
                // The line says what a pick does (owner, 2026-11-29, from the heuristic critique):
                // it fills the box, as ChatStarter's README has it, and the visitor sends it.
                description={`Ask about ${kasane.company.name}’s books, from the files it shared. A pick goes in the box for you to send.`}
                suggestions={[...suggestions]}
                onSelect={(text) => composer.current?.fill(text)}
              />
            </div>
          ) : undefined
        }
      />
      <div className={`${sceneInset} flex flex-col pb-[var(--pad-page-y)]`}>
        <div className="flex flex-wrap gap-x-[var(--gap-group)]">
          <NameTag name="chat-composer" />
          <NameTag name="attachment-row" />
        </div>
        <ChatComposer
          ref={composer}
          value={draft}
          onValueChange={setDraft}
          onSend={send}
          busy={run.running}
          onStop={run.stop}
          placeholder={`Ask about ${kasane.company.name}’s books…`}
          attachments={attachments}
          onRemoveAttachment={() => setAttached(false)}
          actions={
            // Attaches the sample without the browser's picker (brief §3.1): the page has no files to offer.
            <IconButton
              variant="ghost"
              aria-label="Attach file"
              disabled={attached}
              onClick={() => {
                setAttached(true);
                upload.start();
              }}
            >
              <PaperclipIcon />
            </IconButton>
          }
        />
      </div>
    </SceneLayout>
  );
}
