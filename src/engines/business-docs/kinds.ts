/** Every document this engine models. The ids are stable: tools and saved drafts store them. */
export const DOCUMENT_KINDS = [
  'invoice',
  'proforma',
  'quote',
  'receipt',
  'bill',
  'credit-note',
  'purchase-order',
  'packing-slip',
] as const;

export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

/**
 * Which parts a kind of document has. A tool decides the wording; this says
 * only what is there.
 */
export type KindProfile = {
  /** Lines carry prices and the document has totals. False for a packing slip. */
  priced: boolean;
  /** The second date, and what it means. */
  secondDate: 'due' | 'valid-until' | 'delivery' | null;
  /** An earlier document this one points at. */
  reference: 'invoice' | 'order' | 'purchase-order' | null;
  /** The reference is essential (a credit note must name the invoice it corrects). */
  referenceRequired: boolean;
  /** A separate delivery address. */
  shipTo: boolean;
  /** How the goods travel (carrier, service). */
  shippingMethod: boolean;
  /** The Incoterms rule that splits delivery costs and risk ("FOB Shanghai"). */
  incoterms: boolean;
  /** How the money was or will be paid. */
  paymentMethod: boolean;
  /** Payment terms ("Net 30"). */
  paymentTerms: boolean;
  /** Why the document was issued (a credit note's reason). */
  reason: boolean;
  /** A column for the stock-keeping unit of each line. */
  sku: boolean;
  /** A signature block for the customer to accept. */
  acceptance: boolean;
  /** The whole total is shown as paid. */
  paidInFull: boolean;
  /** Part payments can be recorded, leaving a balance due. */
  partPayment: boolean;
};

const BASE: KindProfile = {
  priced: true,
  secondDate: null,
  reference: null,
  referenceRequired: false,
  shipTo: false,
  shippingMethod: false,
  incoterms: false,
  paymentMethod: false,
  paymentTerms: false,
  reason: false,
  sku: false,
  acceptance: false,
  paidInFull: false,
  partPayment: false,
};

const PROFILES: Record<DocumentKind, KindProfile> = {
  invoice: {
    ...BASE,
    secondDate: 'due',
    reference: 'purchase-order',
    paymentTerms: true,
    partPayment: true,
  },
  proforma: {
    ...BASE,
    secondDate: 'valid-until',
    reference: 'order',
    shipTo: true,
    shippingMethod: true,
    incoterms: true,
    paymentTerms: true,
  },
  quote: { ...BASE, secondDate: 'valid-until', acceptance: true, paymentTerms: true },
  receipt: { ...BASE, reference: 'invoice', paymentMethod: true, paidInFull: true },
  bill: { ...BASE },
  'credit-note': { ...BASE, reference: 'invoice', referenceRequired: true, reason: true },
  'purchase-order': {
    ...BASE,
    secondDate: 'delivery',
    shipTo: true,
    shippingMethod: true,
    incoterms: true,
    paymentTerms: true,
    sku: true,
  },
  'packing-slip': {
    ...BASE,
    priced: false,
    reference: 'order',
    shipTo: true,
    shippingMethod: true,
    sku: true,
  },
};

export function profileOf(kind: DocumentKind): KindProfile {
  return PROFILES[kind];
}

export function isDocumentKind(value: unknown): value is DocumentKind {
  return typeof value === 'string' && (DOCUMENT_KINDS as readonly string[]).includes(value);
}
