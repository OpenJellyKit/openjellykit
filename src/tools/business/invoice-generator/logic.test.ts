import { describe, expect, it } from 'vitest';
import { DOCUMENT_KINDS, emptyDraft, emptyLine, type DocumentKind } from '@/engines/business-docs';
import { ToolError } from '@/lib/errors';
import {
  MAX_DRAFT_BYTES,
  buildDocument,
  draftSizeError,
  isoDate,
  sampleDraft,
  type DocumentInput,
} from './logic';

const sample = sampleDraft('2026-12-05');

function build(kind: DocumentKind, extra: Partial<DocumentInput> = {}) {
  return buildDocument(
    { kind, taxMode: 'exclusive', currency: 'USD', draft: sample, ...extra },
    'en-US',
  );
}

function row(view: ReturnType<typeof build>, label: string) {
  return view.totals.find((t) => t.label === label)?.value;
}

describe('invoice', () => {
  const view = build('invoice');

  it('totals the sample exactly: 8.25% of 2,059.00 is 169.8675, shown as 169.87', () => {
    expect(row(view, 'Subtotal')).toBe('$2,179.00');
    expect(row(view, 'Discounts')).toBe('-$120.00');
    expect(row(view, 'Total before tax')).toBe('$2,059.00');
    expect(row(view, 'Tax 8.25%')).toBe('$169.87');
    expect(row(view, 'Total')).toBe('$2,228.87');
    expect(view.totals.at(-1)).toEqual({ label: 'Total', value: '$2,228.87', strong: true });
  });

  it('lays out columns, rows and meta', () => {
    expect(view.title).toBe('Invoice');
    expect(view.columns.map((c) => c.label)).toEqual([
      'Description',
      'Qty',
      'Unit price',
      'Discount',
      'Tax',
      'Amount',
    ]);
    expect(view.rows[1]).toEqual([
      'Logo design, three concepts and two revisions',
      '1',
      '$1,200.00',
      '10%',
      '8.25%',
      '$1,080.00',
    ]);
    expect(view.meta.map((m) => m.label)).toEqual([
      'Invoice no.',
      'Date',
      'Your PO number',
      'Payment terms',
    ]);
    expect(view.parties.map((p) => p.label)).toEqual(['From', 'Bill to']);
    expect(view.acceptance).toBe(false);
  });

  it('shows a part payment and the balance due', () => {
    const paid = build('invoice', { draft: { ...sample, amountPaid: '1000' } });
    expect(row(paid, 'Amount paid')).toBe('-$1,000.00');
    expect(paid.totals.at(-1)).toEqual({ label: 'Balance due', value: '$1,228.87', strong: true });
  });

  it('takes tax out of inclusive prices and drops it with no tax', () => {
    const inclusive = build('invoice', { taxMode: 'inclusive' });
    expect(row(inclusive, 'Total')).toBe('$2,059.00');
    // 2,059 × 8.25 / 108.25 = 156.92…
    expect(row(inclusive, 'Includes tax 8.25%')).toBe('$156.92');
    const none = build('invoice', { taxMode: 'none' });
    expect(none.columns.map((c) => c.key)).not.toContain('tax');
    expect(none.totals.map((t) => t.label)).toEqual(['Subtotal', 'Discounts', 'Total']);
  });

  it('writes other currencies and locales', () => {
    const yen = build('invoice', { currency: 'jpy', taxMode: 'none' });
    expect(row(yen, 'Total')).toBe('¥2,059');
    const euro = buildDocument(
      { kind: 'invoice', taxMode: 'none', currency: 'EUR', draft: sample },
      'de-DE',
    );
    expect(euro.rows[2]![0]).toBe('Business cards, 500 per box');
    expect(euro.totals.at(-1)!.value).toBe('2.059,00 €');
  });
});

describe('each preset kind', () => {
  it('gives every kind its own title, number label and parties', () => {
    const titles = DOCUMENT_KINDS.map((kind) => build(kind).title);
    expect(new Set(titles).size).toBe(DOCUMENT_KINDS.length);
    expect(build('purchase-order').parties.map((p) => p.label)).toEqual([
      'Buyer',
      'Supplier',
      'Deliver to',
    ]);
  });

  it('proforma: valid-until, order reference, shipping and Incoterms', () => {
    const view = build('proforma', { draft: { ...sample, secondDate: '2027-01-05' } });
    expect(view.meta.map((m) => m.label)).toEqual([
      'Proforma no.',
      'Date',
      'Valid until',
      'Order no.',
      'Payment terms',
      'Incoterms',
      'Shipping method',
    ]);
    expect(view.parties.map((p) => p.label)).toEqual(['From', 'Buyer', 'Ship to']);
  });

  it('quote: acceptance block', () => {
    expect(build('quote').acceptance).toBe(true);
  });

  it('receipt: paid in full with the payment method, whatever was typed as paid', () => {
    const view = build('receipt', { draft: { ...sample, amountPaid: '5' } });
    expect(view.totals.at(-1)).toEqual({ label: 'Amount paid', value: '$2,228.87', strong: true });
    expect(view.meta.map((m) => m.label)).toContain('Payment method');
    expect(view.totals.map((t) => t.label)).not.toContain('Balance due');
  });

  it('credit note: total credit, reason, and a warning without the invoice number', () => {
    const view = build('credit-note', { draft: { ...sample, reference: '  ' } });
    expect(row(view, 'Total credit')).toBe('$2,228.87');
    expect(view.reason?.value).toBe(sample.reason);
    expect(view.warnings).toEqual(['A credit note should name the invoice it corrects.']);
    expect(build('credit-note').warnings).toEqual([]);
  });

  it('simple bill: no extra fields', () => {
    const view = build('bill', { taxMode: 'none' });
    expect(view.meta.map((m) => m.label)).toEqual(['Bill no.', 'Date']);
    expect(view.parties.map((p) => p.label)).toEqual(['From', 'Customer']);
  });

  it('purchase order: SKU column and delivery date', () => {
    const view = build('purchase-order', { draft: { ...sample, secondDate: '2027-01-10' } });
    expect(view.columns[1]!.label).toBe('SKU');
    expect(view.meta.map((m) => m.label)).toContain('Delivery date');
  });

  it('packing slip: no prices at all, total quantity, and junk prices are ignored', () => {
    const draft = {
      ...sample,
      lines: sample.lines.map((line) => ({ ...line, unitPrice: 'n/a' })),
    };
    const view = build('packing-slip', { draft, currency: '??' });
    expect(view.columns.map((c) => c.label)).toEqual(['Description', 'SKU', 'Qty']);
    expect(view.rows[2]).toEqual(['Business cards, 500 per box', 'PRT-BC500', '2']);
    expect(view.totals).toEqual([{ label: 'Total quantity', value: '4', strong: true }]);
  });
});

describe('edge cases', () => {
  it('an empty draft has no rows and a zero total', () => {
    const view = build('invoice', { draft: emptyDraft() });
    expect(view.rows).toEqual([]);
    expect(view.meta).toEqual([]);
    expect(row(view, 'Total')).toBe('$0.00');
  });

  it('keeps Unicode text as written and skips blank lines', () => {
    const draft = {
      ...emptyDraft(),
      from: 'Ōsaka Café 珈琲 ☕',
      lines: [
        emptyLine(),
        { ...emptyLine(), description: 'Crème brûlée × 12 🍮', quantity: '12', unitPrice: '3.5' },
      ],
    };
    const view = build('bill', { draft, taxMode: 'none' });
    expect(view.parties[0]!.value).toBe('Ōsaka Café 珈琲 ☕');
    expect(view.rows).toEqual([['Crème brûlée × 12 🍮', '12', '$3.50', '$42.00']]);
  });

  it('reports a bad number with the line the person sees', () => {
    const draft = {
      ...emptyDraft(),
      lines: [emptyLine(), emptyLine(), { ...emptyLine(), description: 'x', quantity: '1.2.3' }],
    };
    let error: unknown;
    try {
      build('invoice', { draft });
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(ToolError);
    expect((error as ToolError).message).toMatch(/^Quantity “1\.2\.3” is not a number/);
    expect((error as ToolError).detail).toBe('On line 3.');
  });

  it('handles the full 200 lines', () => {
    const draft = {
      ...emptyDraft(),
      lines: Array.from({ length: 200 }, (_, i) => ({
        ...emptyLine(),
        description: `Item ${i}`,
        unitPrice: '0.01',
      })),
    };
    const view = build('invoice', { draft, taxMode: 'none' });
    expect(view.rows).toHaveLength(200);
    expect(row(view, 'Total')).toBe('$2.00');
  });

  it('formats today as an ISO date', () => {
    expect(isoDate(new Date(2026, 0, 5))).toBe('2026-01-05');
  });

  it('refuses a draft file over a megabyte before reading it', () => {
    expect(draftSizeError(MAX_DRAFT_BYTES)).toBeNull();
    expect(draftSizeError(MAX_DRAFT_BYTES + 1)?.message).toBe(
      'This file is too large to be a saved draft. Drafts are a few kilobytes.',
    );
  });

  it('ignores an amount paid typed under the invoice once the kind has no such field', () => {
    const draft = { ...sample, amountPaid: 'abc' };
    expect(() => build('invoice', { draft })).toThrow(ToolError);
    for (const kind of ['quote', 'proforma', 'bill', 'credit-note', 'purchase-order'] as const) {
      expect(() => build(kind, { draft })).not.toThrow();
    }
  });
});
