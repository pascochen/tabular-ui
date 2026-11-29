/**
 * Money, formatted the way the library's stories format it (the rules of
 * packages/ui/src/fixtures/format.ts, which the site may not import:
 * fixtures are story data and are not in the package). tests/format.spec.ts
 * runs both on the same inputs and fails if they part.
 *
 * Two forms (docs/site.md D5): `money()` is compact, for prose and single
 * figures. `exactMoney()` is for figures shown beside their parts, where a
 * total must equal its displayed parts.
 */
const SYMBOL = { JPY: '¥', USD: '$', EUR: '€', GBP: '£', CNY: 'CN¥' } as const;
export type Currency = keyof typeof SYMBOL;

export function isCurrency(code: string): code is Currency {
  return code in SYMBOL;
}

/** Compact: `¥34.4bn`, `¥355m`, `$48,216.40`, `−¥41m`. Negatives take U+2212 (§8.6). */
export function money(value: number, currency: Currency = 'JPY'): string {
  const symbol = SYMBOL[currency];
  const abs = Math.abs(value);
  const sign = value < 0 ? '−' : '';
  if (abs >= 1e9) return `${sign}${symbol}${(abs / 1e9).toFixed(1)}bn`;
  if (abs >= 1e7) return `${sign}${symbol}${Math.round(abs / 1e6)}m`;
  if (abs >= 1e6) return `${sign}${symbol}${(abs / 1e6).toFixed(1)}m`;
  const digits = currency === 'JPY' || Number.isInteger(abs) ? 0 : 2;
  return `${sign}${symbol}${abs.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

/** Exact, with thousands separators: `¥316,748,831`, `$48,216.40`. */
export function exactMoney(value: number, currency: Currency = 'JPY'): string {
  const abs = Math.abs(value);
  const digits = currency === 'JPY' ? 0 : 2;
  const sign = value < 0 ? '−' : '';
  return `${sign}${SYMBOL[currency]}${abs.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

// To twenty since /moments' Asking counts Kasane's fifteen files (build-brief.md §3.1).
const NUMBER_WORDS = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
  'twenty',
];

/** A count in prose: `four`, and at the start of a sentence, `Four`. Fails the build past twenty rather than print a digit. */
export function numberWord(count: number, { capitalize = false } = {}): string {
  const word = NUMBER_WORDS[count];
  if (word === undefined) throw new Error(`No word for ${count}`);
  return capitalize ? word.charAt(0).toUpperCase() + word.slice(1) : word;
}

/** A file's size, as the demo shows it (apps/demo/src/lib/files.ts): `552 KB`, `1.3 MB`. */
export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

/** A period's month in words: `2026-09` is `September`. Fails the build on anything else. */
export function monthName(period: string): string {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) throw new Error(`Not a period: ${period}`);
  return new Date(`${period}-01T00:00:00Z`).toLocaleString('en-US', { month: 'long', timeZone: 'UTC' });
}
