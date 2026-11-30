import { duplicatePayment as d } from '../data';

/**
 * Lines more than one scene says (docs/explorations/five-moments-demo/build-brief.md §3).
 */

/** Asking's first answer, which Thinking's run ends on. */
export const duplicateAnswer = `Yes. ${d.entity} paid supplier invoice ${d.supplierInvoice} twice, ${d.amountLabel} each time: entries ${d.entries[0]} and ${d.entries[1]}.`;

/** The question Thinking, Showing and Recording open on. */
export const duplicateQuestion = 'Did we pay any supplier invoice twice?';

/** The scoped reply in Thinking, Showing and Recording. */
export const oneQuestionReply = 'This demo answers one question. Replay to see it again.';

/**
 * The composer's placeholder in Thinking, Showing, Waiting and Recording (owner, 2026-11-29,
 * from the heuristic critique): it says the limit before anyone types. It read "Ask about
 * Kasane's books…", as Asking's still does, and the visitor learned the limit by trying.
 */
export const oneQuestionPlaceholder = 'This moment answers one question';
