import {
  LEDGER_CURRENCIES,
  formatMoney,
  parseDate,
  parseMoney,
  sumMoney,
  toCsv,
  type LedgerDocument,
} from '@/engines/ledger-document';
import { ToolError } from '@/lib/errors';
import type { Readout } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export const CATEGORIES = [
  'travel',
  'lodging',
  'meals',
  'transport',
  'fuel',
  'parking',
  'office',
  'software',
  'phone',
  'training',
  'entertainment',
  'other',
] as const;

export type Category = (typeof CATEGORIES)[number];

export function categoryLabel(category: Category): string {
  return s[category];
}

/** A receipt ready for the PDF: a JPEG (photos are re-encoded) or a PDF's own bytes. */
export type Receipt = { name: string; kind: 'jpeg' | 'pdf'; bytes: Uint8Array; size: number };

export type ExpenseRow = {
  id: string;
  date: string;
  category: Category;
  description: string;
  amount: string;
  receipt: Receipt | null;
};

/** More than any real claim; keeps the editor and the PDF quick. */
export const MAX_ROWS = 300;

export function isBlank(row: ExpenseRow): boolean {
  return (
    row.date.trim() === '' &&
    row.description.trim() === '' &&
    row.amount.trim() === '' &&
    row.receipt === null
  );
}

export type ReportItem = {
  date: string;
  category: Category;
  description: string;
  amount: bigint;
  receipt: Receipt | null;
  /** "A1", "A2"… for items with a receipt, matching the attachment captions. */
  reference: string | null;
};

export type Report = {
  items: ReportItem[];
  byCategory: { category: Category; count: number; total: bigint }[];
  total: bigint;
  receipts: Receipt[];
  first: string;
  last: string;
  digits: number;
};

/**
 * Checks and totals the expenses. Blank rows are ignored; any other row needs a
 * date and an amount. Items are listed by date (rows on the same date keep
 * their order) and receipts are numbered in that order.
 */
export function buildReport(options: Options, rows: readonly ExpenseRow[]): Report {
  const digits = LEDGER_CURRENCIES[options.currency];
  const filled = rows
    .map((row, index) => ({ row, number: index + 1 }))
    .filter(({ row }) => !isBlank(row));
  if (filled.length > MAX_ROWS) throw new ToolError(s.tooManyRows(MAX_ROWS));
  const items = filled.map(({ row, number }) => {
    if (row.date.trim() === '') throw new ToolError(s.onRow(number, s.enterDate));
    const date = parseDate(row.date, 'ymd');
    if (!date) throw new ToolError(s.onRow(number, s.notADate(row.date.trim())));
    if (row.amount.trim() === '') throw new ToolError(s.onRow(number, s.enterAmount));
    let amount: bigint;
    try {
      amount = parseMoney(row.amount, digits);
    } catch (error) {
      if (!(error instanceof ToolError)) throw error;
      throw new ToolError(s.onRow(number, error.message), { detail: error.detail, cause: error });
    }
    return {
      date,
      category: row.category,
      description: row.description.trim(),
      amount,
      receipt: row.receipt,
    };
  });
  items.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const receipts: Receipt[] = [];
  const withReferences: ReportItem[] = items.map((item) => {
    if (!item.receipt) return { ...item, reference: null };
    receipts.push(item.receipt);
    return { ...item, reference: s.receiptRef(receipts.length) };
  });
  const byCategory = CATEGORIES.flatMap((category) => {
    const inCategory = withReferences.filter((item) => item.category === category);
    return inCategory.length === 0
      ? []
      : [
          {
            category,
            count: inCategory.length,
            total: sumMoney(inCategory.map((item) => item.amount)),
          },
        ];
  });
  return {
    items: withReferences,
    byCategory,
    total: sumMoney(withReferences.map((item) => item.amount)),
    receipts,
    first: withReferences[0]?.date ?? '',
    last: withReferences[withReferences.length - 1]?.date ?? '',
    digits,
  };
}

/** Sample rows, from `date|category|description|amount` lines. */
export function sampleRows(text: string, id: (index: number) => string): ExpenseRow[] {
  return text.split('\n').map((line, index) => {
    const [date = '', category = 'other', description = '', amount = ''] = line.split('|');
    return {
      id: id(index),
      date,
      category: (CATEGORIES as readonly string[]).includes(category)
        ? (category as Category)
        : 'other',
      description,
      amount,
      receipt: null,
    };
  });
}

export function reportDocument(report: Report, options: Options): LedgerDocument {
  const money = (value: bigint) => formatMoney(value, report.digits);
  const who = [options.employee, options.team].map((line) => line.trim()).filter(Boolean);
  const totals = report.byCategory.map((entry) => ({
    label: categoryLabel(entry.category),
    value: money(entry.total),
  }));
  return {
    pageSize: options.pageSize,
    title: s.title,
    subtitle: options.purpose.trim() || undefined,
    parties: who.length > 0 ? [{ label: s.submittedBy, lines: who }] : [],
    facts: [
      ...(report.first
        ? [{ label: s.period, value: s.periodRange(report.first, report.last) }]
        : []),
      { label: s.factCurrency, value: options.currency },
      { label: s.items, value: String(report.items.length) },
      { label: s.receipts, value: String(report.receipts.length) },
    ],
    columns: [
      { label: s.number, width: 0.5, numeric: true },
      { label: s.date, width: 1.3 },
      { label: s.category, width: 1.6 },
      { label: s.description, width: 3.4 },
      { label: s.receipt, width: 0.9 },
      { label: s.amount, width: 1.3, numeric: true },
    ],
    rows: report.items.map((item, index) => [
      String(index + 1),
      item.date,
      categoryLabel(item.category),
      item.description,
      item.reference ?? s.noReceipt,
      money(item.amount),
    ]),
    totals: [
      ...totals,
      { label: s.totalIn(options.currency), value: money(report.total), emphasis: true },
    ],
    notes: [{ label: s.notesLabel, text: options.notes }],
    attachments: report.receipts.map((receipt) => ({
      kind: receipt.kind,
      bytes: receipt.bytes,
      name: receipt.name,
    })),
  };
}

export function reportCsv(report: Report, options: Options): string {
  const money = (value: bigint) => formatMoney(value, report.digits);
  return toCsv([
    [s.date, s.category, s.description, s.totalIn(options.currency), s.receipt],
    ...report.items.map((item) => [
      item.date,
      categoryLabel(item.category),
      item.description,
      money(item.amount),
      item.reference ? `${item.reference} ${item.receipt?.name ?? ''}`.trim() : '',
    ]),
    [],
    ...report.byCategory.map((entry) => [
      '',
      categoryLabel(entry.category),
      '',
      money(entry.total),
      '',
    ]),
    ['', s.total, '', money(report.total), ''],
  ]);
}

export function reportReadout(report: Report, options: Options): Readout {
  const money = (value: bigint) => formatMoney(value, report.digits);
  return {
    summary: { tone: 'ok', text: s.ready(report.items.length, report.receipts.length) },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.totalIn(options.currency), value: money(report.total) },
          { label: s.items, value: String(report.items.length) },
          { label: s.receipts, value: String(report.receipts.length) },
          ...(report.first
            ? [{ label: s.period, value: s.periodRange(report.first, report.last) }]
            : []),
        ],
      },
      {
        kind: 'table',
        title: s.byCategory,
        columns: [s.category, s.count, s.total],
        rows: report.byCategory.map((entry) => [
          categoryLabel(entry.category),
          String(entry.count),
          money(entry.total),
        ]),
        numeric: [1, 2],
      },
    ],
  };
}

/** The PDF's file name: the period, or a plain name when there is none. */
export function fileStem(report: Report): string {
  return report.first ? code`expense-report-${report.first}` : code`expense-report`;
}

/** PDF receipts are kept as they are; anything else is treated as a picture. */
export function receiptKind(name: string, type: string): 'pdf' | 'image' {
  return type === 'application/pdf' || /\.pdf$/i.test(name) ? 'pdf' : 'image';
}

/** True when the bytes start with the PDF signature (allowing a little junk before it, as readers do). */
export function looksLikePdf(bytes: Uint8Array): boolean {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 1024));
  return head.includes('%PDF-');
}

/** Longest side of a receipt photo in the PDF: sharp when printed, a fraction of a phone photo's size. */
export const RECEIPT_MAX_SIDE = 2000;

/** Scales a picture down (never up) so its longest side is at most `max`. */
export function fitWithin(
  width: number,
  height: number,
  max = RECEIPT_MAX_SIDE,
): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height, 1));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}
