import { describe, expect, it } from 'vitest';
import { itemsCsv, receiptsCsv } from './csv';
import {
  checkFigures,
  classify,
  currentValues,
  datesIn,
  findAmounts,
  formatCents,
  MAX_OCR_PIXELS,
  MAX_OCR_SIDE,
  numberedLines,
  parseAmount,
  parseReceipt,
  recognitionSize,
  repairDigits,
  roleOfLine,
  MAX_ROUNDING_CENTS,
  type ReceiptDraft,
} from './logic';
import { s } from './strings';

const auto = { dateOrder: 'auto' } as const;
const read = (text: string, order: 'auto' | 'dmy' | 'mdy' = 'auto'): ReceiptDraft =>
  parseReceipt(text, { dateOrder: order });
const value = (draft: ReceiptDraft, key: keyof ReceiptDraft['fields']) =>
  draft.fields[key]?.value ?? null;

const GROCERY = `CORNER GROCERY
12 Main Street, Springfield
Tel 555-0142
Date: 03/14/2026 10:42
Milk 2%              3.49
Bread                2.99
Coffee beans        12.50
SUBTOTAL            18.98
SALES TAX 8%         1.52
TOTAL               20.50
VISA ****1234       20.50
THANK YOU`;

describe('findAmounts', () => {
  const amounts = (line: string) => findAmounts(line).map((a) => a.cents);

  it('reads plain, symbol, thousands and comma-decimal amounts', () => {
    expect(amounts('12.50')).toEqual([1250]);
    expect(amounts('$12.50')).toEqual([1250]);
    expect(amounts('1,234.56')).toEqual([123456]);
    expect(amounts('1.234,56')).toEqual([123456]);
    expect(amounts('12,50 €')).toEqual([1250]);
    expect(amounts('£0.99')).toEqual([99]);
    expect(amounts('EUR 7,00')).toEqual([700]);
  });

  it('reads negatives written three ways', () => {
    expect(amounts('-1.00')).toEqual([-100]);
    expect(amounts('1.00-')).toEqual([-100]);
    expect(amounts('(1.00)')).toEqual([-100]);
    // A dash with a space after it is a separator, not a sign.
    expect(amounts('Coffee - 3.49')).toEqual([349]);
  });

  it('repairs OCR damage: S for $, O for 0, l for 1, a space at the point', () => {
    expect(findAmounts('S12.50')[0]).toMatchObject({ cents: 1250, symbol: '$' });
    expect(amounts('1O.5O')).toEqual([1050]);
    expect(amounts('l2.99')).toEqual([1299]);
    expect(amounts('12. 50')).toEqual([1250]);
    expect(amounts('12 ,50')).toEqual([1250]);
    expect(repairDigits('TOTAL 1O.5O')).toBe('TOTAL 10.50');
    // Letters among letters are left alone.
    expect(repairDigits('Olive oil')).toBe('Olive oil');
  });

  it('does not take a word ending in S for a dollar sign', () => {
    const found = findAmounts('ITEMS 3.00');
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ cents: 300, symbol: null, start: 6 });
  });

  it('ignores dates, times, percentages and numbers without two decimals', () => {
    expect(amounts('14.03.26')).toEqual([]);
    expect(amounts('03/14/2026 10:42')).toEqual([]);
    expect(amounts('TAX 8.25% 2.48')).toEqual([248]);
    expect(amounts('Qty 3')).toEqual([]);
    expect(amounts('1,234')).toEqual([]);
    expect(amounts('12.345')).toEqual([]);
    expect(amounts('Tel 555-0142')).toEqual([]);
  });

  it('finds every amount on a line, left to right', () => {
    expect(amounts('2 @ 3.00 6.00')).toEqual([300, 600]);
    expect(amounts('1.25 lb @ 2.99/lb 3.74')).toEqual([125, 299, 374]);
  });

  it('copes with Unicode and astral characters before an amount', () => {
    const found = findAmounts('Café ☕ 😀 4.20');
    expect(found.map((a) => a.cents)).toEqual([420]);
    expect('Café ☕ 😀 4.20'.slice(found[0]?.start)).toBe('4.20');
  });

  it('stays fast on a long hostile line', () => {
    const line = `${'1.'.repeat(20_000)}x`;
    const started = performance.now();
    findAmounts(line);
    expect(performance.now() - started).toBeLessThan(2000);
  });
});

describe('parseAmount and formatCents', () => {
  it('round-trips', () => {
    for (const cents of [0, 1, 99, 100, 1250, -150, 123456789]) {
      expect(parseAmount(formatCents(cents))).toBe(cents);
    }
    expect(formatCents(-5)).toBe('-0.05');
  });

  it('accepts a currency sign but nothing else around the amount', () => {
    expect(parseAmount(' $12.50 ')).toBe(1250);
    expect(parseAmount('12,50')).toBe(1250);
    expect(parseAmount('12.50 apples')).toBeNull();
    expect(parseAmount('12.5')).toBeNull();
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('1.00 2.00')).toBeNull();
  });
});

describe('classify', () => {
  it('knows the summary lines, including OCR damage', () => {
    expect(classify('TOTAL')).toBe('total');
    expect(classify('T0TAL')).toBe('total');
    expect(classify('Tota1')).toBe('total');
    expect(classify('SUBT0TAL')).toBe('subtotal');
    expect(classify('Sub-total')).toBe('subtotal');
    expect(classify('Sales Tax 8%')).toBe('tax');
    expect(classify('VAT 20%')).toBe('tax');
    expect(classify('Total tax')).toBe('taxTotal');
    expect(classify('Total excl. VAT')).toBe('subtotal');
    expect(classify('Total incl. VAT')).toBe('total');
    expect(classify('Tip')).toBe('tip');
    expect(classify('Gratuity 18%')).toBe('tip');
    expect(classify('Balance due')).toBe('total');
    expect(classify('Amount due')).toBe('total');
  });

  it('keeps money that changed hands out of the totals', () => {
    expect(classify('CASH')).toBe('tender');
    expect(classify('Cash tendered')).toBe('tender');
    expect(classify('CHANGE')).toBe('tender');
    expect(classify('VISA ****1234')).toBe('tender');
    expect(classify('Total paid')).toBe('tender');
    expect(classify('You saved')).toBe('ignore');
    expect(classify('Total savings')).toBe('ignore');
    expect(classify('Total items')).toBe('ignore');
    expect(classify('Cashew nuts')).toBe('item');
    expect(classify('Taxable amount')).toBe('ignore');
  });
});

describe('dates', () => {
  it('reads ISO, named months and two-digit years', () => {
    expect(datesIn('2026-03-14', 'mdy')[0]).toMatchObject({ iso: '2026-03-14', order: 'ymd' });
    expect(datesIn('14 Mar 2026', 'mdy')[0]?.iso).toBe('2026-03-14');
    expect(datesIn('March 14, 2026', 'mdy')[0]?.iso).toBe('2026-03-14');
    expect(datesIn('14-MAR-26', 'mdy')[0]?.iso).toBe('2026-03-14');
    expect(datesIn('Sept 3rd 2025', 'mdy')[0]?.iso).toBe('2025-09-03');
  });

  it('reads an unambiguous numeric date the only way it can be read', () => {
    expect(datesIn('14/03/2026', 'mdy')[0]).toMatchObject({
      iso: '2026-03-14',
      order: 'dmy',
      ambiguous: false,
    });
    expect(datesIn('03/14/2026', 'dmy')[0]).toMatchObject({ iso: '2026-03-14', order: 'mdy' });
    expect(datesIn('05.05.2026', 'mdy')[0]).toMatchObject({ iso: '2026-05-05', ambiguous: false });
  });

  it('marks an ambiguous date and offers the other reading', () => {
    expect(datesIn('04/03/2026', 'mdy')[0]).toEqual({
      iso: '2026-04-03',
      order: 'mdy',
      ambiguous: true,
      alternative: '2026-03-04',
    });
    expect(datesIn('04/03/2026', 'dmy')[0]).toMatchObject({ iso: '2026-03-04', order: 'dmy' });
  });

  it('rejects impossible dates', () => {
    expect(datesIn('31/02/2026', 'dmy')).toEqual([]);
    expect(datesIn('29/02/2025', 'dmy')).toEqual([]);
    expect(datesIn('29/02/2024', 'dmy')[0]?.iso).toBe('2024-02-29');
    expect(datesIn('13/13/2026', 'dmy')).toEqual([]);
    expect(datesIn('Markets 12 26', 'dmy')).toEqual([]);
  });

  it('chooses the order for an ambiguous receipt date from the option, the receipt or the currency', () => {
    const text = (extra: string) => `SHOP\nDate 04/03/2026\n${extra}\nTOTAL 5.00`;
    expect(read(text('')).date).toMatchObject({ iso: '2026-04-03', order: 'mdy' });
    expect(read(text(''), 'dmy').date).toMatchObject({ iso: '2026-03-04', order: 'dmy' });
    expect(read(text('Best before 25/12/2026')).date).toMatchObject({ order: 'dmy' });
    expect(read(text('Coffee 5,00 €')).date).toMatchObject({ iso: '2026-03-04', order: 'dmy' });
    expect(read(text('Coffee £5.00')).date?.order).toBe('dmy');
  });

  it('prefers the line that says it is the date', () => {
    const draft = read('SHOP\nBest before 2026-12-01\nTOTAL 5.00\nDate: 2026-03-14');
    expect(value(draft, 'date')).toBe('2026-03-14');
    expect(draft.fields.date?.source.lines).toEqual([4]);
  });
});

describe('parseReceipt', () => {
  it('reads a clean grocery receipt, with the line each value came from', () => {
    const draft = read(GROCERY);
    expect(draft.looksLikeReceipt).toBe(true);
    expect(value(draft, 'merchant')).toBe('CORNER GROCERY');
    expect(value(draft, 'date')).toBe('2026-03-14');
    expect(draft.date?.ambiguous).toBe(false);
    expect(value(draft, 'subtotal')).toBe('18.98');
    expect(value(draft, 'tax')).toBe('1.52');
    expect(value(draft, 'tip')).toBeNull();
    expect(value(draft, 'total')).toBe('20.50');
    expect(value(draft, 'payment')).toBe('Visa');
    expect(value(draft, 'currency')).toBeNull();
    expect(draft.fields.total?.source).toEqual({ lines: [10], text: 'TOTAL 20.50' });
    expect(draft.fields.merchant?.source.lines).toEqual([1]);
    expect(draft.items.map((i) => [i.description, i.amount])).toEqual([
      ['Milk 2%', '3.49'],
      ['Bread', '2.99'],
      ['Coffee beans', '12.50'],
    ]);
    expect(draft.items[0]?.source.lines).toEqual([5]);
    expect(draft.checks).toEqual([
      { kind: 'totals', ok: true, expected: '20.50', total: '20.50' },
      { kind: 'items', ok: true, sum: '18.98', against: 'subtotal', value: '18.98' },
    ]);
  });

  it('survives OCR damage: T0TAL, S for $, a comma for the point, letters for digits', () => {
    const draft = read(`QUICK MART
2026-01-07
Sandwich      S6.5O
Juice         S2,25
SUBT0TAL      S8.75
TAX           S0.70
T0TAL        S9.45
CASH         S10.00
CHANGE        S0.55`);
    expect(value(draft, 'merchant')).toBe('QUICK MART');
    expect(value(draft, 'subtotal')).toBe('8.75');
    expect(value(draft, 'total')).toBe('9.45');
    expect(value(draft, 'currency')).toBe('$');
    expect(value(draft, 'payment')).toBe('Cash');
    expect(draft.items.map((i) => i.amount)).toEqual(['6.50', '2.25']);
    expect(draft.checks.every((c) => c.ok)).toBe(true);
  });

  it('finds the total when cash tendered is the largest number on the paper', () => {
    const draft = read(`DINER 66
Burger 11.00
Fries 4.00
Total 15.00
Cash tendered 50.00
Change due 35.00`);
    // "Change due" must not win as a total either.
    expect(value(draft, 'total')).toBe('15.00');
    expect(value(draft, 'payment')).toBe('Cash');
  });

  it('pairs a total with its figure on the next line', () => {
    const draft = read(`BOOK NOOK
Novel 18.00
Total
$18.00
Mastercard 18.00`);
    expect(value(draft, 'total')).toBe('18.00');
    expect(draft.fields.total?.source).toEqual({
      lines: [3, 4],
      text: s.joinedLines('Total', '$18.00'),
    });
    expect(value(draft, 'payment')).toBe('Mastercard');
  });

  it('pairs descriptions and prices that OCR read as two columns', () => {
    const draft = read(`FARM SHOP
Apples
Pears
Plums
2.40
3.10
1.95
Subtotal
Total
7.45
7.45`);
    expect(draft.items.map((i) => [i.description, i.amount])).toEqual([
      ['Apples', '2.40'],
      ['Pears', '3.10'],
      ['Plums', '1.95'],
    ]);
    expect(value(draft, 'subtotal')).toBe('7.45');
    expect(value(draft, 'total')).toBe('7.45');
    expect(value(draft, 'merchant')).toBe('FARM SHOP');
  });

  it('adds up several tax lines, and prefers a line that totals them', () => {
    const several = read(`CAFE ROMA
Pasta 20.00
Subtotal 20.00
GST 5% 1.00
PST 7% 1.40
Total 22.40`);
    expect(value(several, 'tax')).toBe('2.40');
    expect(several.taxLines.map((t) => t.amount)).toEqual(['1.00', '1.40']);
    expect(several.fields.tax?.source.lines).toEqual([4, 5]);
    expect(several.checks[0]).toMatchObject({ kind: 'totals', ok: true });

    const totalled = read(`CAFE ROMA
Pasta 20.00
Subtotal 20.00
GST 5% 1.00
PST 7% 1.40
Total tax 2.40
Total 22.40`);
    expect(value(totalled, 'tax')).toBe('2.40');
    expect(totalled.taxLines).toHaveLength(1);
  });

  it('reads a tip and the total printed after it', () => {
    const draft = read(`THE BISTRO
Table 4
Steak 30.00
Wine 10.00
Subtotal 40.00
Tax 3.20
Total 43.20
Tip 8.00
Total 51.20
AMEX 51.20`);
    expect(value(draft, 'tip')).toBe('8.00');
    expect(value(draft, 'total')).toBe('51.20');
    expect(value(draft, 'payment')).toBe('American Express');
    expect(draft.checks[0]).toEqual({
      kind: 'totals',
      ok: true,
      expected: '51.20',
      total: '51.20',
    });
  });

  it('reads a European receipt with comma decimals, VAT included and a euro sign', () => {
    const draft = read(`BÄCKEREI MÜLLER
Datum 04.03.2026
Brötchen x3 1,50
Kaffee 2,80
Summe 4,30
MwSt 7% 0,28
Total incl. VAT 4,30
EC-Karte Debit 4,30`);
    expect(value(draft, 'merchant')).toBe('BÄCKEREI MÜLLER');
    expect(value(draft, 'total')).toBe('4.30');
    expect(value(draft, 'tax')).toBe('0.28');
    expect(value(draft, 'payment')).toBe('Debit card');
    // No sign or code printed: the currency is left empty, not guessed.
    expect(value(draft, 'currency')).toBeNull();
    expect(draft.items.find((i) => i.description === 'Brötchen')?.quantity).toBe('3');
  });

  it('takes the currency code when one is printed, else the sign', () => {
    expect(value(read('SHOP\nTea 3,00 €\nTOTAL 3,00 €'), 'currency')).toBe('€');
    expect(value(read('SHOP\nTea 3.00\nTOTAL GBP 3.00'), 'currency')).toBe('GBP');
    expect(value(read('SHOP\nTea £3.00\nTOTAL £3.00'), 'currency')).toBe('£');
  });

  it('reads quantities and discounts on item lines', () => {
    const draft = read(`HARDWARE CO
2 x Screws 4.00
Paint 2 @ 9.00 18.00
Coupon -2.00
Subtotal 20.00
Total 20.00`);
    expect(draft.items).toMatchObject([
      { description: 'Screws', quantity: '2', amount: '4.00' },
      { description: 'Paint', quantity: '2', amount: '18.00' },
      { description: 'Coupon', quantity: '', amount: '-2.00' },
    ]);
    expect(draft.checks).toContainEqual({
      kind: 'items',
      ok: true,
      sum: '20.00',
      against: 'subtotal',
      value: '20.00',
    });
  });

  it('flags figures that do not add up instead of correcting them', () => {
    const draft = read('SHOP\nApple 1.00\nSubtotal 10.00\nTax 0.80\nTotal 10.30');
    expect(value(draft, 'total')).toBe('10.30');
    expect(draft.checks).toContainEqual({
      kind: 'totals',
      ok: false,
      expected: '10.80',
      total: '10.30',
    });
    expect(draft.checks).toContainEqual(
      expect.objectContaining({ kind: 'items', ok: false, sum: '1.00' }),
    );
  });

  it('leaves every field empty for text that is not a receipt', () => {
    const letter = read(`Dear Sam,
Thanks for the lovely dinner on 12 March 2026.
The tickets cost 25.00 each, which was a bargain.
See you soon, Alex`);
    expect(letter.looksLikeReceipt).toBe(false);
    expect(Object.values(letter.fields).every((field) => field === null)).toBe(true);
    expect(letter.items).toEqual([]);
    expect(letter.date).toBeNull();
  });

  it('leaves every field empty for empty, blank and noise-only text', () => {
    for (const text of ['', '   \n\n  ', '|||| ~~~ ....', '😀🎉']) {
      const draft = read(text);
      expect(draft.looksLikeReceipt).toBe(false);
      expect(currentValues(draft, {})).toEqual({
        merchant: '',
        date: '',
        currency: '',
        subtotal: '',
        tax: '',
        tip: '',
        total: '',
        payment: '',
      });
    }
  });

  it('does not invent a merchant from an address or a header word', () => {
    const draft = read('RECEIPT\n123 High St\nTea 2.00\nCake 3.00\nTotal 5.00');
    expect(value(draft, 'merchant')).toBeNull();
    expect(value(draft, 'total')).toBe('5.00');
  });

  it('handles Windows line ends and keeps line numbers that match the text', () => {
    const draft = read('SHOP\r\n\r\nTea 2.00\r\nTotal 2.00');
    expect(draft.fields.total?.source.lines).toEqual([4]);
    expect(numberedLines('SHOP\r\n\r\nTea 2.00\r\nTotal 2.00\n')).toBe(
      '1  SHOP\n2  \n3  Tea 2.00\n4  Total 2.00',
    );
  });

  it('keeps a __proto__ line as an ordinary item', () => {
    const draft = read('SHOP\n__proto__ 1.00\nconstructor 2.00\nTotal 3.00');
    expect(draft.items.map((i) => i.description)).toEqual(['__proto__', 'constructor']);
  });

  it('parses very long text quickly and only up to its cap', () => {
    const many = Array.from({ length: 20_000 }, (_, i) => `Item ${i} 1.00`).join('\n');
    const started = performance.now();
    const draft = read(`BIG STORE\n${many}\nTotal 20000.00`);
    expect(performance.now() - started).toBeLessThan(5000);
    expect(draft.looksLikeReceipt).toBe(true);
  });
});

describe('review: lines that name a total but are not the total', () => {
  it('does not take a total discount for the total', () => {
    const draft = read(
      'MART\nMilk 3.00\nBread 2.00\nSUBTOTAL 5.00\nTOTAL 4.00\nTOTAL DISCOUNT 1.00\nCOUPONS TOTAL 0.50',
    );
    expect(value(draft, 'total')).toBe('4.00');
    expect(classify('Total after discount')).toBe('total');
  });

  it('does not take the total row of a VAT summary for the total', () => {
    const draft = read(
      'SHOP\nItem 5.00\nTOTAL 5.00\nVISA 5.00\nVAT RATE NET VAT\nA 20% 4.17 0.83\nTOTAL 4.17 0.83',
    );
    expect(value(draft, 'total')).toBe('5.00');
  });

  it('reads the tax a total says it includes as tax, not as the total', () => {
    for (const line of ['GST INCLUDED IN TOTAL 0.91', 'TOTAL INCLUDES GST 0.91']) {
      const draft = read(`CAFE\nLunch 10.00\nTOTAL 10.00\n${line}\nEFTPOS 10.00`);
      expect(value(draft, 'total')).toBe('10.00');
      expect(value(draft, 'tax')).toBe('0.91');
    }
    expect(classify('Total incl. VAT')).toBe('total');
  });

  it('keeps a total written "GST incl. total" as the total, as the builder read it', () => {
    expect(classify('GST INCL TOTAL')).toBe('total');
    expect(classify('GST incl. total')).toBe('total');
    expect(value(read('CAFE\nLunch 10.00\nGST INCL TOTAL 10.00'), 'total')).toBe('10.00');
    expect(classify('Tax total')).toBe('taxTotal');
  });
});

describe('review: numbered tax lines', () => {
  it('reads TAX1 and TAX2 as tax lines and adds them up', () => {
    const draft = read('SHOP\nItem 10.00\nSUBTOTAL 10.00\nTAX1 0.50\nTAX2 0.70\nTOTAL 11.20');
    expect(value(draft, 'tax')).toBe('1.20');
    expect(draft.checks).toContainEqual(expect.objectContaining({ kind: 'totals', ok: true }));
    expect(classify('Taxi fare')).toBe('item');
  });
});

describe('review: discounts printed without a sign', () => {
  it('takes a discount or coupon line off, signed or not', () => {
    const draft = read(
      'MART\nMilk 3.00\nMember discount 1.00\nBread 2.00\nCoupon 0.50-\nSUBTOTAL 3.50\nTOTAL 3.50',
    );
    expect(draft.items.map((item) => item.amount)).toEqual(['3.00', '-1.00', '2.00', '-0.50']);
    expect(draft.checks).toContainEqual(expect.objectContaining({ kind: 'items', ok: true }));
  });

  it('keeps a product named after a coupon or discount at its price', () => {
    const draft = read(
      'BOOKS\nCoupon book 12.00\nDiscount bin DVD 5.00\nStaff discount 10% 1.70\nSUBTOTAL 15.30\nTOTAL 15.30',
    );
    expect(draft.items.map((item) => item.amount)).toEqual(['12.00', '5.00', '-1.70']);
    expect(draft.checks).toContainEqual(expect.objectContaining({ kind: 'items', ok: true }));
  });
});

describe('review: sum checks with rounding, a late tip and tax-inclusive prices', () => {
  const failed = (draft: ReceiptDraft) => draft.checks.filter((check) => !check.ok);

  it('counts a cash rounding line printed before the total', () => {
    const draft = read(
      'SHOP\nApple 1.03\nSUBTOTAL 1.03\nROUNDING -0.03\nTOTAL 1.00\nCASH 2.00\nCHANGE 1.00',
    );
    expect(value(draft, 'total')).toBe('1.00');
    expect(failed(draft)).toEqual([]);
    expect(failed(read('SHOP\nApple 1.03\nRounding -0.03\nTotal 1.00'))).toEqual([]);
  });

  it('leaves a tip out of a total printed above it', () => {
    const draft = read('BISTRO\nPasta 18.00\nSUBTOTAL 18.00\nTAX 2.00\nTOTAL 20.00\nTIP 3.00');
    expect(value(draft, 'tip')).toBe('3.00');
    expect(failed(draft)).toEqual([]);
  });

  it('matches items against the total where the subtotal is the net before VAT', () => {
    const draft = read('SHOP\nItem 5.00\nNET AMOUNT 4.17\nVAT 20% 0.83\nTOTAL 5.00');
    expect(failed(draft)).toEqual([]);
  });

  it('still flags a sum that does not add up', () => {
    const draft = read('SHOP\nApple 1.03\nSUBTOTAL 1.03\nROUNDING -0.03\nTOTAL 1.30');
    expect(failed(draft)).toContainEqual(expect.objectContaining({ kind: 'totals' }));
  });

  it('keeps a product whose name starts with ROUND as an item', () => {
    const below = read('GARDEN\nGloves 5.03\nROUNDUP WEED KILLER 24.97\nTOTAL 30.00');
    expect(below.items.map((item) => item.amount)).toEqual(['5.03', '24.97']);
    expect(below.basis.adjustment).toBe(0);
    expect(failed(below)).toEqual([]);

    const above = read(
      'GARDEN\nROUNDUP WEED KILLER 24.97\nGloves 5.03\nSUBTOTAL 30.00\nTAX 2.40\nTOTAL 32.40',
    );
    expect(above.items.map((item) => item.description)).toEqual(['ROUNDUP WEED KILLER', 'Gloves']);
    expect(failed(above)).toEqual([]);
    expect(above.checks).toHaveLength(2);

    for (const label of ['Roundup 1.33L', 'ROUNDED SPOON', 'Round up jar']) {
      const draft = read(`SHOP\nTea 1.00\n${label} 0.20\nTOTAL 1.20`);
      expect(draft.items).toHaveLength(2);
      expect(failed(draft)).toEqual([]);
    }
  });

  it('takes a rounding line only up to half of a whole unit, the largest cash step it allows for', () => {
    // At the limit: rounding to the nearest 1.00 moves a total by at most 0.50.
    const limit = read('SHOP\nRadio 20.50\nSUBTOTAL 20.50\nRounding -0.50\nTOTAL 20.00');
    expect(limit.basis.adjustment).toBe(-50);
    expect(failed(limit)).toEqual([]);
    // Past it the line is no rounding the tool knows: it is left as a figure to check.
    const past = read('SHOP\nRadio 20.51\nSUBTOTAL 20.51\nRounding -0.51\nTOTAL 20.00');
    expect(past.basis.adjustment).toBe(0);
    expect(failed(past)).toContainEqual(expect.objectContaining({ kind: 'totals' }));
  });

  it('never takes a total for rounding, whatever words it holds', () => {
    const draft = read('SHOP\nRadio 19.98\nSUBTOTAL 19.98\nTOTAL ROUNDED 20.00');
    expect(value(draft, 'total')).toBe('20.00');
    expect(draft.fields.total?.source.text).toBe('TOTAL ROUNDED 20.00');
  });

  it('counts a rounding line written with a plus sign', () => {
    for (const line of ['ROUNDING +0.02', 'ROUNDING +$0.02', 'Rounding: 0.02']) {
      const draft = read(`SHOP\nRadio 19.98\nSUBTOTAL 19.98\n${line}\nTOTAL 20.00`);
      expect(draft.basis.adjustment).toBe(2);
      expect(failed(draft)).toEqual([]);
    }
  });

  it('checks a receipt rounded to each covered cash step, up and down', () => {
    // [price, rounding line, total]: to 0.05, 0.10, 0.50 and 1.00, up then down.
    const cases: [string, string, string][] = [
      ['19.98', '+0.02', '20.00'],
      ['20.02', '-0.02', '20.00'],
      ['19.96', '0.04', '20.00'],
      ['20.04', '0.04-', '20.00'],
      ['19.80', '+0.20', '20.00'],
      ['20.20', '-0.20', '20.00'],
      ['19.50', '+0.50', '20.00'],
      ['20.49', '-0.49', '20.00'],
    ];
    for (const [price, rounding, total] of cases) {
      const draft = read(
        `SHOP\nRadio ${price}\nSUBTOTAL ${price}\nRounding ${rounding}\nTOTAL ${total}`,
      );
      expect(value(draft, 'total')).toBe(total);
      expect(draft.items.map((item) => item.amount)).toEqual([price]);
      expect(failed(draft)).toEqual([]);
    }
  });
});

describe('checkFigures', () => {
  it('accepts a total that already includes the tax', () => {
    expect(checkFigures({ subtotal: 1200, tax: 200, tip: null, total: 1200, items: [] })).toEqual([
      { kind: 'totals', ok: true, expected: '12.00', total: '12.00' },
    ]);
  });

  it('checks items against the total when there is no subtotal, tax or tip', () => {
    expect(
      checkFigures({ subtotal: null, tax: null, tip: null, total: 500, items: [200, 300] }),
    ).toEqual([{ kind: 'items', ok: true, sum: '5.00', against: 'total', value: '5.00' }]);
    expect(checkFigures({ subtotal: null, tax: 40, tip: null, total: 540, items: [500] })).toEqual(
      [],
    );
  });
});

describe('corrections and export', () => {
  it('prefers what the person typed, even an empty value', () => {
    const draft = read(GROCERY);
    const values = currentValues(draft, { total: '21.00', merchant: '' });
    expect(values.total).toBe('21.00');
    expect(values.merchant).toBe('');
    expect(values.subtotal).toBe('18.98');
  });

  it('writes one row per receipt with a header', () => {
    const csv = receiptsCsv([
      { receipt: 1, file: 'a.jpg', values: currentValues(read(GROCERY), {}) },
      { receipt: 2, file: 'b, c.png', values: currentValues(null, { merchant: 'Café "Zoë"' }) },
    ]);
    expect(csv).toBe(
      [
        'Receipt,File,Merchant,Date,Currency,Subtotal,Tax,Tip,Total,Payment method',
        '1,a.jpg,CORNER GROCERY,2026-03-14,,18.98,1.52,,20.50,Visa',
        '2,"b, c.png","Café ""Zoë""",,,,,,,',
        '',
      ].join('\n'),
    );
  });

  it('neutralises cells a spreadsheet would run as formulas, but not negative amounts', () => {
    const csv = itemsCsv([
      {
        receipt: 1,
        file: '=cmd.jpg',
        description: '=HYPERLINK("x")',
        quantity: '+1',
        amount: '-2.00',
      },
      { receipt: 2, file: 'r.jpg', description: '@SUM(A1)', quantity: '', amount: '3.00' },
      { receipt: 2, file: 'r.jpg', description: 'two\nlines', quantity: '', amount: '1.00' },
    ]);
    const lines = csv.trimEnd().split('\n');
    expect(lines[0]).toBe('Receipt,File,Description,Quantity,Amount');
    expect(lines[1]).toBe(`1,'=cmd.jpg,"'=HYPERLINK(""x"")",+1,-2.00`);
    expect(lines[2]).toBe(`2,r.jpg,'@SUM(A1),,3.00`);
    expect(lines[3]).toBe('2,r.jpg,two lines,,1.00');
  });

  it('ties each line item to its receipt when photos share a name', () => {
    // A phone names every photo taken from the page "image.jpg".
    const receipts = receiptsCsv([
      { receipt: 1, file: 'image.jpg', values: currentValues(null, { total: '5.00' }) },
      { receipt: 2, file: 'image.jpg', values: currentValues(null, { total: '7.00' }) },
    ]).split('\n');
    const items = itemsCsv([
      { receipt: 2, file: 'image.jpg', description: 'Tea', quantity: '', amount: '7.00' },
    ]).split('\n');
    expect(receipts[2]).toBe('2,image.jpg,,,,,,,7.00,');
    expect(items[1]).toBe('2,image.jpg,Tea,,7.00');
    expect(items[0]?.split(',')[0]).toBe(receipts[0]?.split(',')[0]);
  });
});

describe('recognitionSize', () => {
  it('passes a normal photo through and never enlarges', () => {
    expect(recognitionSize({ width: 3000, height: 4000 })).toEqual({ width: 3000, height: 4000 });
    expect(recognitionSize({ width: 100, height: 50 })).toEqual({ width: 100, height: 50 });
  });

  it('scales a 48 megapixel photo to the pixel budget, in proportion', () => {
    const size = recognitionSize({ width: 8064, height: 6048 });
    expect(size.width * size.height).toBeLessThanOrEqual(MAX_OCR_PIXELS);
    expect(size.width / size.height).toBeCloseTo(8064 / 6048, 2);
  });

  it('holds a very long receipt to the side limit', () => {
    const size = recognitionSize({ width: 600, height: 30_000 });
    expect(size.height).toBeLessThanOrEqual(MAX_OCR_SIDE);
    expect(size.width).toBe(163);
  });

  it('refuses a picture with no pixels, in words', () => {
    expect(() => recognitionSize({ width: 0, height: 10 })).toThrow(s.emptyImage);
  });
});

it('uses the same options shape the tool passes', () => {
  expect(parseReceipt('TOTAL 1.00', auto).fields.total?.value).toBe('1.00');
});

it('warns before the run that a tilted photo can part prices from their words', () => {
  // Measured on a drawn receipt: square on and at 3 degrees every field read; at 5 degrees
  // the words at the start of each line were lost and the totals with them.
  expect(s.beforeYouStart).toMatch(/square on.*tilt/);
});

describe('review: the rounding rule only ever takes lines that were items', () => {
  // The bare rounding labels, written out here independently of the code's list.
  const BARE = [
    'ROUNDING',
    'Rounding',
    'ROUNDED',
    'Round off',
    'ROUND UP',
    'Round down',
    'Bill rounding',
    'Rounding adj.',
    'ROUNDING ADJUSTMENT',
    'Rounding amount',
    'ROUNDING AMT',
    'Rounding diff',
  ];
  const OTHERS = [
    'CASH ROUNDING',
    'TOTAL ROUNDED',
    'TOTAL ROUNDING',
    'ROUNDED TOTAL',
    'SUBTOTAL ROUNDED',
    'ROUNDING TAX',
    'Visa rounding',
    'Rounding savings',
    'ROUNDUP WEED KILLER',
    'Roundup',
    'ROUNDED SPOON',
    'Round up jar',
    'Rounding up donation',
  ];
  const DECORATIONS: [string, string][] = [
    ['', ''],
    ['+', ''],
    ['-', ''],
    ['$', ''],
    [':', ''],
    ['', ' +'],
    ['', ' -'],
    ['', ' $'],
    ['', ':'],
  ];
  const AMOUNTS = [1, 2, 5, 25, 50, 51, 100, 2000, 2497];
  const SIGNS: ((amount: string) => string)[] = [
    (a) => `-${a}`,
    (a) => `${a}-`,
    (a) => `+${a}`,
    (a) => `+$${a}`,
    (a) => a,
  ];

  it('is rounding exactly when the label is bare and the amount within the bound', () => {
    expect(MAX_ROUNDING_CENTS).toBe(50);
    let cells = 0;
    for (const word of [...BARE, ...OTHERS]) {
      for (const [before, after] of DECORATIONS) {
        for (const cents of AMOUNTS) {
          for (const sign of SIGNS) {
            const line = `${before}${word}${after} ${sign(formatCents(cents))}`;
            const role = roleOfLine(line);
            const plain = roleOfLine(line, { rounding: false });
            const expected = BARE.includes(word) && cents <= 50 ? 'rounding' : plain;
            expect({ line, role }).toEqual({ line, role: expected });
            // Only an item can turn into rounding.
            if (role === 'rounding') expect({ line, plain }).toEqual({ line, plain: 'item' });
            cells += 1;
          }
        }
      }
    }
    expect(cells).toBe(25 * 9 * 9 * 5);
  });

  it('gives the other labels the roles the classifier gives them', () => {
    const roles = OTHERS.map((word) => roleOfLine(`${word} 20.00`, { rounding: false }));
    expect(roles).toEqual([
      'tender',
      'total',
      'total',
      'total',
      'subtotal',
      'tax',
      'tender',
      'ignore',
      'item',
      'item',
      'item',
      'item',
      'item',
    ]);
  });
});
