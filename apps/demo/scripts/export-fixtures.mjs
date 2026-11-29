#!/usr/bin/env node
// Builds everything the UI reads about Kasane Corporation from the full Kasane dataset.
// No number in the outputs is typed by hand: each one is computed here from the CSVs.
//
//   KASANE_DATA_DIR=/path/to/kasane pnpm --filter tabular-ui-demo export-fixtures
//
// The dataset is not in this repository. KASANE_DATA_DIR points at its root: the folder holding
// 01_master_data/ … 05_reporting/, docs/ and demo/ (close-demo.json).
//
// Writes:
//   packages/ui/src/fixtures/kasane.ts   story fixtures (never exported from src/index.ts)
//   apps/demo/data/workspace.json        the company, its periods, channels and direct messages, and the
//                                        copy around them (copy from demo/close-demo.json)
//   apps/demo/data/members.json          people (from employees.csv) and agents in one list, by `kind`
//   apps/demo/data/checks.json           one check an agent: its rule, the documents it reads, the item it
//                                        raised and, where the close panel shows one, its figure before and
//                                        after the fix
//   apps/demo/data/items.json            the work items the checks raised, each with its replies, and its
//                                        decision where a person has one to make (the proposed entry's
//                                        figures are from the data)
//   apps/demo/data/documents.json        each file a finding rests on or an agent reads, with a trimmed
//                                        extract. A document knows nothing about the findings
//   apps/site/data/kasane.json           the public site's specimen records and closing band (docs/site.md §5)
//
// Only what the demo's screens read is written: no whole files, only the documents' extracts.
// Re-running it on an unchanged dataset produces no diff.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as prettier from 'prettier';

// The repo root: this script writes into apps/demo, apps/site and packages/ui.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
if (!process.env.KASANE_DATA_DIR) {
  throw new Error('Set KASANE_DATA_DIR to the root of the Kasane dataset. It is not in this repository.');
}
const data = resolve(process.env.KASANE_DATA_DIR);
for (const dir of ['01_master_data', '03_general_ledger', '05_reporting', 'docs', 'demo']) {
  if (!existsSync(join(data, dir))) throw new Error(`KASANE_DATA_DIR has no ${dir}/: is ${data} the dataset's root?`);
}
const MAX_FILE_BYTES = 5 * 1024 * 1024; // the demo's per-file limit (apps/demo/src/lib/files.ts)

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch !== '\r') cell += ch;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function readCsv(rel) {
  const [header, ...rows] = parseCsv(readFileSync(join(data, rel), 'utf8'));
  return rows.filter((r) => r.length === header.length).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])));
}

function toCsv(rows, cols, { header = true } = {}) {
  const esc = (v) => {
    const s = v === undefined || v === null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  const lines = rows.map((r) => cols.map((c) => esc(r[c])).join(','));
  return (header ? [cols.join(','), ...lines] : lines).join('\n') + '\n';
}

const num = (v) => (v === '' || v === undefined ? 0 : Number(v));
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
// Stops the build when the data no longer says what the outputs claim, so no stale finding is written.
const must = (ok, message) => {
  if (!ok) throw new Error(`Kasane data no longer supports this: ${message}`);
};

// ---------------------------------------------------------------------------
// Load
// ---------------------------------------------------------------------------

const entities = readCsv('01_master_data/entities.csv');
const employees = readCsv('01_master_data/employees.csv');
const customers = readCsv('01_master_data/customers.csv');
const calendar = readCsv('01_master_data/fiscal_calendar.csv');
const fxRates = readCsv('01_master_data/fx_rates.csv');
const products = readCsv('01_master_data/products.csv');
const salesInvoices = readCsv('02_subledgers/sales_invoices.csv');
const supplierInvoices = readCsv('02_subledgers/supplier_invoices.csv');
const supplierPayments = readCsv('02_subledgers/supplier_payments.csv');
const installedBase = readCsv('02_subledgers/installed_base_monthly.csv');
const journal = readCsv('03_general_ledger/journal_entries.csv');
const trialBalance = readCsv('03_general_ledger/trial_balance_monthly.csv');
const plan = readCsv('04_planning/budget_forecast_monthly.csv');
const incomeStatement = readCsv('05_reporting/consolidated_income_statement_monthly.csv');
const balanceSheet = readCsv('05_reporting/consolidated_balance_sheet_monthly.csv');
const segments = readCsv('05_reporting/segment_results_monthly.csv');
const kpis = readCsv('05_reporting/kpi_monthly.csv');
const arAging = readCsv('05_reporting/ar_aging_monthly.csv');

// ---------------------------------------------------------------------------
// Periods
// ---------------------------------------------------------------------------

const closed = calendar.filter((r) => r.period_status === 'closed').map((r) => r.period);
const LAST_CLOSED = closed.at(-1); // 2026-09
const OPEN = calendar.find((r) => r.period_status === 'open');
const fyMonths = (fy) =>
  Array.from({ length: 12 }, (_, i) => {
    const m = ((3 + i) % 12) + 1;
    const y = m >= 4 ? fy : fy + 1;
    return `${y}-${String(m).padStart(2, '0')}`;
  });
const FY = Number(calendar.find((r) => r.period === LAST_CLOSED).fiscal_year.slice(2)); // 2026
const H1 = fyMonths(FY).slice(0, 6);
const H1_PY = fyMonths(FY - 1).slice(0, 6);
const FY_PY = fyMonths(FY - 1);
const FY_NOW = fyMonths(FY);

// ---------------------------------------------------------------------------
// Consolidated figures (JPY)
// ---------------------------------------------------------------------------

function isLine(scenario, periods, line) {
  return sum(
    incomeStatement
      .filter((r) => r.scenario === scenario && periods.includes(r.period) && r.line_item === line)
      .map((r) => num(r.amount_jpy)),
  );
}
const LINES = {
  netSales: 'Net sales',
  equipment: 'Net sales - equipment',
  consumables: 'Net sales - consumables',
  service: 'Net sales - maintenance and service',
  rental: 'Net sales - rental income',
  grossProfit: 'Gross profit',
  sga: 'Selling, general and administrative expenses',
  personnel: 'Personnel expenses',
  operatingProfit: 'Operating profit',
  ordinaryProfit: 'Ordinary profit',
  netIncome: 'Net income attributable to owners of parent',
};
const BUDGET = `BUD-FY${FY}`;
const FORECAST = `FC-FY${FY}-6+6`;
const FORECAST_JULY = `FC-FY${FY}-3+9`;

function figureSet(periods, pyPeriods) {
  return Object.fromEntries(
    Object.entries(LINES).map(([k, line]) => [
      k,
      {
        actual: isLine('ACTUAL', periods, line),
        budget: isLine(BUDGET, periods, line),
        priorYear: isLine('ACTUAL', pyPeriods, line),
      },
    ]),
  );
}
const h1 = figureSet(H1, H1_PY);
const lastMonth = figureSet([LAST_CLOSED], [H1_PY.at(-1)]);
const fyPrior = Object.fromEntries(Object.entries(LINES).map(([k, line]) => [k, isLine('ACTUAL', FY_PY, line)]));
const fyOutlook = Object.fromEntries(
  Object.entries(LINES).map(([k, line]) => [
    k,
    {
      budget: isLine(BUDGET, FY_NOW, line),
      forecastJuly: isLine(FORECAST_JULY, FY_NOW, line),
      forecast: isLine(FORECAST, FY_NOW, line),
    },
  ]),
);

const kpi = (id, period = LAST_CLOSED, scope = 'GROUP') =>
  num(kpis.find((r) => r.scope === scope && r.period === period && r.kpi_id === id)?.value);
const bsLine = (line, period = LAST_CLOSED) =>
  num(balanceSheet.find((r) => r.period === period && r.line_item === line)?.amount_jpy);

const segmentH1 = Object.values(
  segments
    .filter((r) => H1.includes(r.period))
    .reduce((acc, r) => {
      const s = (acc[r.segment] ??= { segment: r.segment, externalSales: 0, operatingProfit: 0 });
      s.externalSales += num(r.external_sales_jpy);
      s.operatingProfit += num(r.segment_operating_profit_jpy);
      return acc;
    }, {}),
);

// ---------------------------------------------------------------------------
// Exchange rates
// ---------------------------------------------------------------------------

const CURRENCIES = ['USD', 'EUR', 'GBP', 'CNY'];
const rate = (cur, type, period = '', fy = `FY${FY}`) =>
  num(
    fxRates.find(
      (r) => r.currency === cur && r.rate_type === type && (period ? r.period === period : r.fiscal_year === fy),
    )?.jpy_per_unit,
  );
const fx = Object.fromEntries(
  CURRENCIES.map((c) => [
    c,
    {
      budget: rate(c, 'BUDGET'),
      h1Average: Math.round((sum(H1.map((p) => rate(c, 'MONTHLY_AVERAGE', p))) / H1.length) * 100) / 100,
      closing: rate(c, 'MONTH_END_CLOSING', LAST_CLOSED),
    },
  ]),
);

// ---------------------------------------------------------------------------
// Entity ledgers (local currency, credit-positive P&L)
// ---------------------------------------------------------------------------

const isOperating = (a) => /^[456]/.test(a);
function ledger(entity, periods, accounts) {
  return sum(
    journal
      .filter((l) => l.entity_id === entity && periods.includes(l.period) && accounts(l.account_id))
      .map((l) => num(l.credit) - num(l.debit)),
  );
}
// ---------------------------------------------------------------------------
// H1 operating profit bridge, budget → actual (JPY). Each step computed, "other" is the remainder.
// ---------------------------------------------------------------------------

const SUBS = entities.filter((e) => e.parent_entity_id).map((e) => e.entity_id);
const funcCur = Object.fromEntries(entities.map((e) => [e.entity_id, e.functional_currency]));
let fxSubsidiaries = 0;
for (const e of SUBS) {
  const c = funcCur[e];
  for (const p of H1) {
    fxSubsidiaries += ledger(e, [p], isOperating) * (rate(c, 'MONTHLY_AVERAGE', p) - fx[c].budget);
  }
}
let fxIntercompany = 0;
for (const l of journal) {
  if (l.entity_id === 'KJP' && l.account_id === '4500' && H1.includes(l.period)) {
    const jpy = num(l.credit) - num(l.debit);
    fxIntercompany += jpy - (jpy / num(l.fx_rate)) * fx[l.txn_currency].budget;
  }
}
const allowanceKusLastMonth = -ledger('KUS', [LAST_CLOSED], (a) => a === '6800');
const greatLakesReserve = allowanceKusLastMonth * rate('USD', 'MONTHLY_AVERAGE', LAST_CLOSED);
const vacancy = h1.rental.actual - h1.rental.budget;
const personnel = h1.personnel.actual - h1.personnel.budget;
const bridgeSteps = [
  ['fx-subsidiaries', 'Exchange rates: subsidiary profits worth fewer yen', fxSubsidiaries],
  ['fx-intercompany', 'Exchange rates: KJP margin on intercompany sales', fxIntercompany],
  ['bad-debt', 'Great Lakes Duplicating Supply reserve (US)', -greatLakesReserve],
  ['vacancy', 'Seventh-floor vacancy (real estate)', vacancy],
  ['personnel', 'Personnel costs (hiring freeze)', personnel],
].map(([id, label, value]) => ({ id, label, value: Math.round(value) }));
const explained = sum(bridgeSteps.map((s) => s.value));
const operatingBridge = {
  budget: h1.operatingProfit.budget,
  steps: [
    ...bridgeSteps,
    {
      id: 'other',
      label: 'Gross profit at constant rates and other',
      value: h1.operatingProfit.actual - h1.operatingProfit.budget - explained,
    },
  ],
  actual: h1.operatingProfit.actual,
};

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------

const person = (id) => {
  const e = employees.find((r) => r.employee_id === id);
  const parts = e.full_name.split(' ');
  return {
    id,
    name: e.full_name,
    shortName: parts[0],
    title: e.job_title,
    entity: e.entity_id,
    email: e.email,
    // One letter since 2026-11-13 (docs/design-system.md §1 "Identity colour"). The field keeps
    // its name: AccountMenu's `user.initials` and every story read it.
    initials: parts[0][0].toUpperCase(),
    handle: `${parts[0][0]}.${parts.at(-1)}`.toLowerCase(),
  };
};
const PEOPLE_IDS = {
  ceo: 'E0001',
  cfo: 'E0002',
  controller: 'E0010',
  fpa: 'E0011',
  consolidation: 'E0012',
  treasury: 'E0013',
  tax: 'E0014',
  receivables: 'E0015',
  payables: 'E0016',
  plantCost: 'E0017',
  dataAnalyst: 'E0018',
  generalLedger: 'E0019',
  fpaAnalyst: 'E0020',
  fixedAssets: 'E0021',
  usController: 'E1002',
  usCredit: 'E1003',
  deFinance: 'E2002',
  ukController: 'E3002',
  ukAccountant: 'E3003',
  cnFinance: 'E4002',
  longName: 'E2021',
};
const people = Object.fromEntries(Object.entries(PEOPLE_IDS).map(([k, id]) => [k, person(id)]));

// ---------------------------------------------------------------------------
// Findings: what the checks raise. Every evidence value is read from the data, and `sources` are
// file names.
// ---------------------------------------------------------------------------

const P = {
  trialBalance: 'trial_balance_monthly.csv',
  coa: 'chart_of_accounts.csv',
  aging: 'ar_aging_monthly.csv',
  manualJournals: `manual_journal_entries_fy${FY}_h1.csv`,
  supplierInvoices: `supplier_invoices_fy${FY}_h1.csv`,
  supplierPayments: `supplier_payments_fy${FY}_h1.csv`,
  salesInvoices: `sales_invoices_${LAST_CLOSED}.csv`,
  budget: 'budget_forecast_monthly.csv',
  bank: `bank_export_kjp_${LAST_CLOSED}.csv`,
  profile: 'company_profile.md',
  policies: 'accounting_policies.md',
  closeCalendar: 'close_calendar.md',
  closeMemo: `close_memo_${LAST_CLOSED}.md`,
  forecastMemo: `forecast_memo_fy${FY}_6+6.md`,
  financeTeam: 'finance_team.md',
};

// 1. Self-approved manual entry over the approver's limit (KUK).
const selfApproved = journal.filter((l) => l.je_type === 'Manual' && l.created_by && l.created_by === l.approved_by);
const sa = selfApproved.find((l) => num(l.debit) > 0);
const saPerson = employees.find((e) => e.employee_id === sa?.created_by);
// 2. Revenue cut-off: invoiced in the closed month, delivered after it.
const cutoff = salesInvoices.find(
  (r) => r.period === LAST_CLOSED && r.delivery_date > r.invoice_date && r.delivery_date.slice(0, 7) !== LAST_CLOSED,
);
// 3. Great Lakes over its credit limit before its credit hold.
const gl = customers.find((c) => c.customer_name === 'Great Lakes Duplicating Supply');
const glLimit = num(gl.credit_limit);
const glHistory = arAging
  .filter((r) => r.customer_id === gl.customer_id)
  .map((r) => ({ period: r.period, open: num(r.total_open) }));
const glOverLimit = glHistory.filter((r) => r.open > glLimit);
const glLastReceipt = readCsv('02_subledgers/customer_receipts.csv')
  .filter((r) => r.customer_id === gl.customer_id)
  .map((r) => r.receipt_date)
  .sort()
  .at(-1);
// 4. Same supplier invoice number entered and paid twice.
const byKey = {};
for (const s of supplierInvoices) (byKey[`${s.supplier_id}|${s.supplier_invoice_number}`] ??= []).push(s);
const dup = Object.values(byKey).find((g) => g.length > 1 && !g[0].supplier_invoice_number.startsWith('INV-'));
const dupPaid = (dup ?? []).map((d) => supplierPayments.filter((p) => p.ap_invoice_id === d.ap_invoice_id).length > 0);
// The September lock: #close's panel says when it happened, and on which business day.
const lastClose = calendar.find((r) => r.period === LAST_CLOSED);
const closeDay = (() => {
  const d = new Date(`${lastClose.close_completed_date}T00:00:00Z`);
  let n = 0;
  for (let x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)); x <= d; x.setUTCDate(x.getUTCDate() + 1)) {
    if (x.getUTCDay() !== 0 && x.getUTCDay() !== 6) n++;
  }
  return n;
})();

// Each finding must still be true: change the data and the build stops here.
must(sa, 'a manual journal entry created and approved by the same person');
const saLines = journal.filter((l) => l.je_id === sa.je_id);
must(
  saLines.some((l) => l.account_id === '1300' && num(l.debit) > 0) &&
    saLines.some((l) => l.account_id === '6100' && num(l.credit) > 0),
  `${sa.je_id} moves advertising (6100) to prepaid expenses (1300)`,
);
must(saPerson && num(sa.debit) > num(saPerson.approval_limit_local), `${sa.je_id} is over its approver's limit`);
must(cutoff, `a ${LAST_CLOSED} invoice delivered after the month`);
must(glLastReceipt, 'a receipt from Great Lakes Duplicating Supply');
must(dup && dupPaid.some(Boolean), 'a supplier invoice number entered twice and paid');

const SYMBOL = { JPY: '¥', USD: '$', EUR: '€', GBP: '£', CNY: 'CN¥' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// Whole units below a million; one decimal in millions (two for non-yen) above it. Yen never shows decimals.
const money = (v, cur) => {
  const s = SYMBOL[cur];
  const a = Math.abs(v);
  const sign = v < 0 ? '−' : '';
  if (a >= 1e9) return `${sign}${s}${(a / 1e9).toFixed(cur === 'JPY' ? 1 : 2)}bn`;
  if (a >= 1e6) return `${sign}${s}${(a / 1e6).toFixed(cur === 'JPY' ? 1 : 2)}m`;
  const digits = cur === 'JPY' || Number.isInteger(a) ? 0 : 2;
  return `${sign}${s}${a.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
};
const fmtDate = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
};
const fmtPeriod = (p) => `${MONTHS[Number(p.slice(5)) - 1]} ${p.slice(0, 4)}`;
const longMonth = (p) =>
  new Date(`${p}-01T00:00:00Z`).toLocaleString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const shortDate = (iso) => fmtDate(iso).replace(/ \d{4}$/, '');
// "Sep 2025, Nov 2025 and every month from Mar 2026 to Jul 2026"
const fmtPeriods = (ps) => {
  const idx = (p) => Number(p.slice(0, 4)) * 12 + Number(p.slice(5));
  const runs = [];
  for (const p of ps) {
    const last = runs.at(-1);
    if (last && idx(p) === idx(last.at(-1)) + 1) last.push(p);
    else runs.push([p]);
  }
  const parts = runs.map((r) =>
    r.length > 2 ? `every month from ${fmtPeriod(r[0])} to ${fmtPeriod(r.at(-1))}` : r.map(fmtPeriod).join(', '),
  );
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0];
};

// The credit hold, from the close memo: the months over the limit are the month-ends before it.
const closeMemoFile = 'docs/commentary/2026-09_month_end_close_memo.md';
const glHold = readFileSync(join(data, closeMemoFile), 'utf8').match(/credit hold since (\d+) (\w{3})/);
must(glHold, 'the close memo gives the date Great Lakes went on credit hold');
must(
  fmtPeriod(LAST_CLOSED).startsWith(glHold[2]),
  `Great Lakes went on credit hold in ${LAST_CLOSED}, the month its month-ends are counted up to`,
);
const glHoldDate = `${glHold[1]} ${fmtPeriod(LAST_CLOSED)}`;
const glOverBeforeHold = glOverLimit.filter((r) => r.period < LAST_CLOSED);
must(glOverBeforeHold.length > 0, 'Great Lakes Duplicating Supply over its credit limit before its credit hold');

// The payment behind each entry of the duplicate, in the same order.
const dupPayments = (dup ?? []).map((d) => supplierPayments.find((p) => p.ap_invoice_id === d.ap_invoice_id));
must(dupPayments.every(Boolean), 'a payment against each entry of the duplicate');

// A finding states the rule the check applies, then what the books show. `words` must still be in the
// lines of the document that close-demo.json gives for the rule. A rule no document states has none.
const findings = [
  {
    id: 'self-approved-entry',
    rule: 'One person creates a manual journal entry, and another approves it.',
    words: 'must be created by one person and approved by another',
    evidence: `${sa.je_id} (${sa.entity_id}, ${fmtDate(sa.posting_date)}) moves ${money(num(sa.debit), sa.currency)} from advertising to prepaid expenses. The same person, ${sa.created_by}, created and approved it. Whether it was over their limit needs the employee master, which isn't in these files.`,
    sources: [P.financeTeam, P.manualJournals],
  },
  {
    id: 'revenue-cut-off',
    rule: 'Revenue belongs to the month of delivery.',
    words: 'revenue belongs to the period in which delivery occurs',
    evidence: `${cutoff.invoice_id} (${money(num(cutoff.net_amount), 'JPY')} net) is dated ${fmtDate(cutoff.invoice_date)} but delivered ${fmtDate(cutoff.delivery_date)}. Revenue belongs to the next month.`,
    sources: [P.policies, P.salesInvoices],
  },
  {
    id: 'credit-limit',
    rule: "A customer's balance stays within its credit limit.",
    words: `credit hold since ${glHold[1]} ${glHold[2]}`,
    evidence: `Its balance was over the ${money(glLimit, 'USD')} limit in ${fmtPeriods(
      glOverBeforeHold.map((r) => r.period),
    )}. The account went on credit hold on ${glHoldDate}, and the last payment arrived ${fmtDate(glLastReceipt)}.`,
    sources: [P.closeMemo, P.aging],
  },
  {
    id: 'duplicate-payment',
    rule: 'A supplier invoice number is entered and paid once.',
    evidence: `${dup[0].entity_id} entered supplier invoice ${dup[0].supplier_invoice_number} twice (${dup.map((d) => d.ap_invoice_id).join(' and ')}), ${money(num(dup[0].gross_amount), dup[0].currency)} each, and ${dupPaid.every(Boolean) ? 'paid both' : 'paid one'}.`,
    sources: [P.supplierInvoices, P.supplierPayments],
  },
];

// ---------------------------------------------------------------------------
// The dataset's files the demo and the site name
// ---------------------------------------------------------------------------

// Each file is built in memory and recorded, never written: the demo needs its name, kind and size,
// and a spreadsheet's first line, which the header check really reads.
const files = [];
const addFile = (name, kind, buf) => {
  const bytes = buf.length;
  if (bytes > MAX_FILE_BYTES) throw new Error(`${name} is ${bytes} bytes, over the demo's 5 MB limit`);
  const entry = { name, kind, bytes };
  if (kind === 'spreadsheet') entry.firstLine = buf.toString('utf8').split(/\r?\n/, 1)[0];
  files.push(entry);
};
const copy = (from) => readFileSync(join(data, from));
const writeText = (text) => Buffer.from(text);

addFile(P.profile, 'document', copy('docs/01_company_profile.md'));
addFile(P.policies, 'document', copy('docs/06_accounting_policies.md'));
addFile(P.closeCalendar, 'document', copy('docs/07_close_calendar.md'));
addFile(P.financeTeam, 'document', copy('docs/08_finance_team.md'));
addFile(P.closeMemo, 'document', copy(closeMemoFile));
addFile(P.forecastMemo, 'document', copy('docs/commentary/FY2026_6+6_forecast_memo.md'));
addFile(P.trialBalance, 'spreadsheet', copy('03_general_ledger/trial_balance_monthly.csv'));
addFile(P.coa, 'spreadsheet', copy('01_master_data/chart_of_accounts.csv'));
addFile(P.aging, 'spreadsheet', copy('05_reporting/ar_aging_monthly.csv'));
addFile(P.budget, 'spreadsheet', copy('04_planning/budget_forecast_monthly.csv'));
const jeCols = Object.keys(journal[0]);
const manualRows = journal.filter((l) => l.je_type === 'Manual' && H1.includes(l.period));
const supplierRows = supplierInvoices.filter((r) => H1.includes(r.period));
const salesRows = salesInvoices.filter((r) => r.period === LAST_CLOSED);
addFile(P.manualJournals, 'spreadsheet', writeText(toCsv(manualRows, jeCols)));
addFile(P.supplierInvoices, 'spreadsheet', writeText(toCsv(supplierRows, Object.keys(supplierInvoices[0]))));
addFile(P.salesInvoices, 'spreadsheet', writeText(toCsv(salesRows, Object.keys(salesInvoices[0]))));
const paymentRows = supplierPayments.filter((r) => H1.includes(r.payment_date.slice(0, 7)));
addFile(P.supplierPayments, 'spreadsheet', writeText(toCsv(paymentRows, Object.keys(supplierPayments[0]))));
// The bank export has no header row, as a bank portal produces it.
const opening = num(
  trialBalance.find((r) => r.entity_id === 'KJP' && r.period === LAST_CLOSED && r.account_id === '1000')
    .opening_balance,
);
const cashLines = journal.filter((l) => l.entity_id === 'KJP' && l.period === LAST_CLOSED && l.account_id === '1000');
let balance = opening;
const bankRows = cashLines.map((l) => {
  const out = num(l.credit);
  const inn = num(l.debit);
  balance += inn - out;
  return {
    date: l.posting_date,
    ref: l.document_ref,
    desc: l.je_description.replace(/ - \d{4}-\d{2}-\d{2}/, '').replace(/ \(\d+ documents\)/, ''),
    out: out || '',
    in: inn || '',
    balance,
  };
});
const closing = num(
  trialBalance.find((r) => r.entity_id === 'KJP' && r.period === LAST_CLOSED && r.account_id === '1000')
    .closing_balance,
);
if (balance !== closing) throw new Error(`bank export balance ${balance} does not tie to GL cash ${closing}`);
addFile(
  P.bank,
  'spreadsheet',
  writeText(toCsv(bankRows, ['date', 'ref', 'desc', 'out', 'in', 'balance'], { header: false })),
);

// ---------------------------------------------------------------------------
// Fixture values for stories
// ---------------------------------------------------------------------------

const ENTITY_ORDER = ['KJP', 'KUS', 'KDE', 'KUK', 'KCN'];
const orgs = ENTITY_ORDER.map((id) => {
  const e = entities.find((r) => r.entity_id === id);
  return {
    // Opaque ids, as the product issues them; the entity code is in entityId.
    id: `org_01HZX4J${'BCDEF'[ENTITY_ORDER.indexOf(id)]}`,
    entityId: id,
    name: e.legal_name,
    localName: e.local_name,
    currency: e.functional_currency,
    city: e.city,
  };
});
const ib = (period) => sum(installedBase.filter((r) => r.period === period).map((r) => num(r.closing_units)));
const consumablesShareFyPrior = Math.round((fyPrior.consumables / fyPrior.netSales) * 1000) / 10;
const groupHeadcount = kpi('headcount');

// Workspace projects as Kasane's finance team would name them. Periods come from the calendar.
const projects = [
  { id: 'prj_01J8Q4', name: `FY${FY} H1 close` },
  { id: 'prj_01J8Q3', name: `FY${FY} 6+6 forecast` },
  { id: 'prj_01J8Q2', name: `Q2 FY${FY} dealer rebates` },
  { id: 'prj_01J8Q1', name: `FY${FY - 1} year-end close` },
];
const longProjects = [
  { id: 'prj_01J8Q4', name: `FY${FY} H1 close — consolidation, eliminations and FX translation` },
  { id: 'prj_01J8Q3', name: `FY${FY} 6+6 forecast` },
  { id: 'prj_01J8Q5', name: `${gl.customer_name} — credit exposure and reserve review` },
];

const fixtures = {
  company: {
    name: 'Kasane',
    legalName: entities.find((e) => e.entity_id === 'KJP').legal_name,
    localName: entities.find((e) => e.entity_id === 'KJP').local_name,
    headquarters: 'Tokyo',
    fiscalYear: `FY${FY}`,
    fiscalYearLabel: `April ${FY} – March ${FY + 1}`,
    reportingCurrency: 'JPY',
    lastClosedPeriod: LAST_CLOSED,
    openPeriod: OPEN.period,
    dataLoadedThrough: OPEN.data_loaded_through,
    entities: ENTITY_ORDER.length,
    employees: groupHeadcount,
    installedBase: ib(LAST_CLOSED),
    fyPriorNetSales: fyPrior.netSales,
    consumablesSharePct: consumablesShareFyPrior,
  },
  orgs,
  projects,
  longProjects,
  people,
  products: products.map((p) => ({ sku: p.sku, name: p.product_name, line: p.product_line })),
  h1,
  lastMonth: { period: LAST_CLOSED, ...lastMonth },
  fyOutlook,
  operatingBridge,
  segmentsH1: segmentH1,
  balance: {
    period: LAST_CLOSED,
    cash: bsLine('Cash and deposits'),
    tradeReceivables: bsLine('Trade receivables'),
    inventories: bsLine('Inventories'),
    netAssets: bsLine('Total net assets (equity)'),
    netCash: kpi('net_cash'),
    dsoDays: Math.round(kpi('dso_days') * 10) / 10,
    contractRenewalPct: Math.round(kpi('contract_renewal_rate_ttm_pct') * 10) / 10,
    // At the end of the previous fiscal year (March), for a like-for-like delta.
    contractRenewalPctFyStart: Math.round(kpi('contract_renewal_rate_ttm_pct', `${FY}-03`) * 10) / 10,
    dioDays: Math.round(kpi('dio_days') * 10) / 10,
  },
  fx,
  greatLakes: {
    customerId: gl.customer_id,
    name: gl.customer_name,
    creditLimit: glLimit,
    openAtClose: glHistory.at(-1).open,
    lastReceipt: glLastReceipt,
    reserveUsd: Math.round(allowanceKusLastMonth * 100) / 100,
    reserveJpy: Math.round(greatLakesReserve),
  },
};

// ---------------------------------------------------------------------------
// Write the fixtures
// ---------------------------------------------------------------------------

// The demo shows these strings as copy, so apostrophes are typographic (’),
// matching the hand-written UI around them. Applied to the copy fields only.
const curly = (text) => text.replace(/(\p{L})'(\p{L})/gu, '$1\u2019$2');
const curlyCopy = (item) =>
  Object.fromEntries(Object.entries(item).map(([k, v]) => [k, ['rule', 'evidence'].includes(k) ? curly(v) : v]));

const banner = (purpose) =>
  `// GENERATED by apps/demo/scripts/export-fixtures.mjs from the Kasane dataset. Do not edit by hand.\n// ${purpose}\n// Kasane Corporation is fictional. Amounts are in each entity's currency; group figures are JPY.\n\n`;

async function writeFormatted(rel, body) {
  const path = join(root, rel);
  mkdirSync(dirname(path), { recursive: true });
  const config = (await prettier.resolveConfig(path)) ?? {};
  writeFileSync(path, await prettier.format(body, { ...config, filepath: path }));
}

const writeJson = (rel, value) => writeFormatted(rel, JSON.stringify(value));

const asConst = (name, value) => `export const ${name} = ${JSON.stringify(value, null, 2)};\n\n`;

await writeFormatted(
  'packages/ui/src/fixtures/kasane.ts',
  banner('Story fixtures only. Never export this module from src/index.ts.') +
    Object.entries(fixtures)
      .map(([k, v]) => asConst(k, v))
      .join(''),
);

// ---------------------------------------------------------------------------
// The Kasane app: the scripted workspace. The copy is authored in demo/close-demo.json; every
// figure in it is a {token} filled here from the data, and the people are employee ids.
// ---------------------------------------------------------------------------

const closeSource = JSON.parse(readFileSync(join(data, 'demo/close-demo.json'), 'utf8'));
const fileNames = new Set(files.map((f) => f.name));
const fileText = (name) => readFileSync(join(data, ...filePath(name)), 'utf8');
function filePath(name) {
  const docs = {
    [P.policies]: 'docs/06_accounting_policies.md',
    [P.closeCalendar]: 'docs/07_close_calendar.md',
    [P.closeMemo]: closeMemoFile,
    [P.financeTeam]: 'docs/08_finance_team.md',
    [P.forecastMemo]: 'docs/commentary/FY2026_6+6_forecast_memo.md',
  };
  must(docs[name], `a path for ${name}`);
  return [docs[name]];
}

// People: each must be an employee. `identity` is the person's position in this list, from 1:
// Avatar turns it into one of §1's four grounds.
const closePeople = Object.fromEntries(
  Object.entries(closeSource.people).map(([key, id], i) => {
    must(
      employees.some((e) => e.employee_id === id),
      `employee ${id} (${key}) in employees.csv`,
    );
    const p = person(id);
    // `handle` is the stories': no screen of the demo reads it.
    const { handle: _handle, ...read } = p;
    return [key, { key, ...read, identity: i + 1 }];
  }),
);

// Receivables, for #receivables: external customers only, as the aging file marks them.
const yenMillions = (v) => `${v < 0 ? '−' : ''}¥${Math.round(Math.abs(v) / 1e6).toLocaleString('en-US')}m`;
const PRIOR_CLOSED = arAging
  .map((r) => r.period)
  .filter((p) => p < LAST_CLOSED)
  .sort()
  .at(-1);
const externalAging = (period) => arAging.filter((r) => r.period === period && r.is_intercompany === 'N');
const arTotal = (period) => sum(externalAging(period).map((r) => num(r.total_open_jpy)));
// A row's buckets in yen, at the rate its own yen total implies. What isn't past due takes the
// remainder, unapplied credits included, so each row adds up to the file's yen total exactly.
const agingInYen = (r) => {
  const rate = num(r.total_open_jpy) / num(r.total_open);
  const days1to60 = Math.round((num(r.past_due_1_30) + num(r.past_due_31_60)) * rate);
  const over60 = Math.round((num(r.past_due_61_90) + num(r.past_due_91_180) + num(r.past_due_over_180)) * rate);
  const total = num(r.total_open_jpy);
  return { notDue: total - days1to60 - over60, days1to60, over60, total };
};
const AGING_COLUMNS = ['notDue', 'days1to60', 'over60', 'total'];
const agingRows = entities
  .map((e) => {
    const rows = externalAging(LAST_CLOSED).filter((r) => r.entity_id === e.entity_id && num(r.total_open) !== 0);
    const yen = rows.map(agingInYen);
    return { entity: e.entity_id, ...Object.fromEntries(AGING_COLUMNS.map((c) => [c, sum(yen.map((y) => y[c]))])) };
  })
  .filter((r) => r.total !== 0);
must(sum(agingRows.map((r) => r.total)) === arTotal(LAST_CLOSED), 'the aging table adds up to external receivables');
const glAging = agingInYen(arAging.find((r) => r.customer_id === gl.customer_id && r.period === LAST_CLOSED));
must(
  glAging.over60 / agingRows.find((r) => r.entity_id === gl.entity_id || r.entity === gl.entity_id).over60 > 0.8,
  "Great Lakes is nearly all of its company's receivables over 60 days past due",
);

// Payables, for #payables: the latest payment run in the file, to outside suppliers only.
const externalPayments = supplierPayments.filter((p) => p.method !== 'Intercompany settlement');
const lastRunDate = externalPayments
  .map((p) => p.payment_date)
  .sort()
  .at(-1);
must(lastRunDate < closeSource.scene.date, 'the latest payment run is before the scene');
must(new Date(`${lastRunDate}T00:00:00Z`).getUTCDay() === 5, 'the latest payment run was on a Friday');
const paymentRuns = entities
  .map((e) => {
    const paid = externalPayments.filter((p) => p.payment_date === lastRunDate && p.entity_id === e.entity_id);
    must(
      new Set(paid.map((p) => `${p.currency}|${p.method}`)).size <= 1,
      `${e.entity_id}'s run is one currency, one method`,
    );
    return paid.length
      ? {
          entity: e.entity_id,
          method: paid[0].method,
          payments: paid.length,
          amount: Math.round(sum(paid.map((p) => num(p.amount))) * 100) / 100,
          currency: paid[0].currency,
        }
      : null;
  })
  .filter(Boolean);
must(paymentRuns.length > 1, 'more than one company ran payments on the latest run date');

// The figures the copy may use.
const cutoffLine = readCsv('02_subledgers/sales_invoice_lines.csv').filter((l) => l.invoice_id === cutoff.invoice_id);
must(cutoffLine.length === 1, `${cutoff.invoice_id} has one invoice line`);
const [cutoffItem] = cutoffLine;
must(
  num(cutoffItem.net_amount) === num(cutoff.net_amount),
  `${cutoff.invoice_id}'s line and header agree on the net amount`,
);
const cutoffShipped = cutoff.note.match(/shipped from Tsukuba (\d+ \w{3})/)?.[1];
must(cutoffShipped, `${cutoff.invoice_id}'s note says when it shipped from Tsukuba`);
const cutoffBefore = sum(
  salesInvoices
    .filter((r) => r.period === LAST_CLOSED && r.delivery_date.slice(0, 7) > LAST_CLOSED)
    .map((r) => num(r.net_amount)),
);
must(
  cutoffBefore === num(cutoff.net_amount),
  `${cutoff.invoice_id} is the only ${LAST_CLOSED} invoice delivered later`,
);
const calendarText = fileText(P.closeCalendar);
const earningsRelease = calendarText.match(/earnings release[^|]*\| \w{3} (\d+ \w{3}) \d{4}/)?.[1];
must(earningsRelease, 'close_calendar.md gives the H1 earnings release date');
const auditFieldwork = calendarText.match(/Auditor interim review fieldwork \| ([^(|]+?) \(/)?.[1];
must(auditFieldwork, "close_calendar.md gives the auditors' interim fieldwork dates");
const legalDecision = fileText(P.closeMemo).match(/legal decision on recovery by (\d+ \w{3})/)?.[1];
must(legalDecision, 'the close memo gives the date legal decides on Great Lakes');
// What the agents' scripted answers claim, each read from the file the answer names.
const lateInvoices = salesRows.filter((r) => r.delivery_date.slice(0, 7) > LAST_CLOSED);
must(lateInvoices.length === 1, `one ${LAST_CLOSED} invoice delivered after the month`);
const numbersEnteredTwice = Object.values(
  supplierRows.reduce((acc, r) => {
    (acc[`${r.supplier_id}|${r.supplier_invoice_number}`] ??= []).push(r);
    return acc;
  }, {}),
).filter((g) => g.length > 1);
must(numbersEnteredTwice.length === 1, `one supplier invoice number entered twice in FY${FY} H1`);
const [dupFirst, dupSecond] = dup;
must(
  dup.length === 2 &&
    dupFirst.supplier_id === dupSecond.supplier_id &&
    num(dupFirst.gross_amount) === num(dupSecond.gross_amount) &&
    dupFirst.invoice_date !== dupSecond.invoice_date &&
    dupFirst.description !== dupSecond.description,
  'the two duplicate entries differ only in date and description',
);
const selfApprovedInFile = new Set(manualRows.filter((l) => l.created_by === l.approved_by).map((l) => l.je_id));
must(selfApprovedInFile.size === 1 && selfApprovedInFile.has(sa.je_id), `${sa.je_id} is the one self-approved entry`);
const manualEntryCount = new Set(manualRows.map((l) => l.je_id)).size;
const agingPeriods = arAging.map((r) => r.period).sort();
must(
  glHistory.at(-1).period === agingPeriods.at(-1) && glHistory[0].period === agingPeriods[0],
  'the aging file and the Great Lakes history span the same months',
);
must(
  /revenue belongs to the period in which delivery occurs/i.test(fileText(P.policies)) &&
    /`delivery_date` on each invoice is the control field/.test(fileText(P.policies)),
  'the accounting policies still put revenue in the month of delivery, with the delivery date as the control',
);

const closeTokens = {
  lastClosedLabel: longMonth(LAST_CLOSED).split(' ')[0],
  openLabel: longMonth(OPEN.period).split(' ')[0],
  closeDay: String(closeDay),
  cutoffInvoice: cutoff.invoice_id,
  cutoffNet: money(num(cutoff.net_amount), 'JPY'),
  cutoffInvoiceDate: shortDate(cutoff.invoice_date),
  cutoffDeliveryDate: shortDate(cutoff.delivery_date),
  cutoffShipped,
  earningsRelease,
  dupEntity: dup[0].entity_id,
  dupNumber: dup[0].supplier_invoice_number,
  dupAmount: money(num(dup[0].gross_amount), dup[0].currency),
  saEntry: sa.je_id,
  saEntity: sa.entity_id,
  lastRunDate: shortDate(lastRunDate),
  glLastReceipt: fmtDate(glLastReceipt),
  lastClosedMonth: longMonth(LAST_CLOSED).replace(/ \d{4}$/, ''),
  arTotalPrior: yenMillions(arTotal(PRIOR_CLOSED)),
  saAmount: money(num(sa.debit), sa.currency),
  glLimit: money(glLimit, 'USD'),
  glOverCount: String(glOverBeforeHold.length),
  glHoldDate,
  legalDecision,
  auditFieldwork,
  openPeriod: longMonth(OPEN.period),
  lastClosedPeriod: longMonth(LAST_CLOSED),
  lockDate: fmtDate(lastClose.close_completed_date),
  sceneDate: fmtDate(closeSource.scene.date),
  fiscalYear: `FY${FY}`,
  fiscalHalf: `FY${FY} H1`,
  sepInvoiceCount: salesRows.length.toLocaleString('en-US'),
  supplierInvoiceCount: supplierRows.length.toLocaleString('en-US'),
  dupFirst: dupFirst.ap_invoice_id,
  dupFirstDate: fmtDate(dupFirst.invoice_date),
  dupFirstDescription: dupFirst.description,
  dupSecond: dupSecond.ap_invoice_id,
  dupSecondDate: fmtDate(dupSecond.invoice_date),
  dupSecondDescription: dupSecond.description,
  manualEntryCount: manualEntryCount.toLocaleString('en-US'),
  saCreator: sa.created_by,
  saDate: fmtDate(sa.posting_date),
  saDebitAccount: saLines.find((l) => num(l.debit) > 0).account_id,
  saCreditAccount: saLines.find((l) => num(l.credit) > 0).account_id,
  glOverPeriods: fmtPeriods(glOverBeforeHold.map((r) => r.period)),
  glFirstPeriod: fmtPeriod(glHistory[0].period),
  glLastPeriod: fmtPeriod(glHistory.at(-1).period),
  glOpen: money(glHistory.at(-1).open, 'USD'),
  entityCount: String(fixtures.company.entities),
};
const fill = (text) =>
  curly(
    text.replace(/\{(\w+)\}/g, (_, k) => {
      must(k in closeTokens, `a value for {${k}} in close-demo.json`);
      return closeTokens[k];
    }),
  );
const fillAll = (v) =>
  typeof v === 'string'
    ? fill(v)
    : Array.isArray(v)
      ? v.map(fillAll)
      : v && typeof v === 'object'
        ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fillAll(x)]))
        : v;

// Each finding's entity and period, for its task row.
const FINDING_SCOPE = {
  'revenue-cut-off': `${cutoff.entity_id}, ${fmtPeriod(cutoff.period)}`,
  'duplicate-payment': `${dupFirst.entity_id}, ${fmtPeriod(dupFirst.period)}`,
  'self-approved-entry': `${sa.entity_id}, ${fmtPeriod(sa.period)}`,
  'credit-limit': `${gl.entity_id}, up to ${fmtPeriod(glHistory.at(-1).period)}`,
};

// The documents: every file a finding rests on or an agent reads, in a fixed order: text files, then
// CSVs, each alphabetical. The same dataset always produces the same order.
const DOCUMENT_ORDER = { document: 0, spreadsheet: 1 };
const byCodeUnit = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const documentFiles = [
  ...new Set([...findings.flatMap((f) => f.sources), ...closeSource.agents.flatMap((a) => a.reads)]),
]
  .map((name) => {
    const file = files.find((f) => f.name === name);
    must(file, `${name} (a finding's source or an agent's read) is one of the exported files`);
    return file;
  })
  .sort((a, b) => DOCUMENT_ORDER[a.kind] - DOCUMENT_ORDER[b.kind] || byCodeUnit(a.name, b.name));
const SLUGS = {
  [P.policies]: 'accounting-policies',
  [P.closeCalendar]: 'close-calendar',
  [P.closeMemo]: 'close-memo',
  [P.financeTeam]: 'finance-team',
  [P.aging]: 'ar-aging',
  [P.manualJournals]: 'manual-journals',
  [P.salesInvoices]: 'sales-invoices',
  [P.supplierInvoices]: 'supplier-invoices',
  [P.supplierPayments]: 'supplier-payments',
};
const slugOf = (name) => {
  must(SLUGS[name], `a slug for ${name}`);
  return SLUGS[name];
};

// What each CSV extract shows. Only the columns a reader needs to check a finding, the evidence
// first, so it's on screen before the table has to scroll: the count above the extract says how many
// were left out. Headers are the file's own names (docs/agent-voice.md).
const mono = (name) => ({ name, style: 'id' });
const text = (name) => ({ name });
const figure = (name) => ({ name, style: 'figure' });
const CSV_TABLES = {
  [P.aging]: {
    rows: arAging,
    all: Object.keys(arAging[0]).length,
    columns: [
      text('period'),
      mono('customer_id'),
      figure('total_open'),
      text('currency'),
      figure('current'),
      figure('past_due_1_30'),
      figure('past_due_31_60'),
      text('oldest_due_date'),
    ],
  },
  [P.manualJournals]: {
    rows: manualRows,
    all: jeCols.length,
    columns: [
      mono('je_id'),
      figure('line_no'),
      mono('created_by'),
      mono('approved_by'),
      figure('debit'),
      figure('credit'),
      text('currency'),
      mono('account_id'),
      text('account_name'),
      text('posting_date'),
      text('entity_id'),
    ],
  },
  [P.salesInvoices]: {
    rows: salesRows,
    all: Object.keys(salesInvoices[0]).length,
    columns: [
      mono('invoice_id'),
      text('invoice_date'),
      text('delivery_date'),
      figure('net_amount'),
      text('currency'),
      text('entity_id'),
      mono('customer_id'),
    ],
  },
  [P.supplierInvoices]: {
    rows: supplierRows,
    all: Object.keys(supplierInvoices[0]).length,
    columns: [
      mono('ap_invoice_id'),
      mono('supplier_invoice_number'),
      text('invoice_date'),
      text('description'),
      figure('gross_amount'),
      figure('amount_paid'),
      text('currency'),
      text('entity_id'),
      mono('supplier_id'),
    ],
  },
  [P.supplierPayments]: {
    rows: paymentRows,
    all: Object.keys(supplierPayments[0]).length,
    columns: [
      mono('payment_id'),
      mono('ap_invoice_id'),
      text('payment_date'),
      figure('amount'),
      text('currency'),
      text('entity_id'),
      mono('supplier_id'),
    ],
    covers: `All ${entities.length} entities, payments dated ${fmtPeriod(H1[0])} to ${fmtPeriod(H1.at(-1))}`,
  },
};

// The records in a CSV each finding rests on. When they aren't next to each other, the extract is the
// file's rows for `whole` instead, and the count says so.
const dupSupplierName = readCsv('01_master_data/suppliers.csv').find(
  (r) => r.supplier_id === dupFirst.supplier_id,
)?.supplier_name;
must(dupSupplierName, `supplier ${dupFirst.supplier_id} in suppliers.csv`);
const supplierRowsOfDup = { label: dupSupplierName, match: (r) => r.supplier_id === dupFirst.supplier_id };
const ITEM_RECORDS = [
  {
    finding: 'revenue-cut-off',
    file: P.salesInvoices,
    ids: [cutoff.invoice_id],
    isRecord: (r) => r.invoice_id === cutoff.invoice_id,
  },
  {
    finding: 'duplicate-payment',
    file: P.supplierInvoices,
    ids: dup.map((d) => d.ap_invoice_id),
    isRecord: (r) => dup.some((d) => d.ap_invoice_id === r.ap_invoice_id),
    whole: supplierRowsOfDup,
  },
  {
    finding: 'duplicate-payment',
    file: P.supplierPayments,
    ids: dupPayments.map((p) => p.payment_id),
    isRecord: (r) => dupPayments.some((p) => p.payment_id === r.payment_id),
    whole: supplierRowsOfDup,
  },
  { finding: 'self-approved-entry', file: P.manualJournals, ids: [sa.je_id], isRecord: (r) => r.je_id === sa.je_id },
  {
    finding: 'credit-limit',
    file: P.aging,
    ids: [gl.customer_id],
    isRecord: (r) => r.customer_id === gl.customer_id && glOverBeforeHold.some((m) => m.period === r.period),
    whole: { label: gl.customer_name, match: (r) => r.customer_id === gl.customer_id },
  },
];

const EXTRACT_ROWS_EITHER_SIDE = 10;
const count = (n) => n.toLocaleString('en-US');

// The extract, and which of its rows hold the record: the finding's ref keeps those, not the document.
const recordRows = {};
function csvTable(name) {
  const table = CSV_TABLES[name];
  must(table, `an extract layout for ${name}`);
  const record = ITEM_RECORDS.find((c) => c.file === name);
  must(record, `the record ${name} is read for`);
  const hits = table.rows.flatMap((r, i) => (record.isRecord(r) ? [i] : []));
  must(hits.length > 0, `${name} holds its record (${record.ids.join(', ')})`);
  let rows;
  let rowsFor;
  if (hits.at(-1) - hits[0] + 1 === hits.length) {
    rows = table.rows.slice(
      Math.max(0, hits[0] - EXTRACT_ROWS_EITHER_SIDE),
      hits.at(-1) + EXTRACT_ROWS_EITHER_SIDE + 1,
    );
  } else {
    must(record.whole, `${name}'s records are apart, so its extract needs whole rows to show`);
    rows = table.rows.filter(record.whole.match);
    rowsFor = record.whole.label;
  }
  recordRows[name] = rows.flatMap((r, i) => (record.isRecord(r) ? [i] : []));
  const names = table.columns.map((c) => c.name);
  return {
    rowCount: table.rows.length,
    columnCount: table.all,
    ...(rowsFor ? { rowsFor } : {}),
    columns: table.columns,
    rows: rows.map((r) => names.map((k) => r[k])),
  };
}

function fileLines(name) {
  const lines = fileText(name).split('\n');
  return lines.at(-1) === '' ? lines.slice(0, -1) : lines;
}

// A document's named section, as close-demo.json gives it, or its first section. A section runs to the
// next heading at its level or above.
function documentText(name) {
  const lines = fileLines(name);
  const section = closeSource.sources[name]?.section;
  const level = (line) => line.match(/^(#+) /)?.[1].length ?? 0;
  let from = 0;
  let to;
  if (section) {
    from = lines.findIndex((l) => level(l) > 0 && l.replace(/^#+ /, '').startsWith(section));
    must(from >= 0, `${name} has a section named "${section}"`);
    const rest = lines.slice(from + 1).findIndex((l) => level(l) > 0 && level(l) <= level(lines[from]));
    to = rest < 0 ? lines.length : from + 1 + rest;
  } else {
    const second = lines.slice(1).findIndex((l) => level(l) > 0);
    to = second < 0 ? lines.length : second + 1;
  }
  for (const e of closeSource.exceptions.filter((x) => x.quote?.file === name))
    must(
      e.quote.lines[0] > from && e.quote.lines[1] <= to,
      `${name}'s extract shows lines ${e.quote.lines.join(' to ')}, which ${e.id}'s rule rests on`,
    );
  return {
    ...(section ? { section } : {}),
    firstLine: from + 1,
    lineCount: lines.length,
    lines: lines.slice(from, to),
  };
}

function csvCovers(name) {
  const { rows, covers } = CSV_TABLES[name];
  if (covers) return covers;
  const ents = [...new Set(rows.map((r) => r.entity_id))];
  const periods = rows.map((r) => r.period).sort();
  must(ents[0] && periods[0], `${name} has entity and period columns, or close-demo.json says what it covers`);
  const who = ents.length === entities.length ? `All ${entities.length} entities` : ents.join(', ');
  const when =
    periods[0] === periods.at(-1) ? fmtPeriod(periods[0]) : `${fmtPeriod(periods[0])} to ${fmtPeriod(periods.at(-1))}`;
  return `${who}, ${when}`;
}

const documents = documentFiles.map((file) => {
  const csv = file.kind === 'spreadsheet';
  const authored = closeSource.sources[file.name]?.covers;
  const about = authored ? fill(authored) : csv ? csvCovers(file.name) : undefined;
  must(about, `close-demo.json says what ${file.name} covers`);
  return {
    slug: slugOf(file.name),
    file: file.name,
    about,
    size: file.bytes,
    ...(csv ? { table: csvTable(file.name) } : { text: documentText(file.name) }),
  };
});

// A finding owns its links: the lines its rule rests on, and the rows that show the evidence.
function refsOf(e, finding) {
  return finding.sources.map((name) => {
    if (name === e.quote?.file) return { doc: slugOf(name), lines: e.quote.lines };
    must(
      ITEM_RECORDS.some((c) => c.finding === e.id && c.file === name),
      `${e.id} says which record in ${name} it rests on`,
    );
    return { doc: slugOf(name), rows: recordRows[name] };
  });
}

// A rule a document states: its lines must still say it.
const ruleStands = (e, finding) => {
  must(!finding.words === !e.quote, `${e.id} quotes a document exactly when its rule rests on one`);
  if (!e.quote) return;
  must(e.quote.file === finding.sources[0], `${e.id} quotes ${finding.sources[0]} for its rule`);
  const lines = fileLines(e.quote.file);
  const [from, to] = e.quote.lines;
  must(from >= 1 && to >= from && to <= lines.length, `${e.quote.file} has lines ${from} to ${to} (${e.id})`);
  must(
    lines
      .slice(from - 1, to)
      .join(' ')
      .toLowerCase()
      .includes(finding.words.toLowerCase()),
    `${e.quote.file} says "${finding.words}" in lines ${from} to ${to}`,
  );
};

// Exceptions: one per finding, in the order the channel shows them, each with its evidence.
const agentKeys = closeSource.agents.map((a) => a.key);
const memberKeys = new Set([...Object.keys(closePeople), ...agentKeys]);
const mustBeMember = (key, where) =>
  must(memberKeys.has(key), `${key} (${where}) is a person or an agent in close-demo.json`);
const channelIds = closeSource.channels.map((c) => c.id);
must(
  closeSource.exceptions.length === findings.length &&
    findings.every((c) => closeSource.exceptions.some((e) => e.id === c.id)),
  'close-demo.json has one exception per finding',
);
const closeExceptions = closeSource.exceptions.map((e) => {
  const finding = findings.find((c) => c.id === e.id);
  must(agentKeys.includes(e.agent), `${e.id} is raised by an agent in close-demo.json`);
  must(channelIds.includes(e.channel), `${e.id} sits in a channel in close-demo.json`);
  for (const r of e.replies) mustBeMember(r.author, `${e.id} reply`);
  if (e.resolution) mustBeMember(e.resolution.by, `${e.id} resolution`);
  for (const s of finding.sources) must(fileNames.has(s), `${s} (${e.id}) is one of the exported files`);
  // Sources needs it (docs/agent-voice.md principle 4): [] says every part was checked.
  must(Array.isArray(e.notChecked), `${e.id} says what wasn't checked (notChecked, [] for nothing)`);
  ruleStands(e, finding);
  const { quote: _quote, ...authored } = e;
  return fillAll({
    ...authored,
    scope: FINDING_SCOPE[e.id],
    rule: curly(finding.rule),
    evidence: curly(finding.evidence),
    refs: refsOf(e, finding),
  });
});

for (const c of closeSource.channels) {
  for (const m of c.members) mustBeMember(m, `#${c.name}`);
  mustBeMember(c.owner, `#${c.name}'s owner`);
}
for (const m of closeSource.directMessages) must(m in closePeople, `${m} (direct messages) is a person`);
must(closeSource.agentRules.setUpBy in closePeople, 'the agents are set up by a person');
for (const a of closeSource.agents) {
  must(
    findings.some((c) => c.id === a.finding),
    `${a.key}'s finding ${a.finding} exists`,
  );
  must(a.starters.length === 2, `${a.key} has two suggested questions`);
  for (const f of a.reads) must(fileNames.has(f), `${f} (${a.key} reads) is one of the exported files`);
  for (const q of a.starters) {
    // Sources needs it (docs/agent-voice.md principle 4).
    must(Array.isArray(q.notChecked), `${a.key}: "${q.question}" says what wasn't checked`);
    for (const f of q.sources) must(a.reads.includes(f), `${f} (${a.key}: "${q.question}") is in ${a.key}'s reads`);
  }
}

// The proposed reversal: the invoice's own lines, from the chart of accounts. Debits equal credits.
const coa = readCsv('01_master_data/chart_of_accounts.csv');
const account = (id) => {
  const a = coa.find((r) => r.account_id === id);
  must(a, `account ${id} in chart_of_accounts.csv`);
  return { account: id, name: a.account_name };
};
must(cutoffItem.revenue_account_id === '4000', `${cutoff.invoice_id} is equipment revenue (4000)`);
const reversal = [
  { ...account('4000'), debit: num(cutoff.net_amount), credit: 0 },
  { ...account('2300'), debit: num(cutoff.tax_amount), credit: 0 },
  { ...account('1100'), debit: 0, credit: num(cutoff.gross_amount) },
  { ...account('1200'), debit: num(cutoffItem.cost_amount_local), credit: 0 },
  { ...account('5000'), debit: 0, credit: num(cutoffItem.cost_amount_local) },
];
must(
  sum(reversal.map((l) => l.debit)) === sum(reversal.map((l) => l.credit)),
  `the ${cutoff.invoice_id} reversal balances`,
);

// The duplicate's proposed reversal (the site's hero, 2026-11-16): the second entry's own
// lines, from the chart of accounts. Payable debited, so the supplier owes it back; the
// expense it was booked to credited. No tax line, so a taxed duplicate fails here first.
must(num(dupSecond.tax_amount) === 0, `${dupSecond.ap_invoice_id} carries no tax`);
const dupReversal = [
  { ...account(dupSecond.payable_account_id), debit: num(dupSecond.gross_amount), credit: 0 },
  { ...account(dupSecond.expense_account_id), debit: 0, credit: num(dupSecond.net_amount) },
];
must(
  sum(dupReversal.map((l) => l.debit)) === sum(dupReversal.map((l) => l.credit)),
  `the ${dupSecond.ap_invoice_id} reversal balances`,
);
must(closeSource.hero.exception === 'revenue-cut-off', 'the hero decision is the revenue cut-off');
must(
  closeSource.hero.options.some((o) => o.id === closeSource.hero.delegate.option),
  'the option "Choose for me" picks is one of the hero options',
);

// Checks: the before and after figure of each tie-out the close panel shows.
const closeChecks = [
  {
    id: 'revenue-cut-off',
    label: 'Revenue timing',
    meaning: `${fmtPeriod(LAST_CLOSED)} revenue on invoices delivered after the month`,
    currency: 'JPY',
    before: cutoffBefore,
    after: 0,
  },
  {
    id: 'duplicate-payment',
    label: 'Supplier payments',
    meaning: 'Paid twice on one supplier invoice number',
    currency: dup[0].currency,
    before: num(dup[0].gross_amount) * (dupPaid.filter(Boolean).length - 1),
    after: 0,
  },
].map((c) => ({ ...c, beforeLabel: money(c.before, c.currency), afterLabel: money(c.after, c.currency) }));
for (const c of closeChecks) must(c.before > 0, `the ${c.id} check has something to fix`);
must(Number.isInteger(closeSource.typingMs) && closeSource.typingMs > 0, 'close-demo.json gives typingMs');

const closeAgents = fillAll(closeSource.agents).map((a) => ({
  ...a,
  reads: a.reads.map(slugOf),
  starters: a.starters.map((q) => ({ ...q, sources: q.sources.map(slugOf) })),
}));

// New chat: the questions that cross agents. Each answer is one agent's, and points at copy that
// exists (its finding, or one of its suggested questions) or is written here for a question no file
// answers. Resolved here, so the app matches a question and shows what it's given.
must(
  closeSource.newChat.questions.filter((q) => q.suggested !== false).length >= 4,
  'New chat suggests four questions',
);
const newChat = {
  description: curly(closeSource.newChat.description),
  placeholder: closeSource.newChat.placeholder,
  questions: closeSource.newChat.questions.map((q) => ({
    question: fill(q.question),
    suggested: q.suggested !== false,
    answers: q.answers.map((a) => {
      const agent = closeAgents.find((x) => x.key === a.agent);
      must(agent, `${a.agent} ("${q.question}") is an agent in close-demo.json`);
      if (a.finding) {
        const e = closeExceptions.find((x) => x.id === agent.finding);
        return {
          agent: agent.key,
          finding: e.id,
          answer: e.summary,
          sources: e.refs.map((r) => r.doc),
          notChecked: e.notChecked,
        };
      }
      if (a.starter) {
        const starter = agent.starters.find((x) => x.question === fill(a.starter));
        must(starter, `"${a.starter}" ("${q.question}") is one of ${agent.key}'s suggested questions`);
        return { agent: agent.key, answer: starter.answer, sources: starter.sources, notChecked: starter.notChecked };
      }
      must(
        a.answer && Array.isArray(a.notChecked),
        `${a.agent}: "${q.question}" has an answer and says what wasn't checked`,
      );
      for (const f of a.sources) {
        must(
          closeSource.agents.find((x) => x.key === a.agent).reads.includes(f),
          `${f} ("${q.question}") is in ${a.agent}'s reads`,
        );
      }
      return {
        agent: agent.key,
        answer: fill(a.answer),
        sources: a.sources.map(slugOf),
        notChecked: fillAll(a.notChecked),
      };
    }),
  })),
};

// Direct messages: each person's history before the visitor lands. The copy is authored; every
// block is resolved here from the data, so the app renders what it's given and computes nothing.
const pctAgainst = (actual, against) => {
  const pct = Math.round((actual / against - 1) * 1000) / 10;
  return { delta: `${pct > 0 ? '+' : pct < 0 ? '−' : ''}${Math.abs(pct).toFixed(1)}%`, deltaValue: pct };
};
must(H1.includes(cutoff.period), `${cutoff.invoice_id} is in H1, so moving it changes H1`);
const cutoffProfit = num(cutoff.net_amount) - num(cutoffItem.cost_amount_local);
must(cutoffProfit > 0, `${cutoff.invoice_id} earns a margin`);
const DM_FIGURES = {
  'h1.netSales': h1.netSales,
  'h1.operatingProfit': h1.operatingProfit,
  'h1.netIncome': h1.netIncome,
  // The hero's reversal takes the invoice's revenue and its cost out of September, so H1 loses its margin.
  'h1.operatingProfitCutoff': { ...h1.operatingProfit, actual: h1.operatingProfit.actual - cutoffProfit },
};
const bridgeRows = [
  { id: 'budget', label: 'Budget', yen: operatingBridge.budget },
  ...operatingBridge.steps.map((s) => ({ id: s.id, label: s.label, yen: s.value })),
];
must(sum(bridgeRows.map((r) => r.yen)) === operatingBridge.actual, 'the H1 bridge adds up from budget to actual');
const CALENDAR_STATUSES = ['passed', 'open', 'queued'];
const supplierHeader = files.find((f) => f.name === P.supplierInvoices).firstLine.split(',');
const blockOf = (b, where) => {
  switch (b.type) {
    case 'tiles':
      return {
        type: 'tiles',
        tiles: b.tiles.map((t) => {
          const f = DM_FIGURES[t.figure];
          must(f && t.against in f, `a ${t.against} for ${t.figure} (${where})`);
          return {
            label: fill(t.label),
            value: yenMillions(f.actual),
            ...pctAgainst(f.actual, f[t.against]),
            caption: fill(t.caption),
          };
        }),
      };
    case 'bridge':
      return { type: 'bridge', rows: bridgeRows, total: { label: 'Actual', yen: operatingBridge.actual } };
    case 'entries':
      return {
        type: 'entries',
        currency: dup[0].currency,
        rows: dup.map((d, i) => ({
          entry: d.ap_invoice_id,
          date: fmtDate(d.invoice_date),
          description: d.description,
          amount: money(num(d.gross_amount), d.currency),
          payment: dupPayments[i].payment_id,
          paidOn: fmtDate(dupPayments[i].payment_date),
          duplicate: i > 0,
        })),
      };
    case 'code':
      must(b.file === P.supplierInvoices, `the code reads ${P.supplierInvoices} (${where})`);
      for (const col of b.columns) {
        must(
          supplierHeader.includes(col) && b.code.includes(col),
          `${col} is a column of ${b.file}, and the code uses it (${where})`,
        );
      }
      // What the reply says the match finds over H1: one number, this one.
      must(numbersEnteredTwice.length === 1, `the match finds one number over H1 (${where})`);
      must(
        new Set(supplierRows.map((r) => r.entity_id)).size === fixtures.company.entities,
        `H1's supplier invoices span every entity (${where})`,
      );
      return { type: 'code', language: b.language, label: b.label, code: b.code };
    case 'sources': {
      // The finding's own files, each opening at what it rests on.
      const e = closeExceptions.find((x) => x.id === b.finding);
      must(e, `${b.finding} is a finding (${where})`);
      return { type: 'sources', finding: b.finding };
    }
    case 'attachment':
      if (b.file) {
        const file = files.find((f) => f.name === b.file);
        must(file, `${b.file} is one of the exported files (${where})`);
        return { type: 'attachment', name: file.name, bytes: file.bytes };
      }
      return { type: 'attachment', name: fill(b.name) };
    case 'thread':
      must(
        closeExceptions.some((e) => e.id === b.finding),
        `${b.finding} is a finding (${where})`,
      );
      return { type: 'thread', finding: b.finding };
    case 'figures': {
      // Receivables measures. A change is in the measure's own unit, and a rise in any of them is not good news.
      const change = (now, before, unit, digits) => {
        const d = Math.round((now - before) * 10 ** digits) / 10 ** digits;
        return { delta: `${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(d).toFixed(digits)} ${unit}`, deltaValue: d };
      };
      const AR_FIGURES = {
        'ar.total': () => ({ value: yenMillions(arTotal(LAST_CLOSED)) }),
        'ar.dso': () => {
          const [now, before] = [kpi('dso_days'), kpi('dso_days', PRIOR_CLOSED)];
          return { value: `${now.toFixed(1)} days`, ...change(now, before, 'days', 1), higherIsBetter: false };
        },
        'ar.over30US': () => {
          const [now, before] = [LAST_CLOSED, PRIOR_CLOSED].map((p) => kpi('ar_over_30_days_pct', p, gl.entity_id));
          return { value: `${now.toFixed(1)}%`, ...change(now, before, 'pts', 1), higherIsBetter: false };
        },
      };
      return {
        type: 'tiles',
        tiles: b.tiles.map((t) => {
          must(t.figure in AR_FIGURES, `a receivables figure ${t.figure} (${where})`);
          const figure = AR_FIGURES[t.figure]();
          must(
            !Number.isNaN(figure.deltaValue ?? 0) && !figure.value.includes('NaN'),
            `${t.figure} is in the data (${where})`,
          );
          return { label: fill(t.label), ...figure, caption: fill(t.caption) };
        }),
      };
    }
    case 'aging':
      return {
        type: 'aging',
        rows: agingRows,
        total: Object.fromEntries(AGING_COLUMNS.map((c) => [c, sum(agingRows.map((r) => r[c]))])),
      };
    case 'limitHistory': {
      // Great Lakes' month-end balance against its limit, the last months of the aging file.
      const rows = glHistory.slice(-b.months);
      must(
        rows.length === b.months && rows.at(-1).period === LAST_CLOSED,
        `${b.months} month-ends to ${LAST_CLOSED} (${where})`,
      );
      return {
        type: 'limitHistory',
        customer: gl.customer_name,
        currency: gl.currency,
        limit: glLimit,
        rows: rows.map((r) => ({
          month: fmtPeriod(r.period),
          balance: r.open,
          over: Math.round((r.open - glLimit) * 100) / 100,
        })),
      };
    }
    case 'paymentRuns':
      must(calendarText.includes(b.cite), `close_calendar.md says "${b.cite}" (${where})`);
      must(
        new Set(paymentRuns.map((r) => r.currency)).size === paymentRuns.length,
        `each company's run is in its own currency, so there is no total (${where})`,
      );
      return { type: 'paymentRuns', rows: paymentRuns };
    case 'paymentTrail':
      // The duplicate's trail: the supplier's number, each entry of it, and the payment against each.
      return {
        type: 'paymentTrail',
        finding: 'duplicate-payment',
        number: dup[0].supplier_invoice_number,
        supplier: dupSupplierName,
        entries: dup.map((d, i) => ({
          entry: d.ap_invoice_id,
          entered: fmtDate(d.invoice_date),
          amount: money(num(d.gross_amount), d.currency),
          payment: dupPayments[i].payment_id,
          paidOn: fmtDate(dupPayments[i].payment_date),
          method: dupPayments[i].method,
          duplicate: i > 0,
        })),
      };
    case 'calendar':
      // Where the close stands, as the close calendar states it: each row cites the words it rests on.
      return {
        type: 'calendar',
        rows: b.rows.map((r) => {
          must(calendarText.includes(r.cite), `close_calendar.md says "${r.cite}" (${where})`);
          must(CALENDAR_STATUSES.includes(r.status), `${r.item} is ${CALENDAR_STATUSES.join(', ')} (${where})`);
          return { item: fill(r.item), when: fill(r.when), status: r.status };
        }),
      };
    case 'controlRun':
      // The approvals rule over H1's manual entries, one row a company. A company with no manual
      // entry wasn't checked, so its row says so rather than passing.
      return {
        type: 'controlRun',
        rows: entities.map((e) => {
          const lines = manualRows.filter((l) => l.entity_id === e.entity_id);
          const failed = [...new Set(lines.filter((l) => l.created_by === l.approved_by).map((l) => l.je_id))];
          return {
            entity: e.entity_id,
            entries: new Set(lines.map((l) => l.je_id)).size,
            failed: failed.map((id) => ({ entry: id, by: lines.find((l) => l.je_id === id).created_by })),
          };
        }),
      };
    default:
      throw new Error(`Unknown block "${b.type}" (${where})`);
  }
};
const { $comment: _conversationsComment, ...conversationSource } = closeSource.conversations;
must(
  Object.keys(conversationSource).join() === closeSource.directMessages.join(),
  'close-demo.json has one conversation per direct message, in their order',
);
const conversations = Object.fromEntries(
  Object.entries(conversationSource).map(([key, messages]) => {
    let last = '00:00';
    const inTime = (at, where) => {
      must(
        /^\d{2}:\d{2}$/.test(at) && at >= last && at < closeSource.scene.landingTime,
        `${where} at ${at} is in order, before landing`,
      );
      last = at;
    };
    return [
      key,
      messages.map((m, i) => {
        const where = `${key} message ${i + 1}`;
        must(m.author === key || m.author === 'visitor', `${where} is by ${key} or the visitor`);
        inTime(m.at, where);
        const replies = (m.replies ?? []).map((r, j) => {
          must(r.author === key || r.author === 'visitor', `${where} reply ${j + 1} is by ${key} or the visitor`);
          inTime(r.at, `${where} reply ${j + 1}`);
          return { author: r.author, at: r.at, text: fill(r.text) };
        });
        return {
          author: m.author,
          at: m.at,
          text: fill(m.text),
          blocks: (m.blocks ?? []).map((b) => blockOf(b, where)),
          replies,
        };
      }),
    ];
  }),
);

// Channels: what was said in each before the visitor lands, beside its finding. The same blocks,
// and the same rule on time. An author is a member of the channel, a person or an agent.
const { $comment: _historyComment, ...historySource } = closeSource.channelHistory;
const channelHistory = Object.fromEntries(
  Object.entries(historySource).map(([id, messages]) => {
    const channel = closeSource.channels.find((c) => c.id === id);
    must(channel, `#${id} (channel history) is a channel`);
    let last = '00:00';
    const inTime = (at, where) => {
      must(
        /^\d{2}:\d{2}$/.test(at) && at >= last && at < closeSource.scene.landingTime,
        `${where} at ${at} is in order, before landing`,
      );
      last = at;
    };
    return [
      id,
      messages.map((m, i) => {
        const where = `#${id} message ${i + 1}`;
        must(channel.members.includes(m.author), `${where} is by a member of #${id}`);
        inTime(m.at, where);
        const replies = (m.replies ?? []).map((r, j) => {
          must(channel.members.includes(r.author), `${where} reply ${j + 1} is by a member of #${id}`);
          inTime(r.at, `${where} reply ${j + 1}`);
          return { author: r.author, at: r.at, text: fill(r.text) };
        });
        return {
          author: m.author,
          at: m.at,
          text: fill(m.text),
          blocks: (m.blocks ?? []).map((b) => blockOf(b, where)),
          replies,
        };
      }),
    ];
  }),
);

// Five files, and finance only in their values. A member is a person or an agent; a check is one
// agent's rule and what it reads; an item is what a check raised, and holds its own decision.
const { exception: decisionItem, ...decisionCopy } = closeSource.hero;
const decision = fillAll({
  ...decisionCopy,
  entry: {
    ...closeSource.hero.entry,
    entity: cutoff.entity_id,
    postingDate: `${LAST_CLOSED}-${cutoff.invoice_date.slice(8)}`,
    currency: 'JPY',
    lines: reversal,
  },
});
must(
  closeExceptions.filter((e) => e.hero).length === 1 && closeExceptions.find((e) => e.hero).id === decisionItem,
  'one item is marked for the decision, and it is the one the decision names',
);
for (const c of closeChecks) {
  must(
    closeAgents.some((a) => a.finding === c.id),
    `the ${c.id} figure belongs to an item an agent raised`,
  );
}

await writeJson('apps/demo/data/workspace.json', {
  // Only what a screen reads: the names and the last closed period.
  company: {
    name: fixtures.company.name,
    legalName: fixtures.company.legalName,
    lastClosedPeriod: fixtures.company.lastClosedPeriod,
  },
  scene: closeSource.scene,
  period: fillAll(closeSource.period),
  agentRules: closeSource.agentRules,
  channels: fillAll(closeSource.channels),
  directMessages: closeSource.directMessages,
  conversations,
  channelHistory,
  typingMs: closeSource.typingMs,
  searchSuggestions: fillAll(closeSource.searchSuggestions),
  newChat,
});
await writeJson('apps/demo/data/members.json', [
  ...Object.values(closePeople).map((p) => ({ kind: 'person', ...p })),
  ...closeAgents.map(({ key, name, ask, starters }) => ({ kind: 'agent', key, name, ask, starters })),
]);
await writeJson(
  'apps/demo/data/checks.json',
  closeAgents.map((a) => {
    const figure = closeChecks.find((c) => c.id === a.finding);
    const { id: _id, ...shown } = figure ?? {};
    return { agent: a.key, rule: a.checks, reads: a.reads, raised: a.finding, ...(figure ? { figure: shown } : {}) };
  }),
);
await writeJson(
  'apps/demo/data/items.json',
  closeExceptions.map(({ hero, ...item }) => (hero ? { ...item, decision } : item)),
);
await writeJson('apps/demo/data/documents.json', documents);

// The public site (apps/site, docs/site.md §5 and D5): exactly the records it shows, and nothing it
// would have to type. It comes after the workspace because the closing band (D7) names the workspace's
// agents and visitor. The hero proposes reversing the duplicate supplier invoice; once a person posts
// it, the entry takes the next journal number in that entity's open month. Numbers run per entity per
// month (JE-KUK-2608-00055), so the next one is computed from the journal, never assumed.
const JE_ID = /^JE-[A-Z]{3}-\d{4}-\d{5}$/;
must(
  journal.some((l) => JE_ID.test(l.je_id)),
  'journal entry IDs in the JE-<entity>-<YYMM>-<number> form',
);
const jePrefix = `JE-${dup[0].entity_id}-${OPEN.period.slice(2, 4)}${OPEN.period.slice(5, 7)}-`;
const openNumbers = journal.filter((l) => l.je_id.startsWith(jePrefix)).map((l) => Number(l.je_id.slice(-5)));
// The hero's sheet (docs/site.md D6, reopened 2026-11-17): the entity's supplier invoices from the
// first entry of the duplicate to the second, in entry order, so the sheet opens and closes on the
// finding. Short enough to read at a glance, or the hero needs another story.
const supplierNames = Object.fromEntries(
  readCsv('01_master_data/suppliers.csv').map((s) => [s.supplier_id, s.supplier_name]),
);
const dupEntityInvoices = supplierInvoices
  .filter((r) => r.entity_id === dup[0].entity_id)
  .sort((x, y) => x.ap_invoice_id.localeCompare(y.ap_invoice_id));
const dupSheet = dupEntityInvoices.slice(dupEntityInvoices.indexOf(dup[0]), dupEntityInvoices.indexOf(dup.at(-1)) + 1);
must(
  dup.length === 2 && dupSheet[0] === dup[0] && dupSheet.at(-1) === dup[1],
  'the duplicate is two entries, in order',
);
must(dupSheet.length <= 7, `the duplicate's two entries are at most five invoices apart (${dupSheet.length - 2})`);
must(
  dupSheet.every((r) => r.currency === dup[0].currency && supplierNames[r.supplier_id]),
  "every invoice on the hero's sheet is in the duplicate's currency, from a named supplier",
);
await writeJson('apps/site/data/kasane.json', {
  company: {
    name: fixtures.company.name,
    legalName: fixtures.company.legalName,
    lastClosedPeriod: fixtures.company.lastClosedPeriod,
    openPeriod: fixtures.company.openPeriod,
    visitor: { title: closePeople.visitor.title },
  },
  agents: closeSource.agents.length,
  files: files.map(({ name, kind, bytes }) => ({ name, kind, bytes })),
  findings: findings.length,
  duplicatePayment: {
    entity: dup[0].entity_id,
    supplierInvoice: dup[0].supplier_invoice_number,
    entries: dup.map((d) => d.ap_invoice_id),
    amount: num(dup[0].gross_amount),
    currency: dup[0].currency,
    paid: dupPaid,
    sources: [P.supplierInvoices, P.supplierPayments],
    payments: dupPayments.map((p) => p.payment_id),
    // Each payment beside the entry it settles, read from the payment's own row, so a reader
    // never pairs them by position (the five-moments page's Showing tree, 2026-11-28).
    pairs: dupPayments.map((p) => ({ payment: p.payment_id, entry: p.ap_invoice_id })),
    reversal: dupReversal,
    nextJournalId: `${jePrefix}${String(Math.max(0, ...openNumbers) + 1).padStart(5, '0')}`,
    sheet: dupSheet.map((r) => ({
      entry: r.ap_invoice_id,
      invoice: r.supplier_invoice_number,
      supplier: supplierNames[r.supplier_id],
      date: r.invoice_date,
      amount: num(r.gross_amount),
    })),
  },
  operatingBridge: fixtures.operatingBridge,
});

console.log(
  `kasane fixtures: ${files.length} files (${(sum(files.map((f) => f.bytes)) / 1024 / 1024).toFixed(1)} MB), ` +
    `${findings.length} findings; ` +
    `H1 operating profit ¥${(h1.operatingProfit.actual / 1e6).toFixed(0)}m vs budget ¥${(h1.operatingProfit.budget / 1e6).toFixed(0)}m`,
);
