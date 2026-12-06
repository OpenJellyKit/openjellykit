import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { buildLedgerPdf } from '@/engines/ledger-document';
import { defaultValues } from '@/lib/fields';
import {
  CATEGORIES,
  MAX_ROWS,
  buildReport,
  categoryLabel,
  fileStem,
  fitWithin,
  isBlank,
  looksLikePdf,
  receiptKind,
  reportCsv,
  reportDocument,
  reportReadout,
  sampleRows,
  type ExpenseRow,
  type Receipt,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const options: Options = { ...defaultValues(fields), employee: 'Zoë Müller', team: 'Sales' };

let next = 0;
const row = (patch: Partial<ExpenseRow>): ExpenseRow => ({
  id: String((next += 1)),
  date: '',
  category: 'other',
  description: '',
  amount: '',
  receipt: null,
  ...patch,
});

async function pdfReceipt(name: string): Promise<Receipt> {
  const doc = await PDFDocument.create();
  doc.addPage([200, 300]);
  const bytes = await doc.save();
  return { name, kind: 'pdf', bytes, size: bytes.length };
}

describe('buildReport', () => {
  it('totals exactly, by category, and orders items by date', () => {
    const report = buildReport(options, [
      row({ date: '2026-11-04', category: 'meals', description: 'Lunch', amount: '0.10' }),
      row({ date: '2026-11-03', category: 'travel', description: 'Train', amount: '128.40' }),
      row({ date: '2026-11-04', category: 'meals', description: 'Dinner', amount: '0.20' }),
    ]);
    expect(report.items.map((item) => item.description)).toEqual(['Train', 'Lunch', 'Dinner']);
    expect(report.total).toBe(12870n);
    expect(report.byCategory).toEqual([
      { category: 'travel', count: 1, total: 12840n },
      { category: 'meals', count: 2, total: 30n },
    ]);
    expect([report.first, report.last]).toEqual(['2026-11-03', '2026-11-04']);
  });

  it('ignores blank rows and accepts refunds as negative amounts', () => {
    const report = buildReport(options, [
      row({}),
      row({ date: '2026-11-05', amount: '-20.00', description: 'Refund' }),
      row({ date: '2026-11-05', amount: '50' }),
    ]);
    expect(report.items).toHaveLength(2);
    expect(report.total).toBe(3000n);
  });

  it('numbers receipts A1, A2… in date order', async () => {
    const hotel = await pdfReceipt('hotel.pdf');
    const taxi = await pdfReceipt('taxi.pdf');
    const report = buildReport(options, [
      row({ date: '2026-11-04', amount: '10', receipt: taxi }),
      row({ date: '2026-11-02', amount: '200', receipt: hotel }),
      row({ date: '2026-11-03', amount: '5' }),
    ]);
    expect(report.items.map((item) => item.reference)).toEqual(['A1', null, 'A2']);
    expect(report.receipts.map((receipt) => receipt.name)).toEqual(['hotel.pdf', 'taxi.pdf']);
  });

  it('returns an empty report for no rows', () => {
    const report = buildReport(options, [row({})]);
    expect(report).toMatchObject({ items: [], byCategory: [], total: 0n, first: '', last: '' });
  });

  it('says which expense is wrong and why, numbered as in the editor', () => {
    expect(() => buildReport(options, [row({}), row({ amount: '5' })])).toThrow(
      'Expense 2: enter the date.',
    );
    expect(() => buildReport(options, [row({ date: '2026-02-30', amount: '5' })])).toThrow(
      'Expense 1: “2026-02-30” is not a date. Use YYYY-MM-DD.',
    );
    expect(() => buildReport(options, [row({ date: '2026-11-03', description: 'x' })])).toThrow(
      'Expense 1: enter the amount.',
    );
    expect(() => buildReport(options, [row({ date: '2026-11-03', amount: '12.345' })])).toThrow(
      'Expense 1: “12.345” has more than 2 decimal places.',
    );
    expect(() =>
      buildReport({ ...options, currency: 'JPY' }, [row({ date: '2026-11-03', amount: '1.5' })]),
    ).toThrow('Expense 1: “1.5” has decimals, but this currency has none.');
  });

  it('refuses more expenses than the limit', () => {
    const rows = Array.from({ length: MAX_ROWS + 1 }, () =>
      row({ date: '2026-11-03', amount: '1' }),
    );
    expect(() => buildReport(options, rows)).toThrow(`A report holds up to ${MAX_ROWS} expenses.`);
  });
});

describe('isBlank and sampleRows', () => {
  it('treats a row with only spaces as blank', () => {
    expect(isBlank(row({ description: '  ' }))).toBe(true);
    expect(isBlank(row({ amount: '1' }))).toBe(false);
  });

  it('reads the sample into valid rows that total 476.70', () => {
    const rows = sampleRows(s.sampleRows, (index) => `sample-${index}`);
    expect(rows).toHaveLength(4);
    expect(rows[0]).toMatchObject({ id: 'sample-0', category: 'travel', amount: '128.40' });
    expect(buildReport(options, rows).total).toBe(47670n);
    expect(sampleRows('2026-01-01|nonsense|x|1', String)[0]?.category).toBe('other');
  });
});

describe('outputs', () => {
  it('builds the PDF document with references, category totals and the total last', async () => {
    const receipt = await pdfReceipt('hotel.pdf');
    const report = buildReport({ ...options, purpose: 'Client visit' }, [
      row({
        date: '2026-11-03',
        category: 'lodging',
        description: 'Hotel',
        amount: '236',
        receipt,
      }),
      row({ date: '2026-11-04', category: 'meals', description: 'Lunch', amount: '87.5' }),
    ]);
    const doc = reportDocument(report, { ...options, purpose: 'Client visit' });
    expect(doc.subtitle).toBe('Client visit');
    expect(doc.parties).toEqual([{ label: 'Submitted by', lines: ['Zoë Müller', 'Sales'] }]);
    expect(doc.facts[0]).toEqual({ label: 'Period', value: '2026-11-03 to 2026-11-04' });
    expect(doc.rows).toEqual([
      ['1', '2026-11-03', 'Lodging', 'Hotel', 'A1', '236.00'],
      ['2', '2026-11-04', 'Meals', 'Lunch', 'none', '87.50'],
    ]);
    expect(doc.totals.at(-1)).toEqual({ label: 'Total (EUR)', value: '323.50', emphasis: true });
    expect(doc.attachments).toHaveLength(1);
    const pdf = await PDFDocument.load(await buildLedgerPdf(doc));
    expect(pdf.getPageCount()).toBe(2);
  });

  it('leaves out the submitter and period when there are none', () => {
    const report = buildReport(options, []);
    const doc = reportDocument(report, { ...options, employee: ' ', team: '' });
    expect(doc.parties).toEqual([]);
    expect(doc.facts.some((fact) => fact.label === 'Period')).toBe(false);
  });

  it('writes a CSV with totals and receipt names', async () => {
    const receipt = await pdfReceipt('taxi, late.pdf');
    const report = buildReport(options, [
      row({
        date: '2026-11-04',
        category: 'transport',
        description: '=1+1',
        amount: '24.8',
        receipt,
      }),
    ]);
    const csv = reportCsv(report, options).split('\r\n');
    expect(csv[0]).toBe('Date,Category,Description,Total (EUR),Receipt');
    expect(csv[1]).toBe('2026-11-04,Local transport,\'=1+1,24.80,"A1 taxi, late.pdf"');
    expect(csv.at(-2)).toBe(',Total,,24.80,');
  });

  it('summarises with the total first and a table by category', () => {
    const report = buildReport(options, sampleRows(s.sampleRows, String));
    const readout = reportReadout(report, options);
    expect(readout.summary?.text).toBe('4 expenses with 0 receipts attached');
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' ? stats.stats[0] : null).toEqual({
      label: 'Total (EUR)',
      value: '476.70',
    });
    const table = readout.sections[1];
    expect(table?.kind === 'table' ? table.rows.length : 0).toBe(4);
  });

  it('names the file after the first date', () => {
    expect(fileStem(buildReport(options, sampleRows(s.sampleRows, String)))).toBe(
      'expense-report-2026-11-03',
    );
    expect(fileStem(buildReport(options, []))).toBe('expense-report');
  });
});

describe('receipt helpers', () => {
  it('tells PDFs from pictures by type or extension', () => {
    expect(receiptKind('scan.PDF', '')).toBe('pdf');
    expect(receiptKind('x', 'application/pdf')).toBe('pdf');
    expect(receiptKind('photo.heic', 'image/heic')).toBe('image');
  });

  it('checks the PDF signature', () => {
    expect(looksLikePdf(new TextEncoder().encode('%PDF-1.7\n'))).toBe(true);
    expect(looksLikePdf(new TextEncoder().encode('\n\n%PDF-1.4'))).toBe(true);
    expect(looksLikePdf(new TextEncoder().encode('<html>'))).toBe(false);
    expect(looksLikePdf(new Uint8Array())).toBe(false);
  });

  it('scales photos down to 2000 px on the long side and never up', () => {
    expect(fitWithin(4032, 3024)).toEqual({ width: 2000, height: 1500 });
    expect(fitWithin(3024, 4032)).toEqual({ width: 1500, height: 2000 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(0, 0)).toEqual({ width: 1, height: 1 });
  });

  it('has a label for every category', () => {
    for (const category of CATEGORIES) expect(categoryLabel(category)).toMatch(/\S/);
  });
});
