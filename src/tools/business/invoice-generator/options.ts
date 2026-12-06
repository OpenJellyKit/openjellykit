import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/*
 * The document's kind is a field so that each document route (quote, receipt,
 * credit note…) is a preset of this tool that only chooses where it starts.
 * The values are the engine's DocumentKind ids.
 */
export const fields = {
  kind: field.select(
    s.documentType,
    {
      invoice: s.kindInvoice,
      proforma: s.kindProforma,
      quote: s.kindQuote,
      receipt: s.kindReceipt,
      bill: s.kindBill,
      'credit-note': s.kindCreditNote,
      'purchase-order': s.kindPurchaseOrder,
      'packing-slip': s.kindPackingSlip,
    },
    'invoice',
  ),
  taxMode: field.select(
    s.prices,
    { exclusive: s.taxExclusive, inclusive: s.taxInclusive, none: s.taxNone },
    'exclusive',
    { when: (values) => values.kind !== 'packing-slip' },
  ),
  currency: field.text(s.currency, 'USD', {
    maxLength: 3,
    placeholder: s.currencyPlaceholder,
    help: s.currencyHelp,
    when: (values) => values.kind !== 'packing-slip',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
