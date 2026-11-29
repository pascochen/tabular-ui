import type { Source } from 'tabular-ui';

import { duplicatePayment, fileNamed, kasane } from './data';
import { formatBytes } from './lib/format';

/**
 * The files the duplicate-payment answer rests on (D5), shared by the Sources,
 * Inline citation and Tool specimens and by /moments.
 */

/** A file as a Source, with its size. No link: the site serves none of the files. */
function fileSource(name: string): Source {
  const file = kasane.files.find((f) => f.name === fileNamed(name))!;
  return { id: file.name, name: file.name, size: formatBytes(file.bytes) };
}

export const answerSources = (() => {
  const invoices = duplicatePayment.sources.find((s) => s.endsWith('.csv'));
  const payments = duplicatePayment.sources.find((s) => s.startsWith('supplier_payments'));
  if (!invoices || !payments)
    throw new Error('kasane.json’s duplicate payment no longer cites an invoice file and a payment file');
  // Citation order: the figure's file first, then the payments.
  return [fileSource(invoices), fileSource(payments)];
})();

export const bankFiles = kasane.files.filter((f) => f.name.startsWith('bank_export_')).map((f) => f.name);
