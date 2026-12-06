import type { FieldFill, FormField, FormFieldValue, PdfForm } from '@/engines/pdf-form';
import { formatPageList } from '@/engines/pdf-inspect';
import { withSuffix } from '@/lib/files';
import { s } from './strings';

/** Values by field name. A Map, so a field called "__proto__" is an ordinary key. */
export type Edits = ReadonlyMap<string, FormFieldValue>;

const FILLABLE = new Set(['text', 'checkbox', 'radio', 'dropdown', 'list']);

/** The fields a person can fill in here: not buttons or signatures. */
export function fillableFields(form: PdfForm): FormField[] {
  return form.fields.filter((field) => FILLABLE.has(field.kind));
}

/** Each fillable field's current value, as the form was opened. */
export function startingEdits(form: PdfForm): Map<string, FormFieldValue> {
  return new Map(fillableFields(form).map((field) => [field.name, field.value]));
}

function sameValue(a: FormFieldValue | undefined, b: FormFieldValue | undefined): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => item === b[index]);
  }
  // An empty text field reads back as '', and clearing a choice gives null.
  return (a ?? '') === (b ?? '');
}

/** The fills to write: only fields whose value changed, and never a read-only one. */
export function changedFills(form: PdfForm, edits: Edits): FieldFill[] {
  const fills: FieldFill[] = [];
  for (const field of fillableFields(form)) {
    if (field.flags.includes('readOnly') || !edits.has(field.name)) continue;
    const value = edits.get(field.name) ?? null;
    if (!sameValue(field.value, value)) fills.push({ name: field.name, value });
  }
  return fills;
}

/** Why a value cannot be saved, or null. */
export function valueProblem(field: FormField, value: FormFieldValue | undefined): string | null {
  if (field.kind === 'text' && typeof value === 'string' && field.maxLength !== null) {
    // Counted in UTF-16 units, as readers and the engine count.
    if (value.length > field.maxLength) return s.tooLong(field.maxLength);
  }
  return null;
}

/** True when any value cannot be saved. */
export function hasProblems(form: PdfForm, edits: Edits): boolean {
  return fillableFields(form).some((field) => valueProblem(field, edits.get(field.name)) !== null);
}

function isEmpty(value: FormFieldValue | undefined): boolean {
  return (
    value === undefined ||
    value === null ||
    value === false ||
    (typeof value === 'string' && value.trim() === '') ||
    (Array.isArray(value) && value.length === 0)
  );
}

/** How many required fields are still empty. */
export function emptyRequired(form: PdfForm, edits: Edits): number {
  return fillableFields(form).filter(
    (field) => field.flags.includes('required') && isEmpty(edits.get(field.name)),
  ).length;
}

/** The label a person reads: the field's description when it has one, else its name. */
export function fieldLabel(field: FormField): string {
  const base = field.tooltip?.trim() || field.name;
  return field.flags.includes('required') ? s.required(base) : base;
}

/** Where the field is, and its name when the label is its description. */
export function fieldHint(field: FormField): string {
  if (field.pages.length === 0) return s.noPage;
  const pages = formatPageList(field.pages);
  return field.tooltip?.trim() ? s.pageAndName(pages, field.name) : s.pageHint(pages);
}

/** "Tax form.pdf" -> "Tax form-filled.pdf", or "-flattened" when flattened. */
export function filledName(pdfName: string, flatten: boolean): string {
  const name = /\.pdf$/i.test(pdfName) ? pdfName : `${pdfName || 'form'}.pdf`;
  return withSuffix(name, flatten ? s.suffixFlattened : s.suffixFilled);
}
