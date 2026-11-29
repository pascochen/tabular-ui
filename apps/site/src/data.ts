import kasane from '../data/kasane.json';
import { isCurrency, money, numberWord } from './lib/format';

/**
 * Every Kasane figure, ID, file name and date the site shows comes from here:
 * data/kasane.json, written by apps/demo/scripts/export-fixtures.mjs from the
 * Kasane dataset (docs/site.md §5). Nothing in src/ types a figure.
 */
export { kasane };

const duplicate = kasane.duplicatePayment;
if (!isCurrency(duplicate.currency)) throw new Error(`Unknown currency in kasane.json: ${duplicate.currency}`);

// Each payment names the entry it settles. A pair that names an entry or a payment the record
// doesn't hold is a broken export, so the build stops here.
for (const { payment, entry } of duplicate.pairs) {
  if (!duplicate.payments.includes(payment) || !duplicate.entries.includes(entry))
    throw new Error(`kasane.json pairs ${payment} with ${entry}, which its duplicate payment does not hold`);
}

/** The hero's story (docs/site.md D5): one supplier invoice, entered and paid twice. */
export const duplicatePayment = {
  ...duplicate,
  currency: duplicate.currency,
  /** The second entry, the one the agent proposes to reverse. */
  reverse: duplicate.entries[duplicate.entries.length - 1],
  amountLabel: money(duplicate.amount, duplicate.currency),
  /** Each payment and the entry it settles, from the payment's own row: never pair them by position. */
  pairs: duplicate.pairs,
  /** Who was paid twice: both entries' supplier, from the sheet. */
  supplier: (() => {
    const names = new Set(duplicate.sheet.filter((r) => duplicate.entries.includes(r.entry)).map((r) => r.supplier));
    if (names.size !== 1) throw new Error('kasane.json’s duplicate entries don’t name one supplier');
    return [...names][0];
  })(),
};

const bridge = kasane.operatingBridge;
const step = (id: string) => {
  const found = bridge.steps.find((s) => s.id === id);
  if (!found) throw new Error(`kasane.json's operating bridge has no step "${id}"`);
  return found.value;
};

/**
 * The H1 operating profit gap, for the explaining specimens (D5). Sums are
 * taken on exact yen and formatted once, so ¥41m and ¥275m never claim to
 * make ¥316m (D5, point 3).
 */
export const h1Gap = {
  shortfall: bridge.budget - bridge.actual,
  exchangeRates: -(step('fx-subsidiaries') + step('fx-intercompany')),
};

/**
 * The closing band's specifics (docs/site.md D7): the demo's agent and finding
 * counts as words, and the visitor's role, the title's last word in lowercase ("Group
 * Controller" reads "controller"). tests/pages.spec.ts asserts the sentence, so
 * a title that doesn't read this way fails there.
 */
export const closingBand = {
  agents: numberWord(kasane.agents, { capitalize: true }),
  findings: numberWord(kasane.findings),
  role: kasane.company.visitor.title.split(' ').at(-1)?.toLowerCase(),
};

/** A file's name, failing the build if the export stops producing it. */
export function fileNamed(name: string): string {
  if (!kasane.files.some((f) => f.name === name)) throw new Error(`kasane.json's files has none named ${name}`);
  return name;
}
