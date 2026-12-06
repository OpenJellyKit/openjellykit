import { defineStrings } from '@/lib/strings';

type Kind =
  | 'invoice'
  | 'proforma'
  | 'quote'
  | 'receipt'
  | 'bill'
  | 'credit-note'
  | 'purchase-order'
  | 'packing-slip';

export const s = defineStrings('business/invoice-generator', {
  // Options
  documentType: 'Document',
  kindInvoice: 'Invoice',
  kindProforma: 'Proforma invoice',
  kindQuote: 'Quote',
  kindReceipt: 'Receipt',
  kindBill: 'Bill',
  kindCreditNote: 'Credit note',
  kindPurchaseOrder: 'Purchase order',
  kindPackingSlip: 'Packing slip',
  prices: 'Prices',
  taxExclusive: 'Before tax',
  taxInclusive: 'Including tax',
  taxNone: 'No tax',
  currency: 'Currency',
  currencyPlaceholder: 'USD',
  currencyHelp: 'Three-letter code: USD, EUR, GBP, JPY, INR…',

  // Document titles, as printed
  title: (kind: Kind) =>
    ({
      invoice: 'Invoice',
      proforma: 'Proforma invoice',
      quote: 'Quote',
      receipt: 'Receipt',
      bill: 'Bill',
      'credit-note': 'Credit note',
      'purchase-order': 'Purchase order',
      'packing-slip': 'Packing slip',
    })[kind],
  numberLabel: (kind: Kind) =>
    ({
      invoice: 'Invoice no.',
      proforma: 'Proforma no.',
      quote: 'Quote no.',
      receipt: 'Receipt no.',
      bill: 'Bill no.',
      'credit-note': 'Credit note no.',
      'purchase-order': 'PO number',
      'packing-slip': 'Packing slip no.',
    })[kind],
  issueDateLabel: (kind: Kind) =>
    kind === 'receipt' ? 'Date paid' : kind === 'packing-slip' ? 'Ship date' : 'Date',
  secondDateLabel: (meaning: 'due' | 'valid-until' | 'delivery') =>
    ({ due: 'Due date', 'valid-until': 'Valid until', delivery: 'Delivery date' })[meaning],
  referenceLabel: (reference: 'invoice' | 'order' | 'purchase-order', kind: Kind) =>
    reference === 'purchase-order'
      ? 'Your PO number'
      : reference === 'order'
        ? 'Order no.'
        : kind === 'credit-note'
          ? 'Original invoice no.'
          : 'For invoice no.',
  fromLabel: (kind: Kind) =>
    kind === 'purchase-order' ? 'Buyer' : kind === 'packing-slip' ? 'Ship from' : 'From',
  toLabel: (kind: Kind) =>
    ({
      invoice: 'Bill to',
      proforma: 'Buyer',
      quote: 'Prepared for',
      receipt: 'Received from',
      bill: 'Customer',
      'credit-note': 'Credit to',
      'purchase-order': 'Supplier',
      'packing-slip': 'Sold to',
    })[kind],
  shipToLabel: (kind: Kind) => (kind === 'purchase-order' ? 'Deliver to' : 'Ship to'),
  paymentTerms: 'Payment terms',
  paymentMethod: 'Payment method',
  incoterms: 'Incoterms',
  shippingMethod: 'Shipping method',
  reason: 'Reason',
  notes: 'Notes',
  amountPaidField: 'Amount already paid',

  // Columns
  colDescription: 'Description',
  colSku: 'SKU',
  colQuantity: 'Qty',
  colUnitPrice: 'Unit price',
  colDiscount: 'Discount',
  colTax: 'Tax',
  colAmount: 'Amount',
  percent: (value: string) => `${value}%`,

  // Totals
  subtotal: 'Subtotal',
  discounts: 'Discounts',
  totalBeforeTax: 'Total before tax',
  taxAt: (rate: string) => `Tax ${rate}%`,
  includesTaxAt: (rate: string) => `Includes tax ${rate}%`,
  total: (kind: Kind) => (kind === 'credit-note' ? 'Total credit' : 'Total'),
  amountPaid: 'Amount paid',
  balanceDue: 'Balance due',
  totalQuantity: 'Total quantity',
  acceptedBy: 'Accepted by',
  signature: 'Signature',
  signedDate: 'Date',
  acceptanceNote: 'Sign below to accept this quote on the terms shown.',

  // Editor
  details: 'Details',
  parties: 'Parties',
  items: 'Items',
  more: 'Terms and notes',
  lineLegend: (n: number) => `Line ${n}`,
  description: 'Description',
  sku: 'SKU',
  quantity: 'Quantity',
  unitPrice: 'Unit price',
  discountPercent: 'Discount',
  taxPercent: 'Tax rate',
  percentSuffix: '%',
  addLine: 'Add line',
  removeLine: (n: number) => `Remove line ${n}`,
  linesFull: (max: number) => `A document can have up to ${max} lines.`,
  numberHint: 'Use a dot or a comma for decimals, without thousands separators.',
  datePlaceholder: 'e.g. 2026-12-05',
  needsReference: 'A credit note should name the invoice it corrects.',

  // Actions
  loadSample: 'Load a sample',
  clear: 'Clear the document',
  print: 'Print or save as PDF',
  // The result bar under the preview. Its name tells it apart from the preview pane.
  resultBar: 'Print the document',
  readyToPrint: (title: string) => `${title} ready to print`,
  printHint:
    'Opens your browser’s print dialog. Choose “Save as PDF” (or “Microsoft Print to PDF”) as the printer to keep a PDF.',
  saveDraft: 'Save draft',
  openDraft: 'Open a saved draft',
  draftHint: 'Nothing is kept by this page. Save a draft file to carry on later.',
  draftFilename: (kind: Kind) => `${kind}-draft.json`,
  draftOpened: 'Draft opened.',
  draftTooLarge: 'This file is too large to be a saved draft. Drafts are a few kilobytes.',

  // Preview
  preview: 'Preview',
  previewLabel: 'Document preview',
  tableLabel: 'Items on the document',
  nothingYet: 'Add an item to see the document',
  nothingYetHint: 'Fill in the details and items on the left; the preview updates as you type.',

  // Sample (fictional business)
  sampleNumber: 'INV-2026-014',
  sampleReference: 'PO-7731',
  sampleFrom:
    'Fernhill Design Studio\n22 Larch Street, Suite 4\nPortland, OR 97205\nbilling@fernhill.example',
  sampleTo: 'Brightwater Bakery Co.\nAttn: Accounts Payable\n310 Mill Road\nSpokane, WA 99201',
  sampleShipTo: 'Brightwater Bakery Co.\nLoading dock B\n318 Mill Road\nSpokane, WA 99201',
  samplePaymentTerms: 'Net 30',
  samplePaymentMethod: 'Bank transfer',
  sampleIncoterms: 'DAP Spokane',
  sampleShippingMethod: 'Ground freight, 2 cartons',
  sampleReason: 'Returned one box of business cards (misprint).',
  sampleNotes: 'Thank you for your business. Please quote the invoice number with your payment.',
  sampleLine1: 'Brand identity workshop (half day)',
  sampleLine2: 'Logo design, three concepts and two revisions',
  sampleLine3: 'Business cards, 500 per box',
  sampleSku1: 'SRV-WKSHP',
  sampleSku2: 'SRV-LOGO',
  sampleSku3: 'PRT-BC500',
});
