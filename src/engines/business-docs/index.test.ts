import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  DOCUMENT_KINDS,
  MAX_LINES,
  computeTotals,
  currencyDigits,
  draftTotals,
  emptyDraft,
  emptyLine,
  formatMoney,
  formatQuantity,
  formatUnitPrice,
  isBlankLine,
  parseDraft,
  profileOf,
  serializeDraft,
  type LineInput,
} from './index';

function line(
  quantity: string,
  unitPrice: string,
  taxPercent = '',
  discountPercent = '',
): LineInput {
  return { quantity, unitPrice, taxPercent, discountPercent };
}

function errorOf(run: () => unknown): ToolError {
  try {
    run();
  } catch (error) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

describe('computeTotals, tax exclusive', () => {
  const totals = computeTotals({
    currency: 'USD',
    taxMode: 'exclusive',
    lines: [line('3', '19.99', '20'), line('2.5', '40', '20', '10'), line('1', '12.50', '5')],
  });

  it('works out every line to the cent', () => {
    expect(totals.lines.map((l) => [l.gross, l.discount, l.amount])).toEqual([
      [5997n, 0n, 5997n],
      [10000n, 1000n, 9000n],
      [1250n, 0n, 1250n],
    ]);
  });

  it('taxes each rate once, on the sum of its lines, rounding half away from zero', () => {
    // 5% of 12.50 is 0.625 -> 0.63; 20% of 149.97 is 29.994 -> 29.99.
    expect(totals.taxes).toEqual([
      { rate: '5', base: 1250n, tax: 63n },
      { rate: '20', base: 14997n, tax: 2999n },
    ]);
    expect(totals.subtotal).toBe(17247n);
    expect(totals.discount).toBe(1000n);
    expect(totals.net).toBe(16247n);
    expect(totals.tax).toBe(3062n);
    expect(totals.total).toBe(19309n);
    expect(totals.anyDiscount).toBe(true);
    expect(totals.totalQuantity).toBe('6.5');
  });

  it('records a part payment and the balance left', () => {
    const paid = computeTotals({
      currency: 'USD',
      taxMode: 'exclusive',
      lines: [line('1', '193.09')],
      amountPaid: '100',
    });
    expect(paid.paid).toBe(10000n);
    expect(paid.balance).toBe(9309n);
  });
});

describe('computeTotals, tax inclusive', () => {
  it('takes the tax out of the price: amount × rate / (100 + rate)', () => {
    const totals = computeTotals({
      currency: 'GBP',
      taxMode: 'inclusive',
      lines: [line('1', '120', '20'), line('1', '10', '7.5')],
    });
    // 10 × 7.5 / 107.5 = 0.6976… -> 0.70.
    expect(totals.taxes).toEqual([
      { rate: '7.5', base: 930n, tax: 70n },
      { rate: '20', base: 10000n, tax: 2000n },
    ]);
    expect(totals.total).toBe(13000n);
    expect(totals.net).toBe(13000n);
    expect(totals.tax).toBe(2070n);
  });

  it('ignores tax rates entirely when the mode is none', () => {
    const totals = computeTotals({
      currency: 'USD',
      taxMode: 'none',
      lines: [line('2', '5', 'not even a number')],
    });
    expect(totals.taxes).toEqual([]);
    expect(totals.total).toBe(1000n);
  });
});

describe('computeTotals, exact decimals and rounding', () => {
  it('adds 0.1 and 0.2 to exactly 0.30', () => {
    const totals = computeTotals({
      currency: 'USD',
      taxMode: 'none',
      lines: [line('1', '0.1'), line('1', '0.2')],
    });
    expect(totals.total).toBe(30n);
  });

  it('rounds a half cent away from zero, both ways', () => {
    const totals = computeTotals({
      currency: 'USD',
      taxMode: 'none',
      lines: [line('1', '0.005'), line('-1', '0.005'), line('1', '0.0049')],
    });
    expect(totals.lines.map((l) => l.amount)).toEqual([1n, -1n, 0n]);
  });

  it('uses the minor unit of each currency', () => {
    expect(currencyDigits('USD')).toBe(2);
    expect(currencyDigits('jpy')).toBe(0);
    expect(currencyDigits('KWD')).toBe(3);
    const yen = computeTotals({ currency: 'JPY', taxMode: 'none', lines: [line('3', '333.5')] });
    expect(yen.total).toBe(1001n);
    const dinar = computeTotals({ currency: 'KWD', taxMode: 'none', lines: [line('1', '1.2345')] });
    expect(dinar.total).toBe(1235n);
  });

  it('handles zero and negative quantities, as on a return or credit', () => {
    const totals = computeTotals({
      currency: 'EUR',
      taxMode: 'exclusive',
      lines: [line('0', '99', '20'), line('-2', '15', '20')],
    });
    expect(totals.lines.map((l) => l.amount)).toEqual([0n, -3000n]);
    expect(totals.tax).toBe(-600n);
    expect(totals.total).toBe(-3600n);
  });

  it('applies a 100% discount and a 0% tax rate', () => {
    const totals = computeTotals({
      currency: 'USD',
      taxMode: 'exclusive',
      lines: [line('1', '50', '0', '100')],
    });
    expect(totals.total).toBe(0n);
    expect(totals.taxes).toEqual([{ rate: '0', base: 0n, tax: 0n }]);
  });

  it('reads typed numbers: comma decimals, typographic minus, spaces, blanks', () => {
    const totals = computeTotals({
      currency: 'USD',
      taxMode: 'exclusive',
      lines: [line(' 1 000 ', '0,5', ''), line('−1', '2.', '', ' ')],
    });
    expect(totals.lines.map((l) => l.quantity)).toEqual(['1000', '-1']);
    expect(totals.total).toBe(50000n - 200n);
  });

  it('keeps 200 lines of a cent exact, and line amounts always sum to the net', () => {
    const lines = Array.from({ length: MAX_LINES }, (_, i) =>
      line(String((i % 7) + 0.5), `0.0${i % 10}`, String(i % 3 === 0 ? 20 : 5), String(i % 4)),
    );
    const totals = computeTotals({ currency: 'USD', taxMode: 'exclusive', lines });
    const sum = totals.lines.reduce((acc, l) => acc + l.amount, 0n);
    expect(sum).toBe(totals.net);
    expect(totals.taxes.reduce((acc, t) => acc + t.base, 0n)).toBe(totals.net);
    expect(totals.total).toBe(totals.net + totals.tax);
  });
});

describe('computeTotals, errors a person sees', () => {
  it('refuses thousands separators and words, naming the line', () => {
    const error = errorOf(() =>
      computeTotals({
        currency: 'USD',
        taxMode: 'none',
        lines: [line('1', '5'), line('1', '1,234.50')],
      }),
    );
    expect(error.message).toBe(
      'Unit price “1,234.50” is not a number. Use digits with a dot or a comma for decimals, and no thousands separators.',
    );
    expect(error.detail).toBe('On line 2.');
    expect(
      errorOf(() => computeTotals({ currency: 'USD', taxMode: 'none', lines: [line('two', '5')] }))
        .message,
    ).toMatch(/^Quantity “two” is not a number/);
  });

  it('refuses out-of-range percentages and negative discounts', () => {
    const run = (l: LineInput) =>
      computeTotals({ currency: 'USD', taxMode: 'exclusive', lines: [l] });
    expect(errorOf(() => run(line('1', '1', '', '101'))).message).toBe(
      'Discount cannot be more than 100%.',
    );
    expect(errorOf(() => run(line('1', '1', '', '-5'))).message).toBe(
      'Discount cannot be negative.',
    );
    expect(errorOf(() => run(line('1', '1', '100.5'))).message).toBe(
      'Tax rate cannot be more than 100%.',
    );
    expect(errorOf(() => run(line('1', '1', '7.12345'))).message).toBe(
      'Tax rate has more than 4 decimal places.',
    );
    expect(errorOf(() => run(line('1', '1234567890'))).message).toBe(
      'Unit price is too long a number.',
    );
  });

  it('refuses a bad currency code', () => {
    expect(
      errorOf(() => computeTotals({ currency: 'US', taxMode: 'none', lines: [] })).message,
    ).toBe('“US” is not a currency code. Use three letters, such as USD, EUR or JPY.');
    expect(errorOf(() => formatMoney(1n, '€')).message).toMatch(/not a currency code/);
  });

  it('refuses totals of a trillion or more, and too many lines', () => {
    expect(
      errorOf(() =>
        computeTotals({
          currency: 'USD',
          taxMode: 'none',
          lines: [line('999999999', '999999999')],
        }),
      ).message,
    ).toBe('These amounts are too large to add up exactly. Keep totals under a trillion.');
    const many = Array.from({ length: MAX_LINES + 1 }, () => line('1', '1'));
    expect(
      errorOf(() => computeTotals({ currency: 'USD', taxMode: 'none', lines: many })).message,
    ).toBe('A document can have up to 200 lines.');
  });

  it('refuses a negative amount paid', () => {
    expect(
      errorOf(() =>
        computeTotals({ currency: 'USD', taxMode: 'none', lines: [], amountPaid: '-1' }),
      ).message,
    ).toBe('Amount paid cannot be negative.');
  });
});

describe('formatting', () => {
  it('writes money the local way, exactly', () => {
    expect(formatMoney(123456n, 'USD', 'en-US')).toBe('$1,234.56');
    expect(formatMoney(-500n, 'usd', 'en-US')).toBe('-$5.00');
    expect(formatMoney(1001n, 'JPY', 'en-US')).toBe('¥1,001');
    expect(formatMoney(99999999999999n, 'USD', 'en-US')).toBe('$999,999,999,999.99');
    expect(formatMoney(123456n, 'EUR', 'de-DE')).toBe('1.234,56 €');
  });

  it('keeps the extra decimals of a unit price, and never fewer than the currency', () => {
    expect(formatUnitPrice('0.125', 'USD', 'en-US')).toBe('$0.125');
    expect(formatUnitPrice('3', 'USD', 'en-US')).toBe('$3.00');
    expect(formatQuantity('1250.5', 'en-US')).toBe('1,250.5');
  });
});

describe('profiles', () => {
  it('describes every kind, and only the packing slip is unpriced', () => {
    expect(DOCUMENT_KINDS.filter((kind) => !profileOf(kind).priced)).toEqual(['packing-slip']);
    expect(profileOf('credit-note').referenceRequired).toBe(true);
    expect(profileOf('receipt').paidInFull).toBe(true);
    expect(profileOf('quote').acceptance).toBe(true);
  });
});

describe('drafts', () => {
  it('leaves blank lines out of the totals but keeps the line numbers', () => {
    const draft = emptyDraft();
    draft.lines = [emptyLine(), { ...emptyLine(), description: 'Work', unitPrice: 'ten' }];
    expect(isBlankLine(draft.lines[0]!)).toBe(true);
    const error = errorOf(() =>
      draftTotals({ kind: 'invoice', taxMode: 'none', currency: 'USD', draft }),
    );
    expect(error.detail).toBe('On line 2.');
  });

  it('records a receipt as paid in full', () => {
    const draft = emptyDraft();
    draft.amountPaid = '3';
    draft.lines = [{ ...emptyLine(), description: 'Lesson', unitPrice: '45' }];
    const { totals, lineIndexes } = draftTotals(
      { kind: 'receipt', taxMode: 'none', currency: 'USD', draft },
      true,
    );
    expect(totals.paid).toBe(4500n);
    expect(totals.balance).toBe(0n);
    expect(lineIndexes).toEqual([0]);
  });

  it('round-trips through a saved file, Unicode included', () => {
    const draft = emptyDraft();
    draft.from = 'Café Ünal · 東京 🍣';
    draft.lines = [{ ...emptyLine(), description: 'Naïve façade ✓', unitPrice: '12.5' }];
    const file = { kind: 'quote' as const, taxMode: 'inclusive' as const, currency: 'EUR', draft };
    expect(parseDraft(serializeDraft(file))).toEqual(file);
  });

  it('takes only known fields, so __proto__ and extras do nothing', () => {
    const hostile =
      '{"format":"business-document-draft","version":1,"kind":"invoice","taxMode":"none","currency":"USD",' +
      '"draft":{"__proto__":{"polluted":true},"notes":"hi","extra":"x","lines":[{"__proto__":{"a":1},"description":"d"}]}}';
    const file = parseDraft(hostile);
    expect(file.draft.notes).toBe('hi');
    expect(Object.keys(file.draft)).not.toContain('extra');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(file.draft.lines[0]!.description).toBe('d');
  });

  it('refuses what is not a draft, a newer draft and oversized fields', () => {
    expect(errorOf(() => parseDraft('not json')).message).toBe(
      'This file is not a saved document draft.',
    );
    expect(errorOf(() => parseDraft('{"format":"other"}')).message).toBe(
      'This file is not a saved document draft.',
    );
    const base = {
      format: 'business-document-draft',
      kind: 'invoice',
      taxMode: 'none',
      currency: 'USD',
    };
    expect(
      errorOf(() => parseDraft(JSON.stringify({ ...base, version: 9, draft: { lines: [] } })))
        .message,
    ).toBe('This draft was saved by a newer version of this tool.');
    expect(
      errorOf(() =>
        parseDraft(
          JSON.stringify({ ...base, version: 1, draft: { notes: 'x'.repeat(5001), lines: [] } }),
        ),
      ).message,
    ).toBe('The draft’s “notes” is longer than 5000 characters.');
    expect(
      errorOf(() =>
        parseDraft(JSON.stringify({ ...base, version: 1, draft: { notes: 5, lines: [] } })),
      ).message,
    ).toBe('This file is not a saved document draft.');
    expect(
      errorOf(() =>
        parseDraft(JSON.stringify({ ...base, kind: 'memo', version: 1, draft: { lines: [] } })),
      ).message,
    ).toBe('This file is not a saved document draft.');
  });

  it('gives an empty draft one line to start from', () => {
    const file = parseDraft(
      JSON.stringify({
        format: 'business-document-draft',
        version: 1,
        kind: 'bill',
        taxMode: 'none',
        currency: 'USD',
        draft: { lines: [] },
      }),
    );
    expect(file.draft.lines).toHaveLength(1);
  });
});

describe('reviewer probes', () => {
  it('rounds inclusive tax per rate and keeps base + tax equal to the amount', () => {
    const t = computeTotals({
      currency: 'EUR',
      taxMode: 'inclusive',
      lines: [line('3', '0.99', '19'), line('1', '10', '7'), line('-1', '0.99', '19')],
    });
    // 1.98 × 19/119 = 0.3161… -> 0.32; 10 × 7/107 = 0.6542… -> 0.65
    expect(t.taxes.map((g) => [g.rate, g.base, g.tax])).toEqual([
      ['7', 935n, 65n],
      ['19', 166n, 32n],
    ]);
    expect(t.total).toBe(1198n);
  });

  it('rejects hostile number text', () => {
    for (const bad of ['1e5', '0x10', '--1', '1.2.3', '١٢', 'Infinity', 'NaN', '.', '-']) {
      expect(() =>
        computeTotals({ currency: 'USD', taxMode: 'none', lines: [line(bad, '1')] }),
      ).toThrow(ToolError);
    }
  });

  it('writes a huge total quantity exactly', () => {
    expect(formatQuantity('1999999999.999998', 'en-US')).toBe('1,999,999,999.999998');
    expect(formatQuantity('199999999999.999999', 'en-US')).toBe('199,999,999,999.999999');
  });

  it('rounds zero-decimal currencies to their own unit', () => {
    expect(currencyDigits('kwd')).toBe(3);
    const t = computeTotals({
      currency: 'JPY',
      taxMode: 'exclusive',
      lines: [line('1', '99.5', '10')],
    });
    expect([t.net, t.tax, t.total]).toEqual([100n, 10n, 110n]);
  });
});
