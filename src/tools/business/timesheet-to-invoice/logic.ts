import {
  LEDGER_CURRENCIES,
  addDays,
  amountForMinutes,
  formatMoney,
  localDate,
  parseDate,
  parseMoney,
  parsePercent,
  percentOf,
  sumMoney,
  toCsv,
  type DateOrder,
  type LedgerDocument,
} from '@/engines/ledger-document';
import { ToolError } from '@/lib/errors';
import type { Readout } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** More entries than any monthly timesheet; keeps the preview table and the PDF reasonable. */
export const MAX_ENTRIES = 5000;

export type Entry = {
  line: number;
  date: string;
  task: string;
  minutes: number;
  /** The entry's own hourly rate in the smallest unit, or null for the default. */
  rate: bigint | null;
};

/**
 * Reads a duration as whole minutes: 2.5, 2,5 (one comma, no thousands), 2:30,
 * 2h 30m, 2h, 45m, 1.5h. Returns null for anything else.
 */
export function parseDuration(text: string): number | null {
  const trimmed = text.trim().toLowerCase();
  let hours: number;
  const clock = /^(\d{1,3}):([0-5]\d)$/.exec(trimmed);
  const units =
    /^(?:(\d+(?:[.,]\d+)?)\s*h(?:ours?|rs?)?)?\s*(?:(\d+)\s*m(?:in(?:utes?|s)?)?)?$/.exec(trimmed);
  if (clock) hours = Number(clock[1]) + Number(clock[2]) / 60;
  else if (/^\d+(?:[.,]\d+)?$/.test(trimmed) || /^[.,]\d+$/.test(trimmed)) {
    hours = Number(trimmed.replace(',', '.'));
  } else if (units && (units[1] !== undefined || units[2] !== undefined)) {
    hours = Number((units[1] ?? '0').replace(',', '.')) + Number(units[2] ?? '0') / 60;
  } else return null;
  return Number.isFinite(hours) ? Math.round(hours * 60) : null;
}

function separatorOf(line: string): string {
  if (line.includes('\t')) return '\t';
  if (line.includes(';')) return ';';
  return ',';
}

function onLine(line: number, text: string, problem: string): ToolError {
  return new ToolError(s.onLine(line, problem), { detail: s.lineWas(text.trim()) });
}

/**
 * Reads the timesheet: one entry per line as date, task, hours and an optional
 * rate. The task may itself contain the separator: the date is the first part
 * and the hours (and rate) the last. A first line whose date does not read is
 * taken as column headings and skipped; blank lines are ignored.
 */
export function parseEntries(
  text: string,
  order: DateOrder,
  digits: number,
): { entries: Entry[]; skippedHeader: boolean } {
  const entries: Entry[] = [];
  let skippedHeader = false;
  const lines = text.split(/\r\n|\r|\n/);
  for (const [index, raw] of lines.entries()) {
    if (raw.trim() === '') continue;
    const lineNumber = index + 1;
    const separator = separatorOf(raw);
    const parts = raw.split(separator).map((part) => part.trim());
    const date = parseDate(parts[0] ?? '', order);
    if (!date && entries.length === 0 && !skippedHeader && /[a-z]/i.test(parts[0] ?? '')) {
      skippedHeader = true;
      continue;
    }
    if (parts.length < 3) throw onLine(lineNumber, raw, s.tooFewParts);
    if (!date) throw onLine(lineNumber, raw, s.notADate(parts[0] ?? ''));
    let end = parts.length;
    let rate: bigint | null = null;
    // Four or more parts: the last is a rate when the one before it reads as hours.
    if (parts.length >= 4 && parseDuration(parts[end - 2] ?? '') !== null) {
      try {
        rate = parseMoney(parts[end - 1] ?? '', digits);
      } catch (error) {
        throw onLine(lineNumber, raw, s.badRate(error instanceof Error ? error.message : ''));
      }
      if (rate < 0n) throw onLine(lineNumber, raw, s.badRate(s.negativeRate));
      end -= 1;
    }
    const hoursText = parts[end - 1] ?? '';
    const minutes = parseDuration(hoursText);
    if (minutes === null || minutes <= 0) throw onLine(lineNumber, raw, s.notHours(hoursText));
    if (minutes > 24 * 60) throw onLine(lineNumber, raw, s.tooManyHours(hoursText));
    const task = parts
      .slice(1, end - 1)
      .join(separator === '\t' ? ' ' : `${separator} `)
      .trim();
    if (task === '') throw onLine(lineNumber, raw, s.noTask);
    entries.push({ line: lineNumber, date, task, minutes, rate });
    if (entries.length > MAX_ENTRIES) throw new ToolError(s.tooManyEntries(MAX_ENTRIES));
  }
  return { entries, skippedHeader };
}

/** Rounds up to the next multiple of `increment` minutes (1 leaves it alone). */
export function roundUp(minutes: number, increment: number): number {
  if (increment <= 1) return minutes;
  return Math.ceil(minutes / increment) * increment;
}

export type InvoiceLine = { description: string; minutes: number; rate: bigint; amount: bigint };

type Group = { key: string; dates: string[]; tasks: string[]; minutes: number; rate: bigint };

/** Turns entries into invoice lines: per entry, per day (by date) or per task, keeping rates apart. */
export function groupEntries(
  entries: readonly Entry[],
  grouping: Options['grouping'],
  defaultRate: bigint,
  rounding: number,
): InvoiceLine[] {
  const groups = new Map<string, Group>();
  for (const [index, entry] of entries.entries()) {
    const rate = entry.rate ?? defaultRate;
    const minutes = roundUp(entry.minutes, rounding);
    const base =
      grouping === 'entry'
        ? String(index)
        : grouping === 'day'
          ? entry.date
          : entry.task.toLowerCase().replace(/\s+/g, ' ');
    const key = `${base}\u0000${rate}`;
    const group = groups.get(key) ?? { key, dates: [], tasks: [], minutes: 0, rate };
    if (!group.dates.includes(entry.date)) group.dates.push(entry.date);
    if (!group.tasks.includes(entry.task)) group.tasks.push(entry.task);
    group.minutes += minutes;
    groups.set(key, group);
  }
  let ordered = [...groups.values()];
  if (grouping === 'day') {
    ordered = ordered.sort((a, b) => ((a.dates[0] ?? '') < (b.dates[0] ?? '') ? -1 : 1));
  }
  return ordered.map((group) => {
    const dates = [...group.dates].sort();
    const first = dates[0] ?? '';
    const last = dates[dates.length - 1] ?? '';
    const description =
      grouping === 'entry'
        ? s.entryLine(first, group.tasks[0] ?? '')
        : grouping === 'day'
          ? s.dayLine(first, group.tasks.join('; '))
          : s.taskLine(group.tasks[0] ?? '', first === last ? first : s.dateRange(first, last));
    return {
      description,
      minutes: group.minutes,
      rate: group.rate,
      amount: amountForMinutes(group.minutes, group.rate),
    };
  });
}

export type Invoice = {
  lines: InvoiceLine[];
  entryCount: number;
  minutes: number;
  subtotal: bigint;
  taxRate: bigint;
  tax: bigint;
  total: bigint;
  issued: string;
  due: string;
  digits: number;
};

function prefixed(error: unknown, wrap: (message: string) => string): unknown {
  return error instanceof ToolError
    ? new ToolError(wrap(error.message), { detail: error.detail, cause: error })
    : error;
}

/** Reads the options and the timesheet into an invoice. `now` decides an empty issue date. */
export function buildInvoice(options: Options, entriesText: string, now: Date): Invoice {
  const digits = LEDGER_CURRENCIES[options.currency];
  let defaultRate: bigint;
  try {
    defaultRate = parseMoney(options.rate, digits);
  } catch (error) {
    throw prefixed(error, s.badDefaultRate);
  }
  if (defaultRate < 0n) throw new ToolError(s.badDefaultRate(s.negativeRate));
  let taxRate: bigint;
  try {
    taxRate = parsePercent(options.taxRate.trim() === '' ? '0' : options.taxRate);
  } catch (error) {
    throw prefixed(error, s.badTax);
  }
  const issuedText = options.issueDate.trim();
  const issued = issuedText === '' ? localDate(now) : parseDate(issuedText, options.dateOrder);
  if (!issued) throw new ToolError(s.badIssueDate(issuedText));
  const { entries } = parseEntries(entriesText, options.dateOrder, digits);
  const lines = groupEntries(entries, options.grouping, defaultRate, Number(options.rounding));
  const subtotal = sumMoney(lines.map((line) => line.amount));
  const tax = percentOf(subtotal, taxRate);
  return {
    lines,
    entryCount: entries.length,
    minutes: lines.reduce((sum, line) => sum + line.minutes, 0),
    subtotal,
    taxRate,
    tax,
    total: subtotal + tax,
    issued,
    due: addDays(issued, Math.max(0, Math.round(options.dueDays))),
    digits,
  };
}

/** Minutes as hours to two decimals: 150 → "2.50", 20 → "0.33". */
export function formatHours(minutes: number): string {
  const hundredths = Math.round((minutes * 100) / 60);
  return `${Math.floor(hundredths / 100)}.${String(hundredths % 100).padStart(2, '0')}`;
}

/** "7.25" from 72500n: the percentage without trailing zeros. */
export function formatPercent(rate: bigint): string {
  const whole = rate / 10_000n;
  const fraction = (rate % 10_000n).toString().padStart(4, '0').replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : String(whole);
}

function totalsOf(invoice: Invoice, options: Options): { label: string; value: string }[] {
  const money = (value: bigint) => formatMoney(value, invoice.digits);
  const rows = [{ label: s.subtotal, value: money(invoice.subtotal) }];
  if (invoice.taxRate > 0n) {
    rows.push({
      label: s.taxLine(options.taxLabel.trim() || s.taxLabelSample, formatPercent(invoice.taxRate)),
      value: money(invoice.tax),
    });
  }
  rows.push({ label: s.totalDue(options.currency), value: money(invoice.total) });
  return rows;
}

const lines = (text: string) =>
  text
    .split(/\r\n|\r|\n/)
    .map((line) => line.trim())
    .filter(Boolean);

export function invoiceDocument(invoice: Invoice, options: Options): LedgerDocument {
  const money = (value: bigint) => formatMoney(value, invoice.digits);
  const number = options.invoiceNumber.trim();
  const totals = totalsOf(invoice, options);
  return {
    pageSize: options.pageSize,
    title: s.title,
    subtitle: number ? s.subtitle(number) : undefined,
    parties: [
      { label: s.partyFrom, lines: lines(options.from) },
      { label: s.partyTo, lines: lines(options.billTo) },
    ].filter((party) => party.lines.length > 0),
    facts: [
      ...(number ? [{ label: s.factNumber, value: number }] : []),
      { label: s.factIssued, value: invoice.issued },
      { label: s.factDue, value: invoice.due },
      { label: s.factCurrency, value: options.currency },
      { label: s.factHours, value: formatHours(invoice.minutes) },
    ],
    columns: [
      { label: s.description, width: 5 },
      { label: s.hours, width: 1.1, numeric: true },
      { label: s.rateColumn, width: 1.4, numeric: true },
      { label: s.amount, width: 1.6, numeric: true },
    ],
    rows: invoice.lines.map((line) => [
      line.description,
      formatHours(line.minutes),
      money(line.rate),
      money(line.amount),
    ]),
    totals: totals.map((total, index) => ({ ...total, emphasis: index === totals.length - 1 })),
    notes: [{ label: s.notesLabel, text: options.notes }],
    attachments: [],
  };
}

export function invoiceCsv(invoice: Invoice, options: Options): string {
  const money = (value: bigint) => formatMoney(value, invoice.digits);
  return toCsv([
    [s.description, s.hours, s.rateColumn, s.amount],
    ...invoice.lines.map((line) => [
      line.description,
      formatHours(line.minutes),
      money(line.rate),
      money(line.amount),
    ]),
    [],
    ...totalsOf(invoice, options).map((total) => [total.label, '', '', total.value]),
  ]);
}

/** A file name from the invoice number (or the issue date): letters, digits, dots, dashes. */
export function fileStem(invoice: Invoice, options: Options): string {
  const base = options.invoiceNumber.trim() || invoice.issued;
  const safe = base
    .replace(/[^a-z0-9._-]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return code`invoice-${safe || invoice.issued}`;
}

/** Lines shown in the preview; the PDF and CSV always hold all of them. */
export const PREVIEW_LINES = 300;

export function invoiceReadout(invoice: Invoice, options: Options): Readout {
  const money = (value: bigint) => formatMoney(value, invoice.digits);
  const totals = totalsOf(invoice, options);
  return {
    summary: { tone: 'ok', text: s.entriesRead(invoice.entryCount, invoice.lines.length) },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: totals[totals.length - 1]?.label ?? '', value: money(invoice.total) },
          { label: s.totalHours, value: formatHours(invoice.minutes) },
          { label: s.subtotal, value: money(invoice.subtotal) },
        ],
      },
      {
        kind: 'table',
        columns: [s.description, s.hours, s.rateColumn, s.amount],
        rows: invoice.lines
          .slice(0, PREVIEW_LINES)
          .map((line) => [
            line.description,
            formatHours(line.minutes),
            money(line.rate),
            money(line.amount),
          ]),
        numeric: [1, 2, 3],
      },
      ...(invoice.lines.length > PREVIEW_LINES
        ? [
            {
              kind: 'note' as const,
              tone: 'info' as const,
              text: s.previewCut(PREVIEW_LINES, invoice.lines.length),
            },
          ]
        : []),
      { kind: 'note', tone: 'info', text: s.hoursNote },
    ],
  };
}
