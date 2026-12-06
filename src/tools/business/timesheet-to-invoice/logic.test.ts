import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import type { ToolError } from '@/lib/errors';
import {
  MAX_ENTRIES,
  buildInvoice,
  fileStem,
  formatHours,
  formatPercent,
  groupEntries,
  invoiceCsv,
  invoiceDocument,
  invoiceReadout,
  parseDuration,
  parseEntries,
  roundUp,
  type Entry,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const base: Options = defaultValues(fields);
const NOW = new Date(2026, 10, 30, 12);

describe('parseDuration', () => {
  it.each([
    ['2.5', 150],
    ['2,5', 150],
    ['.25', 15],
    ['3', 180],
    ['2:30', 150],
    ['0:05', 5],
    ['10:00', 600],
    ['2h 30m', 150],
    ['2h30', null],
    ['1.5h', 90],
    ['2 hours', 120],
    ['45m', 45],
    ['45 min', 45],
    ['1h', 60],
    ['0.333', 20],
    ['', null],
    ['abc', null],
    ['2:75', null],
    ['-1', null],
  ] as const)('%s is %s minutes', (text, minutes) => {
    expect(parseDuration(text)).toBe(minutes);
  });
});

describe('parseEntries', () => {
  it('reads commas, semicolons and tabs, and skips a heading row', () => {
    const { entries, skippedHeader } = parseEntries(
      'Date\tTask\tHours\n2026-11-03\tDesign review\t2.5\n\n2026-11-04; Workshop; 3:15; 95',
      'ymd',
      2,
    );
    expect(skippedHeader).toBe(true);
    expect(entries).toEqual([
      { line: 2, date: '2026-11-03', task: 'Design review', minutes: 150, rate: null },
      { line: 4, date: '2026-11-04', task: 'Workshop', minutes: 195, rate: 9500n },
    ]);
  });

  it('keeps separators that belong to the task', () => {
    const { entries } = parseEntries('2026-11-03, Wireframes, onboarding flow, 4h 15m', 'ymd', 2);
    expect(entries[0]).toMatchObject({ task: 'Wireframes, onboarding flow', minutes: 255 });
  });

  it('reads day-first and month-first dates when told to, and Unicode tasks', () => {
    expect(parseEntries('03/11/2026, Café visit ☕, 1', 'dmy', 2).entries[0]).toMatchObject({
      date: '2026-11-03',
      task: 'Café visit ☕',
    });
    expect(parseEntries('11/03/2026, 東京 call, 1', 'mdy', 2).entries[0]?.date).toBe('2026-11-03');
  });

  it('returns nothing for empty or blank text', () => {
    expect(parseEntries('', 'ymd', 2).entries).toEqual([]);
    expect(parseEntries(' \n\t\n', 'ymd', 2).entries).toEqual([]);
  });

  it('names the line and the problem', () => {
    const problem = (text: string) => {
      try {
        parseEntries(text, 'ymd', 2);
      } catch (error) {
        return [(error as ToolError).message, (error as ToolError).detail];
      }
      return null;
    };
    expect(problem('2026-11-03, 2')).toEqual([
      'Line 1: expected a date, a task and the hours, separated by commas, semicolons or tabs.',
      'The line reads: 2026-11-03, 2',
    ]);
    expect(problem('2026-11-03, Work, 2\n2026-02-30, Work, 2')?.[0]).toBe(
      'Line 2: “2026-02-30” is not a date in the chosen format.',
    );
    expect(problem('03/11/2026, Work, 2')?.[0]).toBe(
      'Line 1: “03/11/2026” is not a date in the chosen format.',
    );
    expect(problem('2026-11-03, Work, lots')?.[0]).toBe('Line 1: “lots” is not a number of hours.');
    expect(problem('2026-11-03, Work, 0')?.[0]).toBe('Line 1: “0” is not a number of hours.');
    expect(problem('2026-11-03, Work, 25')?.[0]).toBe(
      'Line 1: “25” is more than 24 hours in one entry.',
    );
    expect(problem('2026-11-03, , 2')?.[0]).toBe('Line 1: the task is empty.');
    expect(problem('2026-11-03, Work, 2, 1.234')?.[0]).toBe(
      'Line 1: the rate: “1.234” has more than 2 decimal places.',
    );
  });

  it('refuses more entries than the limit', () => {
    const text = Array.from({ length: MAX_ENTRIES + 1 }, () => '2026-11-03, Work, 1').join('\n');
    expect(() => parseEntries(text, 'ymd', 2)).toThrow(
      `The timesheet has more than ${MAX_ENTRIES} entries.`,
    );
  });
});

describe('roundUp', () => {
  it('rounds up to the increment and leaves exact multiples alone', () => {
    expect(roundUp(1, 15)).toBe(15);
    expect(roundUp(15, 15)).toBe(15);
    expect(roundUp(16, 6)).toBe(18);
    expect(roundUp(17, 1)).toBe(17);
  });
});

const entries: Entry[] = [
  { line: 1, date: '2026-11-04', task: 'Build', minutes: 90, rate: null },
  { line: 2, date: '2026-11-03', task: 'Design', minutes: 60, rate: null },
  { line: 3, date: '2026-11-04', task: 'design', minutes: 30, rate: null },
  { line: 4, date: '2026-11-04', task: 'Build', minutes: 20, rate: 12000n },
];

describe('groupEntries', () => {
  it('makes one line per day, in date order, keeping different rates apart', () => {
    expect(groupEntries(entries, 'day', 10000n, 1)).toEqual([
      { description: '2026-11-03 · Design', minutes: 60, rate: 10000n, amount: 10000n },
      { description: '2026-11-04 · Build; design', minutes: 120, rate: 10000n, amount: 20000n },
      { description: '2026-11-04 · Build', minutes: 20, rate: 12000n, amount: 4000n },
    ]);
  });

  it('makes one line per task, ignoring case, with the dates it spans', () => {
    expect(groupEntries(entries, 'task', 10000n, 1).map((line) => line.description)).toEqual([
      'Build (2026-11-04)',
      'Design (2026-11-03 to 2026-11-04)',
      'Build (2026-11-04)',
    ]);
  });

  it('makes one line per entry in the order written, rounding each entry first', () => {
    const lines = groupEntries(entries, 'entry', 10000n, 15);
    expect(lines.map((line) => line.minutes)).toEqual([90, 60, 30, 30]);
    expect(lines[3]?.amount).toBe(6000n);
  });

  it('prices the grouped minutes once, so thirds of an hour add up', () => {
    const thirds: Entry[] = [1, 2, 3].map((line) => ({
      line,
      date: '2026-11-03',
      task: 'Calls',
      minutes: 20,
      rate: null,
    }));
    expect(groupEntries(thirds, 'day', 10000n, 1)[0]?.amount).toBe(10000n);
    expect(groupEntries(thirds, 'entry', 10000n, 1).map((line) => line.amount)).toEqual([
      3333n,
      3333n,
      3333n,
    ]);
  });
});

describe('buildInvoice', () => {
  const sample = s.sampleEntries;

  it('totals the sample timesheet with 20% VAT', () => {
    const invoice = buildInvoice(base, sample, NOW);
    // Per day at 85: 4.5 h = 382.50, 4.25 h = 361.25, 2.75 h = 233.75, 2 h 20 m = 198.33;
    // and 3 h at 95 = 285.00. Subtotal 1,460.83; VAT 292.166… rounds to 292.17.
    expect(invoice.entryCount).toBe(6);
    expect(invoice.minutes).toBe(180 + 90 + 255 + 165 + 180 + 140);
    expect(invoice.lines.map((line) => line.amount)).toEqual([
      38250n,
      36125n,
      23375n,
      28500n,
      19833n,
    ]);
    expect(invoice.subtotal).toBe(146083n);
    expect(invoice.tax).toBe(29217n);
    expect(invoice.total).toBe(invoice.subtotal + invoice.tax);
    expect(invoice.issued).toBe('2026-11-30');
    expect(invoice.due).toBe('2026-12-30');
  });

  it('uses the issue date given, and no tax at 0 or when empty', () => {
    const invoice = buildInvoice(
      { ...base, issueDate: '2026-12-01', taxRate: '', dueDays: 14 },
      '2026-11-03, Work, 2',
      NOW,
    );
    expect(invoice).toMatchObject({ issued: '2026-12-01', due: '2026-12-15', tax: 0n });
    expect(invoice.total).toBe(17000n);
  });

  it('works in a currency without decimals', () => {
    const invoice = buildInvoice(
      { ...base, currency: 'JPY', rate: '5000', taxRate: '10' },
      '2026-11-03, Work, 1:30',
      NOW,
    );
    expect(invoice).toMatchObject({ subtotal: 7500n, tax: 750n, total: 8250n, digits: 0 });
  });

  it('refuses a negative hourly rate, which would turn hours worked into a credit', () => {
    expect(() => buildInvoice({ ...base, rate: '-80' }, '', NOW)).toThrow(
      'Hourly rate: a rate cannot be negative.',
    );
    expect(() => parseEntries('2026-11-03, Design, 2, -80', 'ymd', 2)).toThrow(
      'the rate: a rate cannot be negative.',
    );
  });

  it('says which setting is wrong', () => {
    expect(() => buildInvoice({ ...base, rate: 'abc' }, '', NOW)).toThrow(
      'Hourly rate: “abc” is not an amount.',
    );
    expect(() => buildInvoice({ ...base, taxRate: '120' }, '', NOW)).toThrow(
      'Tax rate: “120” is not a percentage.',
    );
    expect(() => buildInvoice({ ...base, issueDate: '1/2/2026' }, '', NOW)).toThrow(
      'Issue date: “1/2/2026” is not a date. Use YYYY-MM-DD.',
    );
  });
});

describe('fileStem', () => {
  it('uses a safe version of the invoice number, or the issue date', () => {
    const invoice = buildInvoice(base, '2026-11-03, Work, 1', NOW);
    expect(fileStem(invoice, base)).toBe('invoice-INV-2026-014');
    expect(fileStem(invoice, { ...base, invoiceNumber: ' Nº 14 / Café ' })).toBe(
      'invoice-N-14-Caf',
    );
    expect(fileStem(invoice, { ...base, invoiceNumber: '' })).toBe('invoice-2026-11-30');
    expect(fileStem(invoice, { ...base, invoiceNumber: '東京' })).toBe('invoice-2026-11-30');
  });
});

describe('formatting', () => {
  it('shows hours to two decimals', () => {
    expect(formatHours(150)).toBe('2.50');
    expect(formatHours(20)).toBe('0.33');
    expect(formatHours(0)).toBe('0.00');
    expect(formatHours(60 * 1000 + 1)).toBe('1000.02');
  });

  it('shows percentages without trailing zeros', () => {
    expect(formatPercent(200000n)).toBe('20');
    expect(formatPercent(72500n)).toBe('7.25');
    expect(formatPercent(1n)).toBe('0.0001');
  });
});

describe('outputs', () => {
  const invoice = buildInvoice(
    base,
    '2026-11-03, Design, review, 2\n2026-11-04, =HYPERLINK("x"), 1',
    NOW,
  );

  it('builds the PDF document with parties, facts, lines and the total emphasised', () => {
    const doc = invoiceDocument(invoice, base);
    expect(doc.title).toBe('Invoice');
    expect(doc.subtitle).toBe('No. INV-2026-014');
    expect(doc.parties.map((party) => party.label)).toEqual(['From', 'Bill to']);
    expect(doc.facts).toContainEqual({ label: 'Due date', value: '2026-12-30' });
    expect(doc.rows[0]).toEqual(['2026-11-03 · Design, review', '2.00', '85.00', '170.00']);
    expect(doc.totals.at(-1)).toEqual({
      label: 'Total due (GBP)',
      value: '306.00',
      emphasis: true,
    });
    expect(doc.totals[1]?.label).toBe('VAT (20%)');
  });

  it('leaves out empty parties and the invoice number when not given', () => {
    const doc = invoiceDocument(invoice, { ...base, billTo: ' \n ', invoiceNumber: '' });
    expect(doc.parties).toHaveLength(1);
    expect(doc.subtitle).toBeUndefined();
    expect(doc.facts.some((fact) => fact.label === 'Invoice no.')).toBe(false);
  });

  it('writes a spreadsheet-safe CSV', () => {
    const csv = invoiceCsv(invoice, base);
    expect(csv.split('\r\n')[0]).toBe('Description,Hours,Rate,Amount');
    expect(csv).toContain('"2026-11-04 · =HYPERLINK(""x"")",1.00,85.00,85.00');
    expect(csv).toContain('Total due (GBP),,,306.00');
  });

  it('previews the lines with the total as headline', () => {
    const readout = invoiceReadout(invoice, base);
    expect(readout.summary?.text).toBe('2 entries on 2 invoice lines');
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' ? stats.stats[0] : null).toEqual({
      label: 'Total due (GBP)',
      value: '306.00',
    });
  });

  it('caps the preview table and says so', () => {
    const text = Array.from({ length: 320 }, (_, i) => `2026-11-03, Task ${i}, 1`).join('\n');
    const many = buildInvoice({ ...base, grouping: 'entry' }, text, NOW);
    const readout = invoiceReadout(many, base);
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table?.kind === 'table' ? table.rows.length : 0).toBe(300);
    expect(readout.sections).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: 'Showing the first 300 of 320 lines. The PDF and CSV hold them all.',
    });
  });
});
