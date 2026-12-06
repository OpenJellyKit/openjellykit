/**
 * Business-documents engine: the document model behind the invoice generator
 * and its presets (quote, receipt, credit note, purchase order, packing slip…),
 * and the totals maths, done in exact decimal arithmetic.
 *
 * See README.md in this folder.
 */
import { isBlankLine, type DraftFile } from './draft';
import { computeTotals, type Totals } from './totals';

export { DOCUMENT_KINDS, isDocumentKind, profileOf } from './kinds';
export type { DocumentKind, KindProfile } from './kinds';
export {
  MAX_LINES,
  computeTotals,
  currencyDigits,
  formatMoney,
  formatQuantity,
  formatUnitPrice,
  normalCurrency,
} from './totals';
export type { LineInput, LineTotals, TaxGroup, TaxMode, Totals, TotalsInput } from './totals';
export {
  MAX_FIELD_CHARS,
  emptyDraft,
  emptyLine,
  isBlankLine,
  parseDraft,
  serializeDraft,
} from './draft';
export type { DocumentDraft, DraftFile, LineDraft } from './draft';

/**
 * Totals of a draft as a document shows them: blank lines are left out
 * (keeping the numbers of the others for messages), and with `paidInFull`
 * (a receipt) the whole total is recorded as paid.
 */
export function draftTotals(
  file: DraftFile,
  paidInFull = false,
): {
  totals: Totals;
  /** Index into `file.draft.lines` of each entry of `totals.lines`. */
  lineIndexes: number[];
} {
  const lineIndexes: number[] = [];
  const lines = file.draft.lines.flatMap((line, index) => {
    if (isBlankLine(line)) return [];
    lineIndexes.push(index);
    return [{ ...line, lineNumber: index + 1 }];
  });
  const totals = computeTotals({
    currency: file.currency,
    taxMode: file.taxMode,
    lines,
    amountPaid: paidInFull ? '' : file.draft.amountPaid,
  });
  if (paidInFull) return { totals: { ...totals, paid: totals.total, balance: 0n }, lineIndexes };
  return { totals, lineIndexes };
}
