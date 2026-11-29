#!/usr/bin/env node
// Builds everything the UI reads about Kasane Corporation from the full Kasane dataset.
// No number in the outputs is typed by hand: each one is computed here from the CSVs.
//
//   KASANE_DATA_DIR=/path/to/kasane node scripts/export-fixtures.mjs
//
// The dataset is not in this repository. KASANE_DATA_DIR points at its root: the folder holding
// 01_master_data/ … 05_reporting/, docs/ and demo/ (close-demo.json).
//
// Writes:
//   packages/ui/src/fixtures/kasane.ts   story fixtures (never exported from src/index.ts)
//   apps/site/data/kasane.json           the public site's specimen records and closing band (docs/site.md §5)
//
// It lived in apps/demo until the Kasane demo was retired for the site's /moments (2026-11-29),
// and wrote the demo's five data files too. Re-running it on an unchanged dataset produces no diff.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as prettier from 'prettier';

// The repo root: this script writes into apps/site and packages/ui.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (!process.env.KASANE_DATA_DIR) {
  throw new Error('Set KASANE_DATA_DIR to the root of the Kasane dataset. It is not in this repository.');
}
const data = resolve(process.env.KASANE_DATA_DIR);
for (const dir of ['01_master_data', '03_general_ledger', '05_reporting', 'docs', 'demo']) {
  if (!existsSync(join(data, dir))) throw new Error(`KASANE_DATA_DIR has no ${dir}/: is ${data} the dataset's root?`);
}
const MAX_FILE_BYTES = 5 * 1024 * 1024; // the largest file the site names: the demo's upload limit, kept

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
// The dataset's files the site and the stories name
// ---------------------------------------------------------------------------

// Each file is built in memory and recorded, never written: the site needs its name, kind and size.
const files = [];
const addFile = (name, kind, buf) => {
  const bytes = buf.length;
  if (bytes > MAX_FILE_BYTES) throw new Error(`${name} is ${bytes} bytes, over the 5 MB limit`);
  const entry = { name, kind, bytes };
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
  `// GENERATED by scripts/export-fixtures.mjs from the Kasane dataset. Do not edit by hand.\n// ${purpose}\n// Kasane Corporation is fictional. Amounts are in each entity's currency; group figures are JPY.\n\n`;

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
// What the site reads from the authored copy in demo/close-demo.json: how many agents the
// workspace has, and who the visitor is. The people are employee ids.
// ---------------------------------------------------------------------------

const closeSource = JSON.parse(readFileSync(join(data, 'demo/close-demo.json'), 'utf8'));

// The visitor: an employee, whose title the site's closing band names.
must(
  employees.some((e) => e.employee_id === closeSource.people.visitor),
  `employee ${closeSource.people.visitor} (visitor) in employees.csv`,
);
const visitor = person(closeSource.people.visitor);

const [dupFirst, dupSecond] = dup;
must(
  dup.length === 2 &&
    dupFirst.supplier_id === dupSecond.supplier_id &&
    num(dupFirst.gross_amount) === num(dupSecond.gross_amount) &&
    dupFirst.invoice_date !== dupSecond.invoice_date &&
    dupFirst.description !== dupSecond.description,
  'the two duplicate entries differ only in date and description',
);

// The proposed reversal: the invoice's own lines, from the chart of accounts. Debits equal credits.
const coa = readCsv('01_master_data/chart_of_accounts.csv');
const account = (id) => {
  const a = coa.find((r) => r.account_id === id);
  must(a, `account ${id} in chart_of_accounts.csv`);
  return { account: id, name: a.account_name };
};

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

// The public site (apps/site, docs/site.md §5 and D5): exactly the records it shows, and nothing it
// would have to type. The closing band (D7) names the workspace's agents and visitor. The hero proposes reversing the duplicate supplier invoice; once a person posts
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
    visitor: { title: visitor.title },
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
