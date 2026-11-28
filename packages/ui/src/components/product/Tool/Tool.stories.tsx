import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { AgentBlock } from '../AgentBlock';
import { Tool, ToolGroup, type ToolCall } from './index';

/** §8.3: a file name in mono, one step below the --text-sm line. */
function Ident({ children }: { children: string }) {
  return <code className="font-mono text-xs">{children}</code>;
}

const invoices = 'supplier_invoices_fy2026_h1.csv';
const payments = 'supplier_payments_fy2026_h1.csv';
const bank = 'bank_export_kjp_2026-09.csv';

/** Kasane's duplicate payment: the three files the answer read. */
const readInvoices = {
  running: (
    <>
      Reading <Ident>{invoices}</Ident>
    </>
  ),
  done: (
    <>
      Read <Ident>{invoices}</Ident>
    </>
  ),
  detail: (
    <>
      Supplier invoice <Ident>MFL-58821</Ident> appears twice, as <Ident>API-KUS-2607-00007</Ident> and{' '}
      <Ident>API-KUS-2607-00011</Ident>, $48,216.40 each, and both are paid.
    </>
  ),
};

const readPayments = {
  running: (
    <>
      Reading <Ident>{payments}</Ident>
    </>
  ),
  done: (
    <>
      Read <Ident>{payments}</Ident>
    </>
  ),
  detail: (
    <>
      Both entries are paid, $48,216.40 each: <Ident>PAY-KUS-2608-0002</Ident> on 14 Aug 2026 and{' '}
      <Ident>PAY-KUS-2608-0003</Ident> on 21 Aug 2026.
    </>
  ),
};

/** The bank export has no header row, so the read fails. */
const bankFailure = {
  error: (
    <>
      Couldn’t read the columns in <Ident>{bank}</Ident>: it has no header row.
    </>
  ),
  next: 'I’ll take both payments as the invoice file records them.',
};

/** The run was stopped while the payments file was being read. */
const stoppedPayments = {
  running: readPayments.running,
  stopped: (
    <>
      Stopped reading <Ident>{payments}</Ident>
    </>
  ),
};

const readBank = {
  running: (
    <>
      Reading <Ident>{bank}</Ident>
    </>
  ),
};

type GroupCall = ToolCall & { id: string };

const allDone: GroupCall[] = [
  { ...readInvoices, id: 'invoices', status: 'done' },
  { ...readPayments, id: 'payments', status: 'done' },
];

const withFailure: GroupCall[] = [...allDone, { ...readBank, id: 'bank', status: 'failed', ...bankFailure }];

/**
 * Tool is a part of an AgentBlock, so every story renders it inside one, at
 * the chat panel's width (--w-panel) on the panel's ground.
 */
const meta: Meta = {
  title: 'Product/Agent/Tool',
  // The ID predates the group: tests, screenshots and links use it.
  id: 'product-tool',
  component: Tool,
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <div className="w-[var(--w-panel)] bg-surface px-[var(--pad-page-x)] py-[var(--pad-page-y)]">
        <AgentBlock authorship="AI">
          <Story />
        </AgentBlock>
      </div>
    ),
  ],
};
export default meta;
// Every story renders its own Tool: Storybook's args types can't hold a
// union of props, which is what keeps `done` off a running call.
type Story = StoryObj;

/** Running: what it's doing, in the present, with the spinner. Never the past tense yet. */
export const Running: Story = {
  render: () => <Tool {...readInvoices} status="running" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toggle = canvas.getByRole('button', { name: `Reading ${invoices}` });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(canvas.queryByText(/^Read /)).toBeNull();
  },
};

/** Done, folded: the default. One line, in the past, that opens to what it read. */
export const Done: Story = {
  render: () => <Tool {...readInvoices} status="done" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toggle = canvas.getByRole('button', { name: `Read ${invoices}` });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(canvas.getByText(/appears twice/)).toBeVisible();
    // Mounted done: nothing to announce, so a reader of the transcript hears the line once.
    await expect(canvas.getByRole('status')).toBeEmptyDOMElement();
  },
};

/** Nothing to open: a plain line, no caret. */
export const NoDetail: Story = {
  render: () => <Tool {...readInvoices} detail={undefined} status="done" />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('button')).toBeNull();
  },
};

/**
 * Failed: what failed and what happens next, always visible, never folded.
 * The icon's shape and the words carry it, not the colour alone.
 */
export const Failed: Story = {
  render: () => <Tool {...readBank} status="failed" {...bankFailure} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/has no header row/)).toBeVisible();
    await expect(canvas.getByText(bankFailure.next)).toBeVisible();
    await expect(canvas.queryByRole('button')).toBeNull();
  },
};

/**
 * Stopped: the run was stopped while the call ran. It says what was stopped,
 * neutral, with no spinner and nothing to open. Never the past tense: the
 * call didn't run.
 */
export const Stopped: Story = {
  render: () => <Tool {...stoppedPayments} status="stopped" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/^Stopped reading/)).toBeVisible();
    await expect(canvas.queryByRole('button')).toBeNull();
    await expect(canvas.queryByText(/^Read /)).toBeNull();
    await expect(canvasElement.querySelector('[data-slot="spinner"]')).toBeNull();
    await expect(canvasElement.querySelector('[data-slot="tool"]')).toHaveAttribute('data-status', 'stopped');
  },
};

/**
 * Runs, then is stopped while you watch. The spinner goes, the line says what
 * was stopped, and the live region says it once.
 */
export const Stops: Story = {
  render: function Stops() {
    const [stopped, setStopped] = useState(false);
    useEffect(() => {
      const timer = setTimeout(() => setStopped(true), 600);
      return () => clearTimeout(timer);
    }, []);
    return stopped ? <Tool {...stoppedPayments} status="stopped" /> : <Tool {...readPayments} status="running" />;
  },
  play: async ({ canvasElement }) => {
    const status = () => canvasElement.querySelector('[data-slot="tool"] > [role="status"]');
    await waitFor(() => expect(status()).toHaveTextContent(`Stopped reading ${payments}`), { timeout: 3000 });
    await expect(canvasElement.querySelector('[data-slot="spinner"]')).toBeNull();
  },
};

/**
 * Runs, then finishes while you watch. The live region says the past tense
 * once the call has run, then empties.
 */
export const Finishes: Story = {
  render: function Finishes() {
    const [done, setDone] = useState(false);
    useEffect(() => {
      const timer = setTimeout(() => setDone(true), 600);
      return () => clearTimeout(timer);
    }, []);
    return <Tool {...readInvoices} status={done ? 'done' : 'running'} />;
  },
  play: async ({ canvasElement }) => {
    const status = within(canvasElement).getByRole('status');
    await waitFor(() => expect(status).toHaveTextContent(`Read ${invoices}`), { timeout: 3000 });
  },
};

/** Calls in a row fold into one line, in the past once every call has run. */
export const Group: Story = {
  render: () => <ToolGroup summary="Read 2 files" calls={allDone} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toggle = canvas.getByRole('button', { name: 'Read 2 files' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(canvas.queryByText(invoices)).toBeNull();
    await userEvent.click(toggle);
    // Each call is its own line, and opens on its own.
    const invoicesLine = canvas.getByRole('button', { name: `Read ${invoices}` });
    await expect(canvas.getByRole('button', { name: `Read ${payments}` })).toBeVisible();
    await userEvent.click(invoicesLine);
    await expect(canvas.getByText(/appears twice/)).toBeVisible();
  },
};

/** While a call runs, the line says what that one is doing. The summary waits for the last. */
export const GroupRunning: Story = {
  render: () => (
    <ToolGroup
      summary="Read 2 files"
      calls={[
        { ...readInvoices, id: 'invoices', status: 'done' },
        { ...readPayments, id: 'payments', status: 'running' },
      ]}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: `Reading ${payments}` })).toBeVisible();
    await expect(canvas.queryByText('Read 2 files')).toBeNull();
  },
};

/**
 * Stopped mid-call: the line says what was stopped, never the summary, since
 * not every call ran. The group doesn't read as done.
 */
export const GroupStopped: Story = {
  render: () => (
    <ToolGroup
      summary="Read 2 files"
      calls={[
        { ...readInvoices, id: 'invoices', status: 'done' },
        { ...stoppedPayments, id: 'payments', status: 'stopped' },
      ]}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toggle = canvas.getByRole('button', { name: `Stopped reading ${payments}` });
    await expect(canvas.queryByText('Read 2 files')).toBeNull();
    await expect(canvasElement.querySelector('[data-slot="tool-group"]')).toHaveAttribute('data-status', 'stopped');
    // Opened: the read that ran, then the one that was stopped, in its place.
    await userEvent.click(toggle);
    const items = canvas.getAllByRole('listitem');
    await expect(items).toHaveLength(2);
    await expect(items[1]).toHaveTextContent(`Stopped reading ${payments}`);
  },
};

/** A failed call shows under the group's line, open or folded, with its next step. */
export const GroupWithFailure: Story = {
  render: () => <ToolGroup summary="Read 2 of 3 files" calls={withFailure} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toggle = canvas.getByRole('button', { name: 'Read 2 of 3 files' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(canvas.getByText(/has no header row/)).toBeVisible();
    await expect(canvas.getByText(bankFailure.next)).toBeVisible();
    await expect(canvas.queryByText(invoices)).toBeNull();
  },
};

/** Opened: every call in order, the failure in its place. */
export const GroupOpen: Story = {
  render: () => <ToolGroup summary="Read 2 of 3 files" calls={withFailure} defaultOpen />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const items = canvas.getAllByRole('listitem');
    await expect(items).toHaveLength(3);
    await expect(items[2]).toHaveTextContent(/has no header row/);
  },
};

/**
 * In a turn: the reads, then the answer they led to, in one AgentBlock, as
 * ChatThread lays out a turn.
 */
export const InATurn: Story = {
  name: 'In a turn',
  render: () => (
    <div className="flex flex-col gap-[var(--gap-group)]">
      <ToolGroup summary="Read 2 of 3 files" calls={withFailure} />
      <p>
        Yes. Invoice <code className="font-mono text-sm">MFL-58821</code> was entered twice and paid twice,{' '}
        <span className="tabular-nums">$48,216.40</span> each time.
      </p>
    </div>
  ),
};
