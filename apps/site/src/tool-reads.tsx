import type { ToolCall } from 'tabular-ui';

import { Ident } from './components/ident';
import { duplicatePayment, fileNamed } from './data';
import { answerSources, bankFiles } from './sources';

/**
 * The three reads behind the duplicate-payment answer, as Tool shows them: the
 * site's Tool card and /moments' Thinking scene tell the same run
 * (docs/explorations/five-moments-demo/build-brief.md §3.2).
 */

export type Read = ToolCall & { id: string };

/**
 * The three files the answer read, in order. The first two are the answer's
 * sources; the third is the only bank export among the files, and its failure is real:
 * it has no header row, the same failure Run log row shows. The next step agrees with Sources' not-checked line.
 */
export function reads(): { file: string; done?: Pick<Read & { status: 'done' }, 'done' | 'detail'> }[] {
  const d = duplicatePayment;
  return [
    {
      file: answerSources[0].name,
      done: {
        done: (
          <>
            Read <Ident>{answerSources[0].name}</Ident>
          </>
        ),
        detail: (
          <>
            Supplier invoice <Ident>{d.supplierInvoice}</Ident> appears twice, as <Ident>{d.entries[0]}</Ident> and{' '}
            <Ident>{d.reverse}</Ident>, <span className="tabular-nums">{d.amountLabel}</span> each.
          </>
        ),
      },
    },
    {
      file: answerSources[1].name,
      done: {
        done: (
          <>
            Read <Ident>{answerSources[1].name}</Ident>
          </>
        ),
        detail: (
          <>
            Both entries were paid, as <Ident>{d.payments[0]}</Ident> and <Ident>{d.payments[1]}</Ident>.
          </>
        ),
      },
    },
    { file: fileNamed(bankFiles[0]) },
  ];
}

/**
 * The calls with the first `ran` finished and the next one running, or stopped
 * if the run was. All three have run when `ran` is 3.
 */
export function readCalls(ran: number, { stopped = false } = {}): Read[] {
  return reads()
    .slice(0, ran + 1)
    .map(({ file, done }, i): Read => {
      const running = (
        <>
          Reading <Ident>{file}</Ident>
        </>
      );
      // A stop while it reads: neutral, in the line's place, never the past tense (Tool's `stopped`).
      if (i === ran && stopped)
        return {
          id: file,
          status: 'stopped',
          running,
          stopped: (
            <>
              Stopped reading <Ident>{file}</Ident>
            </>
          ),
        };
      if (i === ran) return { id: file, status: 'running', running, done: null };
      if (done) return { id: file, status: 'done', running, ...done };
      return {
        id: file,
        status: 'failed',
        running,
        error: (
          <>
            Couldn’t read the columns in <Ident>{file}</Ident>: it has no header row.
          </>
        ),
        next: 'I’ll take both payments as the payment file records them.',
      };
    });
}
