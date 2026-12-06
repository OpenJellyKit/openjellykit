import {
  draftTotals,
  emptyDraft,
  emptyLine,
  formatMoney,
  formatQuantity,
  formatUnitPrice,
  profileOf,
  type DocumentDraft,
  type DocumentKind,
  type TaxMode,
} from '@/engines/business-docs';
import { ToolError } from '@/lib/errors';
import { s } from './strings';

/** A saved draft is a few kilobytes; anything near a megabyte is not one. */
export const MAX_DRAFT_BYTES = 1024 * 1024;

/** The reason a file is refused as a draft before it is read, or null. */
export function draftSizeError(bytes: number): ToolError | null {
  return bytes > MAX_DRAFT_BYTES ? new ToolError(s.draftTooLarge) : null;
}

export type Labelled = { label: string; value: string };

export type Column = {
  key: 'description' | 'sku' | 'quantity' | 'unitPrice' | 'discount' | 'tax' | 'amount';
  label: string;
  numeric: boolean;
};

export type TotalRow = Labelled & { strong?: boolean };

/** Everything the printed document shows, worded and formatted, in order. */
export type DocumentView = {
  kind: DocumentKind;
  title: string;
  /** Number, dates, references and terms, in the order they print. Blank ones are left out. */
  meta: Labelled[];
  /** From, to and ship-to blocks; values keep their line breaks. */
  parties: Labelled[];
  columns: Column[];
  /** One row per line that has something in it; cells follow `columns`. */
  rows: string[][];
  totals: TotalRow[];
  reason: Labelled | null;
  notes: Labelled | null;
  acceptance: boolean;
  /** Things worth fixing before sending; the document still renders. */
  warnings: string[];
};

export type DocumentInput = {
  kind: DocumentKind;
  taxMode: TaxMode;
  currency: string;
  draft: DocumentDraft;
};

function present(items: (Labelled | null | false)[]): Labelled[] {
  return items.filter((item): item is Labelled => Boolean(item && item.value.trim()));
}

/**
 * Lays out a document of the given kind from a draft: which parts show, in
 * what words, and every amount worked out exactly and written the local way.
 * Throws the engine's ToolError for a number it cannot read.
 */
export function buildDocument(input: DocumentInput, locale?: string): DocumentView {
  const { kind, draft } = input;
  const profile = profileOf(kind);
  const taxMode: TaxMode = profile.priced ? input.taxMode : 'none';
  // An unpriced document has no money in it, so prices and currency typed
  // under another kind cannot make it fail. Likewise an amount paid is read
  // only by a kind that shows the field for it.
  const { totals, lineIndexes } = draftTotals(
    profile.priced
      ? {
          kind,
          taxMode,
          currency: input.currency,
          draft: profile.partPayment ? draft : { ...draft, amountPaid: '' },
        }
      : {
          kind,
          taxMode,
          currency: 'XXX',
          draft: {
            ...draft,
            amountPaid: '',
            lines: draft.lines.map((line) => ({ ...line, unitPrice: '', discountPercent: '' })),
          },
        },
    profile.paidInFull,
  );
  const currency = totals.currency;
  const money = (minor: bigint) => formatMoney(minor, currency, locale);

  const meta = present([
    { label: s.numberLabel(kind), value: draft.number },
    { label: s.issueDateLabel(kind), value: draft.issueDate },
    profile.secondDate !== null && {
      label: s.secondDateLabel(profile.secondDate),
      value: draft.secondDate,
    },
    profile.reference !== null && {
      label: s.referenceLabel(profile.reference, kind),
      value: draft.reference,
    },
    profile.paymentMethod && { label: s.paymentMethod, value: draft.paymentMethod },
    profile.paymentTerms && { label: s.paymentTerms, value: draft.paymentTerms },
    profile.incoterms && { label: s.incoterms, value: draft.incoterms },
    profile.shippingMethod && { label: s.shippingMethod, value: draft.shippingMethod },
  ]);

  const parties = present([
    { label: s.fromLabel(kind), value: draft.from },
    { label: s.toLabel(kind), value: draft.to },
    profile.shipTo && { label: s.shipToLabel(kind), value: draft.shipTo },
  ]);

  const showDiscount = profile.priced && totals.anyDiscount;
  const showTax = profile.priced && taxMode !== 'none';
  const columns: Column[] = [
    { key: 'description', label: s.colDescription, numeric: false },
    ...(profile.sku ? [{ key: 'sku', label: s.colSku, numeric: false } as const] : []),
    { key: 'quantity', label: s.colQuantity, numeric: true },
    ...(profile.priced
      ? [{ key: 'unitPrice', label: s.colUnitPrice, numeric: true } as const]
      : []),
    ...(showDiscount ? [{ key: 'discount', label: s.colDiscount, numeric: true } as const] : []),
    ...(showTax ? [{ key: 'tax', label: s.colTax, numeric: true } as const] : []),
    ...(profile.priced ? [{ key: 'amount', label: s.colAmount, numeric: true } as const] : []),
  ];

  const rows = totals.lines.map((line, i) => {
    const source = draft.lines[lineIndexes[i]!]!;
    const cells: Record<Column['key'], string> = {
      description: source.description.trim(),
      sku: source.sku.trim(),
      quantity: formatQuantity(line.quantity, locale),
      unitPrice: profile.priced ? formatUnitPrice(line.unitPrice, currency, locale) : '',
      discount:
        line.discountPercent === '0' ? '' : s.percent(formatQuantity(line.discountPercent, locale)),
      tax: s.percent(formatQuantity(line.taxPercent, locale)),
      amount: profile.priced ? money(line.amount) : '',
    };
    return columns.map((column) => cells[column.key]);
  });

  const totalRows: TotalRow[] = [];
  if (!profile.priced) {
    totalRows.push({
      label: s.totalQuantity,
      value: formatQuantity(totals.totalQuantity, locale),
      strong: true,
    });
  } else {
    const rate = (value: string) => formatQuantity(value, locale);
    if (totals.anyDiscount) {
      totalRows.push({ label: s.subtotal, value: money(totals.subtotal) });
      totalRows.push({ label: s.discounts, value: money(-totals.discount) });
    }
    if (taxMode === 'exclusive') {
      totalRows.push({ label: s.totalBeforeTax, value: money(totals.net) });
      for (const group of totals.taxes) {
        totalRows.push({ label: s.taxAt(rate(group.rate)), value: money(group.tax) });
      }
    }
    const settled = profile.paidInFull || (profile.partPayment && totals.paid !== 0n);
    totalRows.push({ label: s.total(kind), value: money(totals.total), strong: !settled });
    if (taxMode === 'inclusive') {
      for (const group of totals.taxes) {
        totalRows.push({ label: s.includesTaxAt(rate(group.rate)), value: money(group.tax) });
      }
    }
    if (profile.paidInFull) {
      totalRows.push({ label: s.amountPaid, value: money(totals.paid), strong: true });
    } else if (settled) {
      totalRows.push({ label: s.amountPaid, value: money(-totals.paid) });
      totalRows.push({ label: s.balanceDue, value: money(totals.balance), strong: true });
    }
  }

  const warnings: string[] = [];
  if (profile.referenceRequired && !draft.reference.trim()) warnings.push(s.needsReference);

  return {
    kind,
    title: s.title(kind),
    meta,
    parties,
    columns,
    rows,
    totals: totalRows,
    reason: profile.reason && draft.reason.trim() ? { label: s.reason, value: draft.reason } : null,
    notes: draft.notes.trim() ? { label: s.notes, value: draft.notes } : null,
    acceptance: profile.acceptance,
    warnings,
  };
}

/** A filled-in example for a fictional business, with every field any kind uses. */
export function sampleDraft(today: string): DocumentDraft {
  return {
    ...emptyDraft(),
    number: s.sampleNumber,
    issueDate: today,
    secondDate: '',
    reference: s.sampleReference,
    from: s.sampleFrom,
    to: s.sampleTo,
    shipTo: s.sampleShipTo,
    paymentMethod: s.samplePaymentMethod,
    paymentTerms: s.samplePaymentTerms,
    incoterms: s.sampleIncoterms,
    shippingMethod: s.sampleShippingMethod,
    reason: s.sampleReason,
    notes: s.sampleNotes,
    lines: [
      {
        ...emptyLine(),
        description: s.sampleLine1,
        sku: s.sampleSku1,
        unitPrice: '850',
        taxPercent: '8.25',
      },
      {
        ...emptyLine(),
        description: s.sampleLine2,
        sku: s.sampleSku2,
        unitPrice: '1200',
        discountPercent: '10',
        taxPercent: '8.25',
      },
      {
        ...emptyLine(),
        description: s.sampleLine3,
        sku: s.sampleSku3,
        quantity: '2',
        unitPrice: '64.50',
        taxPercent: '8.25',
      },
    ],
  };
}

/** Today's date as YYYY-MM-DD in the person's own time zone. */
export function isoDate(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
