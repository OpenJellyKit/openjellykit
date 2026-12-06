import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  addDays,
  localDate,
  parseDate,
  amountForMinutes,
  assertWritable,
  buildLedgerPdf,
  divideRounded,
  formatMoney,
  parseMoney,
  parsePercent,
  percentOf,
  sumMoney,
  toCsv,
  unwritableCharacters,
  wrapText,
  type LedgerDocument,
} from './index';

// A 1 × 1 red PNG, built by hand: signature, IHDR, IDAT, IEND.
const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
  ),
  (character) => character.charCodeAt(0),
);

const doc = (patch: Partial<LedgerDocument> = {}): LedgerDocument => ({
  pageSize: 'a4',
  title: 'Expense report',
  subtitle: 'November 2026',
  parties: [{ label: 'Submitted by', lines: ['Zoë Müller', 'Design team'] }],
  facts: [{ label: 'Currency', value: 'EUR' }],
  columns: [
    { label: 'Date', width: 1 },
    { label: 'Description', width: 3 },
    { label: 'Amount', width: 1, numeric: true },
  ],
  rows: [['2026-11-03', 'Train to Lyon — return', '84.50']],
  totals: [{ label: 'Total', value: '84.50', emphasis: true }],
  notes: [{ label: 'Notes', text: 'Approved by Jürgen.\nPaid with company card.' }],
  attachments: [],
  ...patch,
});

async function pageCount(bytes: Uint8Array): Promise<number> {
  return (await PDFDocument.load(bytes)).getPageCount();
}

describe('parseMoney and formatMoney', () => {
  it.each([
    ['0', 2, 0n],
    ['12', 2, 1200n],
    ['12.5', 2, 1250n],
    ['1,234.56', 2, 123456n],
    ['$ 99.99', 2, 9999n],
    ['-€5.10', 2, -510n],
    ['− 3', 2, -300n],
    ['.75', 2, 75n],
    ['1.200', 2, 120n],
    ['1500', 0, 1500n],
    ['999999999999999.99', 2, 99999999999999999n],
  ] as const)('reads %s with %i decimals as %s', (text, digits, expected) => {
    expect(parseMoney(text, digits)).toBe(expected);
  });

  it('refuses text, extra decimals and absurd amounts with the reason', () => {
    expect(() => parseMoney('', 2)).toThrow('“” is not an amount.');
    expect(() => parseMoney('ten', 2)).toThrow('“ten” is not an amount.');
    expect(() => parseMoney('1.2.3', 2)).toThrow('is not an amount');
    expect(() => parseMoney('1.005', 2)).toThrow('“1.005” has more than 2 decimal places.');
    expect(() => parseMoney('10.5', 0)).toThrow('“10.5” has decimals, but this currency has none.');
    expect(() => parseMoney('1'.repeat(16), 2)).toThrow('is too large an amount');
    // A decimal comma is never read as grouping: "12,50" is not 1,250.00.
    expect(() => parseMoney('12,50', 2)).toThrow('“12,50” is not an amount.');
    expect(() => parseMoney('1.000,00', 2)).toThrow('is not an amount');
    expect(() => parseMoney('-1,5', 2)).toThrow('is not an amount');
    expect(parseMoney('1,00,000.50', 2)).toBe(10000050n);
  });

  it.each([
    [0n, 2, '0.00'],
    [5n, 2, '0.05'],
    [-5n, 2, '-0.05'],
    [123456789n, 2, '1,234,567.89'],
    [1500n, 0, '1,500'],
    [-100000n, 3, '-100.000'],
  ] as const)('formats %s with %i decimals as %s', (minor, digits, expected) => {
    expect(formatMoney(minor, digits)).toBe(expected);
  });

  it('round-trips every amount it formats', () => {
    for (const minor of [0n, 1n, 99n, 100n, 123456n, -987654321n, 10n ** 16n]) {
      expect(parseMoney(formatMoney(minor, 2), 2)).toBe(minor);
    }
  });

  it('sums exactly where floating point would not', () => {
    expect(sumMoney([10n, 20n])).toBe(30n);
    expect(formatMoney(sumMoney(['0.10', '0.20'].map((v) => parseMoney(v, 2))), 2)).toBe('0.30');
    expect(sumMoney([])).toBe(0n);
  });
});

describe('rounding, percentages and rates', () => {
  it('rounds halves away from zero', () => {
    expect(divideRounded(5n, 2n)).toBe(3n);
    expect(divideRounded(-5n, 2n)).toBe(-3n);
    expect(divideRounded(4n, 3n)).toBe(1n);
    expect(divideRounded(5n, -3n)).toBe(-2n);
  });

  it('reads percentages exactly', () => {
    expect(parsePercent('7.25')).toBe(72500n);
    expect(parsePercent('20 %')).toBe(200000n);
    expect(parsePercent('0')).toBe(0n);
    expect(parsePercent('100')).toBe(1000000n);
    expect(parsePercent('.5')).toBe(5000n);
  });

  it('refuses percentages that are not 0 to 100 with up to four decimals', () => {
    for (const bad of ['', 'abc', '-5', '100.01', '1000', '7.12345']) {
      expect(() => parsePercent(bad)).toThrow('is not a percentage.');
    }
  });

  it('takes a percentage of an amount to the nearest cent', () => {
    expect(percentOf(10000n, parsePercent('7.25'))).toBe(725n);
    // 8.875% of 19.99 is 1.7741…, so 1.77.
    expect(percentOf(1999n, parsePercent('8.875'))).toBe(177n);
    // 10% of 0.25 is 0.025, exactly half a cent: rounded away from zero.
    expect(percentOf(25n, parsePercent('10'))).toBe(3n);
    expect(percentOf(-25n, parsePercent('10'))).toBe(-3n);
  });

  it('prices minutes at an hourly rate, rounding once', () => {
    expect(amountForMinutes(90, 8500n)).toBe(12750n);
    expect(amountForMinutes(20, 10000n)).toBe(3333n);
    expect(amountForMinutes(40, 10000n)).toBe(6667n);
    expect(amountForMinutes(0, 10000n)).toBe(0n);
  });
});

describe('dates', () => {
  it('reads year-first dates in any order setting', () => {
    expect(parseDate('2026-11-03')).toBe('2026-11-03');
    expect(parseDate(' 2026/1/9 ', 'dmy')).toBe('2026-01-09');
    expect(parseDate('2026.12.31', 'mdy')).toBe('2026-12-31');
  });

  it('reads day-first and month-first dates only when told which', () => {
    expect(parseDate('03/11/2026', 'dmy')).toBe('2026-11-03');
    expect(parseDate('03/11/2026', 'mdy')).toBe('2026-03-11');
    expect(parseDate('03/11/2026', 'ymd')).toBeNull();
  });

  it('refuses dates that are not on the calendar', () => {
    expect(parseDate('2026-02-29')).toBeNull();
    expect(parseDate('2024-02-29')).toBe('2024-02-29');
    expect(parseDate('2026-13-01')).toBeNull();
    expect(parseDate('2026-04-31')).toBeNull();
    expect(parseDate('31/04/2026', 'dmy')).toBeNull();
    expect(parseDate('')).toBeNull();
    expect(parseDate('yesterday')).toBeNull();
    expect(parseDate('0999-01-01')).toBeNull();
  });

  it('adds days across months, years and leap days', () => {
    expect(addDays('2026-11-03', 30)).toBe('2026-12-03');
    expect(addDays('2026-12-15', 30)).toBe('2027-01-14');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDays('2026-03-01', 0)).toBe('2026-03-01');
  });

  it('gives today in local time', () => {
    expect(localDate(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});

describe('toCsv', () => {
  it('quotes what needs quoting and ends lines with CRLF', () => {
    expect(
      toCsv([
        ['Date', 'Description', 'Amount'],
        ['2026-11-03', 'Taxi, airport "express"', '-12.50'],
        ['', 'Line\nbreak', ''],
      ]),
    ).toBe(
      'Date,Description,Amount\r\n2026-11-03,"Taxi, airport ""express""",-12.50\r\n,"Line\nbreak",\r\n',
    );
  });

  it('defuses spreadsheet formulas but not negative numbers', () => {
    expect(toCsv([['=SUM(A1:A9)', '+cmd', '@x', '-5', '-1,234.50']])).toBe(
      "'=SUM(A1:A9),'+cmd,'@x,-5,\"-1,234.50\"\r\n",
    );
  });

  it('keeps Unicode as it is', () => {
    expect(toCsv([['Zoë', '東京', '🎉']])).toBe('Zoë,東京,🎉\r\n');
  });
});

describe('unwritableCharacters', () => {
  it('accepts Latin-1 and the Windows-1252 extras, composed or not', () => {
    expect(unwritableCharacters(['Crème brûlée – “ok” € ™ Œuvre'])).toEqual([]);
    expect(unwritableCharacters(['Crème'])).toEqual([]);
    expect(unwritableCharacters(['line\nbreak\ttab'])).toEqual([]);
  });

  it('lists each character it cannot draw once', () => {
    expect(unwritableCharacters(['Łódź', '東京 東', '₹ 🎉'])).toEqual([
      'Ł',
      'ź',
      '東',
      '京',
      '₹',
      '🎉',
    ]);
  });

  it('names them in the error a person sees', () => {
    expect(() => assertWritable(doc({ title: 'Отчёт' }))).toThrow(
      'The PDF cannot contain these characters: О т ч ё',
    );
  });
});

describe('wrapText', () => {
  const measure = (text: string, size: number) => [...text].length * size * 0.5;

  it('breaks at spaces within the width and keeps explicit line breaks', () => {
    expect(wrapText('one two three four', 40, 10, measure)).toEqual(['one two', 'three', 'four']);
    expect(wrapText('a\nb', 100, 10, measure)).toEqual(['a', 'b']);
    expect(wrapText('', 100, 10, measure)).toEqual(['']);
  });

  it('breaks a word longer than the width', () => {
    expect(wrapText('abcdefghij xy', 20, 10, measure)).toEqual(['abcd', 'efgh', 'ij', 'xy']);
  });
});

describe('buildLedgerPdf', () => {
  it('writes a one-page PDF for a short document, accents included', async () => {
    const bytes = await buildLedgerPdf(doc());
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    expect(await pageCount(bytes)).toBe(1);
    expect((await PDFDocument.load(bytes)).getTitle()).toBe('Expense report');
  });

  it('breaks a long table across pages, in Letter size too', async () => {
    const rows = Array.from({ length: 150 }, (_, index) => [
      '2026-11-03',
      `Item ${index + 1} with a description long enough to wrap onto a second line in its column`,
      '1.00',
    ]);
    const a4 = await PDFDocument.load(await buildLedgerPdf(doc({ rows })));
    expect(a4.getPageCount()).toBeGreaterThan(3);
    const letter = await PDFDocument.load(await buildLedgerPdf(doc({ rows, pageSize: 'letter' })));
    expect(letter.getPage(0).getSize()).toEqual({ width: 612, height: 792 });
  });

  it('continues a row taller than a page onto the next pages instead of drawing past the bottom', async () => {
    // 200 lines at 12 pt is over 2,400 pt: at least four A4 pages of table.
    const tall = Array.from({ length: 200 }, (_, index) => `Line ${index + 1}`).join('\n');
    const bytes = await buildLedgerPdf(doc({ rows: [['2026-11-03', tall, '1.00']], notes: [] }));
    expect(await pageCount(bytes)).toBeGreaterThanOrEqual(4);
  });

  it('copes with no rows, no parties and no facts', async () => {
    expect(
      await pageCount(await buildLedgerPdf(doc({ rows: [], parties: [], facts: [], notes: [] }))),
    ).toBe(1);
  });

  it('appends an image page per picture and every page of a PDF', async () => {
    const receipt = await PDFDocument.create();
    receipt.addPage([300, 400]);
    receipt.addPage([300, 400]);
    const bytes = await buildLedgerPdf(
      doc({
        attachments: [
          { kind: 'png', bytes: PNG, name: 'taxi.png' },
          { kind: 'pdf', bytes: await receipt.save(), name: 'hotel.pdf' },
        ],
      }),
    );
    const result = await PDFDocument.load(bytes);
    expect(result.getPageCount()).toBe(4);
    expect(result.getPage(2).getSize()).toEqual({ width: 300, height: 400 });
  });

  it('names an attachment that is not a PDF, or is password protected', async () => {
    await expect(
      buildLedgerPdf(
        doc({ attachments: [{ kind: 'pdf', bytes: new Uint8Array([1, 2, 3]), name: 'bad.pdf' }] }),
      ),
    ).rejects.toThrow('bad.pdf could not be read as a PDF.');

    const locked = await PDFDocument.create();
    locked.addPage();
    locked.context.trailerInfo.Encrypt = locked.context.obj({ Filter: 'Standard' });
    await expect(
      buildLedgerPdf(
        doc({ attachments: [{ kind: 'pdf', bytes: await locked.save(), name: 'locked.pdf' }] }),
      ),
    ).rejects.toThrow('locked.pdf is a password-protected PDF, so its pages cannot be added.');

    await expect(
      buildLedgerPdf(
        doc({ attachments: [{ kind: 'jpeg', bytes: new Uint8Array([1, 2]), name: 'x.jpg' }] }),
      ),
    ).rejects.toThrow('x.jpg could not be added as an image.');
  });

  it('refuses characters the fonts cannot draw before doing any work', async () => {
    await expect(
      buildLedgerPdf(doc({ rows: [['2026-11-03', 'Taxi 🚕', '9.00']] })),
    ).rejects.toThrow('The PDF cannot contain these characters: 🚕');
  });
});
