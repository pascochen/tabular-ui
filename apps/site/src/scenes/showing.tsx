import { useEffect, useState } from 'react';
import { ChatComposer, ChatThread, InlineCitation, LineageTree, Sources, type ChatTurn } from 'tabular-ui';

import { Ident } from '../components/ident';
import { duplicatePayment as d, kasane } from '../data';
import { NameTag, Nudge, SceneLayout, sceneInset } from '../scene';
import { answerSources, bankFiles } from '../sources';
import { duplicateQuestion, oneQuestionReply } from './script';

/**
 * Showing (docs/explorations/five-moments-demo/build-brief.md §3.3; bricks.md
 * 26–28). The answer at rest, with what it rests on: two citations, the
 * lineage from the overpayment down to the entry, and the sources. No run: the
 * visitor opens each part, down to the entry the agent will reverse.
 */

const bankFile = bankFiles.find((f) => f === 'bank_export_kjp_2026-09.csv');
if (!bankFile) throw new Error('kasane.json no longer holds bank_export_kjp_2026-09.csv');

/**
 * The tree's pairs are the source data's, never the order of the two lists:
 * each payment names the entry it settles (bricks.md 3, `pairs` in kasane.json).
 */
const root = {
  id: 'overpaid',
  name: `Overpaid ${d.amountLabel}`,
  children: d.pairs.map(({ payment, entry }) => ({
    id: payment,
    name: payment,
    children: [
      {
        id: entry,
        name: entry,
        // The invoice alone (2026-11-29, after the heuristic critique). A meta keeps its width and
        // squeezes the name first (LineageTree's README), and with the file beside it the entry, the
        // one fact this row is for, was cut to "A…". The file is source 1, listed under the tree.
        meta: d.supplierInvoice,
      },
    ],
  })),
};

/** The payment whose entry the agent reverses: the one paired with the second entry. */
const secondPayment = d.pairs.find((p) => p.entry === d.reverse)!.payment;

const notChecked = [
  'Invoices after September: the supplier file covers H1.',
  <>
    <Ident>{bankFile}</Ident>: it has no header row.
  </>,
];

// The path the dot follows (brief §3.3): mark 1, the root, the second payment, its entry.
const markOne = 'button[aria-label^="Source 1:"]';
const rootCaret = `button[aria-label="Expand ${root.name}"]`;
const paymentCaret = `button[aria-label="Expand ${secondPayment}"]`;
// A leaf has no caret: its row's only button is its name.
const entryName = `li:has(> div > button[aria-label="Collapse ${secondPayment}"]) > ul > li > div > button`;

export function ShowingScene() {
  const [answer, setAnswer] = useState<HTMLDivElement | null>(null);
  const [opened, setOpened] = useState({ mark: false, root: false, payment: false });
  const [selected, setSelected] = useState<string | undefined>(undefined);
  const [offScript, setOffScript] = useState<string[]>([]);

  // The tree and the citation hold their own open state. Watch it: what's open
  // is on the page, as each disclosure's `aria-expanded`.
  useEffect(() => {
    if (!answer) return;
    const read = () => {
      const expanded = (selector: string) =>
        answer.querySelector(selector.replace('Expand ', 'Collapse '))?.getAttribute('aria-expanded') === 'true';
      setOpened((o) => {
        const next = {
          mark: o.mark || answer.querySelector(markOne)?.getAttribute('aria-expanded') === 'true',
          root: expanded(rootCaret),
          payment: expanded(paymentCaret),
        };
        return next.mark === o.mark && next.root === o.root && next.payment === o.payment ? o : next;
      });
    };
    const watch = new MutationObserver(read);
    watch.observe(answer, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-expanded'] });
    return () => watch.disconnect();
  }, [answer]);

  const reached = selected === d.reverse;
  // The dot goes to the first step on the path still undone (brief §3.3, "Out of order").
  const [target, step] = reached
    ? [null, '']
    : !opened.mark
      ? [markOne, 'open the source']
      : !opened.root
        ? [rootCaret, 'trace the amount']
        : !opened.payment
          ? [paymentCaret, 'open the second payment']
          : [entryName, 'select the entry'];

  const turns: ChatTurn[] = [
    { id: 'q', role: 'user', text: duplicateQuestion },
    {
      id: 'a',
      role: 'assistant',
      text: (
        <div ref={setAnswer} className="flex flex-col gap-[var(--gap-group)]">
          <div className="flex flex-col">
            <NameTag name="inline-citation" />
            {/* The sentence the clipboard check passed on (decisions.md, check 1). */}
            <p>
              Yes. Invoice <code>{d.supplierInvoice}</code> was entered twice
              <InlineCitation number={1} source={answerSources[0]} locator={d.entries.join(' and ')} /> and paid twice
              <InlineCitation number={2} source={answerSources[1]} locator={d.payments.join(' and ')} />,{' '}
              <span className="tabular-nums">{d.amountLabel}</span> each time.
            </p>
          </div>
          <div className="flex flex-col">
            <NameTag name="lineage-tree" />
            <LineageTree
              nodes={[root]}
              defaultExpanded={[]}
              selectedId={selected}
              onSelect={(node) => setSelected(node.id)}
            />
          </div>
          <div className="flex flex-col">
            <div className="flex flex-wrap gap-x-[var(--gap-group)]">
              <NameTag name="sources" />
              <NameTag name="attachment-row" />
            </div>
            <Sources sources={answerSources} notChecked={notChecked} />
          </div>
        </div>
      ),
    },
    ...offScript.flatMap((text, i): ChatTurn[] => [
      { id: `o${i}`, role: 'user', text },
      { id: `r${i}`, role: 'assistant', text: oneQuestionReply },
    ]),
  ];

  return (
    <SceneLayout done={reached} start={markOne}>
      <Nudge step={step} target={target} />
      <div className={`${sceneInset} pt-[var(--gap-inline)]`}>
        <NameTag name="chat-thread" />
      </div>
      <ChatThread turns={turns} />
      <div className={`${sceneInset} pb-[var(--pad-page-y)]`}>
        <ChatComposer
          onSend={(text) => setOffScript((list) => [...list, text])}
          placeholder={`Ask about ${kasane.company.name}’s books…`}
        />
      </div>
    </SceneLayout>
  );
}
