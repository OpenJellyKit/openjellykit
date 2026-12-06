/**
 * The interactive form (AcroForm) of a PDF: read every field with its kind,
 * value, choices, flags and pages, and fill fields in, optionally flattening
 * them into the page. pdf-lib loads lazily and parses on the calling thread,
 * so call these from a worker. See README.md.
 */
import type * as PdfLibModule from 'pdf-lib';
import type { PDFDocument, PDFField, PDFFont, PDFObject, PDFRef } from 'pdf-lib';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { s } from './strings';

export type FormFieldKind =
  'text' | 'checkbox' | 'radio' | 'dropdown' | 'list' | 'button' | 'signature';

/** The field flags of the PDF specification, by the name it gives them. */
export type FormFlag =
  | 'readOnly'
  | 'required'
  | 'noExport'
  | 'multiline'
  | 'password'
  | 'fileSelect'
  | 'doNotSpellCheck'
  | 'doNotScroll'
  | 'comb'
  | 'richText'
  | 'noToggleToOff'
  | 'radiosInUnison'
  | 'editable'
  | 'sort'
  | 'multiSelect'
  | 'commitOnSelChange';

/**
 * A field's value: text for a text field, a radio group or a dropdown (null
 * when nothing is chosen), true or false for a checkbox, the chosen items of
 * a list box, null for buttons and signatures.
 */
export type FormFieldValue = string | string[] | boolean | null;

export type FormField = {
  /** The fully qualified name, parts joined with dots. */
  name: string;
  kind: FormFieldKind;
  value: FormFieldValue;
  /** What the form resets the field to (/DV), in the same shape as `value`. */
  defaultValue: FormFieldValue;
  /** The choices of a radio group, dropdown or list box. */
  options: string[];
  flags: FormFlag[];
  /** The most characters a text field takes, when it sets a limit. */
  maxLength: number | null;
  /** The 1-based pages its widgets sit on, in order. Empty for a field with no widget. */
  pages: number[];
  /** The field's description for people (/TU), shown by readers as a tooltip. */
  tooltip: string | null;
};

export type PdfForm = {
  fields: FormField[];
  pageCount: number;
  /** The form also carries XFA, which pdf-lib does not read or write. */
  xfa: boolean;
  /** The form asks readers to draw field appearances themselves. */
  needAppearances: boolean;
  /** More fields than `MAX_FIELDS`: only the first ones are listed. */
  truncated: boolean;
};

export type FieldFill = { name: string; value: FormFieldValue };

export type FillOptions = {
  /** Draw every field into its page and remove the form. */
  flatten: boolean;
};

export type FillResult = {
  bytes: Uint8Array;
  /**
   * Fields whose new value has characters the built-in font cannot draw. They
   * keep the value with no drawn appearance, and the file asks readers to draw
   * it. Always empty when flattening, which refuses such values instead.
   */
  readerDrawn: string[];
};

/** Most fields read; a form with more is marked `truncated`. */
export const MAX_FIELDS = 5000;

type FlagBits = Partial<Record<FormFlag, number>>;

// Bit positions (1 is the lowest) from the field flag tables of the PDF specification.
const COMMON_FLAGS: FlagBits = { readOnly: 1, required: 2, noExport: 3 };
const TEXT_FLAGS: FlagBits = {
  multiline: 13,
  password: 14,
  fileSelect: 21,
  doNotSpellCheck: 23,
  doNotScroll: 24,
  comb: 25,
  richText: 26,
};
const BUTTON_FLAGS: FlagBits = { noToggleToOff: 15, radiosInUnison: 26 };
const CHOICE_FLAGS: FlagBits = {
  editable: 19,
  sort: 20,
  multiSelect: 22,
  doNotSpellCheck: 23,
  commitOnSelChange: 27,
};

/** The flag names set in a field's /Ff number, for a field of the given kind. */
export function flagNames(ff: number, kind: FormFieldKind): FormFlag[] {
  const family =
    kind === 'text'
      ? TEXT_FLAGS
      : kind === 'dropdown' || kind === 'list'
        ? CHOICE_FLAGS
        : kind === 'checkbox' || kind === 'radio'
          ? BUTTON_FLAGS
          : {};
  return (Object.entries({ ...COMMON_FLAGS, ...family }) as [FormFlag, number][])
    .filter(([, bit]) => Math.floor(ff / 2 ** (bit - 1)) % 2 === 1)
    .map(([name]) => name);
}

type PdfLib = typeof PdfLibModule;

const NEED_APPEARANCES = code`NeedAppearances`;
const OFF = code`Off`;

async function open(bytes: Uint8Array): Promise<{ lib: PdfLib; pdf: PDFDocument }> {
  const lib = await import('pdf-lib');
  try {
    return { lib, pdf: await lib.PDFDocument.load(bytes, { updateMetadata: false }) };
  } catch (cause) {
    if (/encrypt/i.test(cause instanceof Error ? cause.message : String(cause))) {
      throw new ToolError(s.encrypted, { detail: s.encryptedHelp, cause });
    }
    throw new ToolError(s.couldNotRead, { detail: s.damaged, cause });
  }
}

function kindOf(lib: PdfLib, field: PDFField): FormFieldKind {
  if (field instanceof lib.PDFTextField) return 'text';
  if (field instanceof lib.PDFCheckBox) return 'checkbox';
  if (field instanceof lib.PDFRadioGroup) return 'radio';
  if (field instanceof lib.PDFDropdown) return 'dropdown';
  if (field instanceof lib.PDFOptionList) return 'list';
  if (field instanceof lib.PDFSignature) return 'signature';
  return 'button';
}

function textOf(lib: PdfLib, object: PDFObject | undefined): string | null {
  if (object instanceof lib.PDFString || object instanceof lib.PDFHexString) {
    return object.decodeText();
  }
  if (object instanceof lib.PDFName) return object.decodeText();
  return null;
}

function currentValue(lib: PdfLib, field: PDFField): FormFieldValue {
  if (field instanceof lib.PDFTextField) return field.getText() ?? '';
  if (field instanceof lib.PDFCheckBox) return field.isChecked();
  if (field instanceof lib.PDFRadioGroup) return field.getSelected() ?? null;
  if (field instanceof lib.PDFDropdown) return field.getSelected()[0] ?? null;
  if (field instanceof lib.PDFOptionList) return field.getSelected();
  return null;
}

function defaultValue(
  lib: PdfLib,
  field: PDFField,
  kind: FormFieldKind,
  options: string[],
): FormFieldValue {
  const raw = field.acroField.getInheritableAttribute(lib.PDFName.of('DV'));
  const dv = raw instanceof lib.PDFRef ? field.doc.context.lookup(raw) : raw;
  switch (kind) {
    case 'text':
      return textOf(lib, dv);
    case 'checkbox': {
      const name = textOf(lib, dv);
      return name === null ? null : name !== 'Off';
    }
    case 'radio': {
      const name = textOf(lib, dv);
      if (name === null || name === 'Off') return null;
      if (options.includes(name)) return name;
      const index = /^\d+$/.test(name) ? options[Number(name)] : undefined;
      return index ?? name;
    }
    case 'dropdown':
    case 'list': {
      const items =
        dv instanceof lib.PDFArray
          ? dv.asArray().map((item) => textOf(lib, item))
          : [textOf(lib, dv)];
      const present = items.filter((item): item is string => item !== null);
      if (kind === 'list') return dv === undefined ? null : present;
      return present[0] ?? null;
    }
    default:
      return null;
  }
}

function optionsOf(lib: PdfLib, field: PDFField): string[] {
  if (
    field instanceof lib.PDFRadioGroup ||
    field instanceof lib.PDFDropdown ||
    field instanceof lib.PDFOptionList
  ) {
    try {
      return field.getOptions();
    } catch {
      return [];
    }
  }
  return [];
}

/** Each annotation dictionary on a page, mapped to that page's number. */
function annotationPages(lib: PdfLib, pdf: PDFDocument): Map<unknown, number> {
  const pages = new Map<unknown, number>();
  pdf.getPages().forEach((page, index) => {
    const annots = page.node.Annots();
    if (!annots) return;
    for (let at = 0; at < annots.size(); at += 1) {
      const annot = annots.lookup(at);
      if (annot instanceof lib.PDFDict && !pages.has(annot)) pages.set(annot, index + 1);
    }
  });
  return pages;
}

function pagesOf(pdf: PDFDocument, field: PDFField, byAnnotation: Map<unknown, number>): number[] {
  const refs = new Map(pdf.getPages().map((page, index) => [page.ref, index + 1]));
  const found = new Set<number>();
  for (const widget of field.acroField.getWidgets()) {
    const parent = widget.P();
    const page = byAnnotation.get(widget.dict) ?? (parent ? refs.get(parent) : undefined);
    if (page !== undefined) found.add(page);
  }
  return [...found].sort((p, q) => p - q);
}

/**
 * Every field of the PDF's form, in the order the form lists them. A PDF with
 * no form gives an empty list. Encrypted and unreadable files are refused
 * with a `ToolError`.
 */
export async function readPdfForm(bytes: Uint8Array): Promise<PdfForm> {
  const { lib, pdf } = await open(bytes);
  const acroForm = pdf.catalog.getAcroForm();
  const xfa = acroForm?.dict.has(lib.PDFName.of('XFA')) ?? false;
  const needAppearances =
    acroForm?.dict.lookup(lib.PDFName.of(NEED_APPEARANCES)) === lib.PDFBool.True;
  const pageCount = pdf.getPageCount();
  if (!acroForm) return { fields: [], pageCount, xfa, needAppearances, truncated: false };

  let all: PDFField[];
  try {
    // getForm() would drop the XFA with a console warning; reading should not change anything.
    acroForm.dict.delete(lib.PDFName.of('XFA'));
    all = pdf.getForm().getFields();
  } catch (cause) {
    throw new ToolError(s.formUnreadable, { cause });
  }
  const byAnnotation = annotationPages(lib, pdf);
  const fields = all.slice(0, MAX_FIELDS).map((field): FormField => {
    const kind = kindOf(lib, field);
    const options = optionsOf(lib, field);
    let value: FormFieldValue = null;
    try {
      value = currentValue(lib, field);
    } catch {
      value = null;
    }
    return {
      name: field.getName(),
      kind,
      value,
      defaultValue: defaultValue(lib, field, kind, options),
      options,
      flags: flagNames(field.acroField.getFlags(), kind),
      maxLength: field instanceof lib.PDFTextField ? (field.getMaxLength() ?? null) : null,
      pages: pagesOf(pdf, field, byAnnotation),
      tooltip: textOf(lib, field.acroField.dict.lookup(lib.PDFName.of('TU'))),
    };
  });
  return { fields, pageCount, xfa, needAppearances, truncated: all.length > MAX_FIELDS };
}

/** The distinct characters of `text` that `font` cannot encode, in order. */
export function unencodable(font: Pick<PDFFont, 'encodeText'>, text: string): string[] {
  const missing: string[] = [];
  for (const character of new Set(text)) {
    if (character === '\n' || character === '\r') continue;
    try {
      font.encodeText(character);
    } catch {
      missing.push(character);
    }
  }
  return missing;
}

function isStringList(value: FormFieldValue): value is string[] {
  return Array.isArray(value);
}

/** Sets one field's value, after checking it fits. */
function setValue(lib: PdfLib, field: PDFField, fill: FieldFill): void {
  const { name, value } = fill;
  const wrong = () => new ToolError(s.wrongValue(name));
  if (field instanceof lib.PDFTextField) {
    if (typeof value !== 'string' && value !== null) throw wrong();
    let text = value ?? '';
    if (!field.isMultiline()) text = text.replace(/\r\n|[\r\n]/g, ' ');
    const max = field.getMaxLength();
    // Counted in UTF-16 units, as pdf-lib and form scripts in readers count.
    if (max !== undefined && text.length > max) throw new ToolError(s.tooLong(name, max));
    field.setText(text === '' ? undefined : text);
  } else if (field instanceof lib.PDFCheckBox) {
    if (typeof value !== 'boolean') throw wrong();
    if (value) field.check();
    else field.uncheck();
  } else if (field instanceof lib.PDFRadioGroup) {
    if (typeof value !== 'string' && value !== null) throw wrong();
    if (value === null || value === '') field.clear();
    else if (!field.getOptions().includes(value)) throw new ToolError(s.notAnOption(name, value));
    else field.select(value);
  } else if (field instanceof lib.PDFDropdown) {
    if (typeof value !== 'string' && value !== null) throw wrong();
    if (value === null || value === '') field.clear();
    else if (!field.isEditable() && !field.getOptions().includes(value)) {
      throw new ToolError(s.notAnOption(name, value));
    } else field.select(value);
  } else if (field instanceof lib.PDFOptionList) {
    if (!isStringList(value)) throw wrong();
    const options = field.getOptions();
    const stray = value.find((item) => !options.includes(item));
    if (stray !== undefined) throw new ToolError(s.notAnOption(name, stray));
    if (value.length === 0) field.clear();
    else field.select(field.isMultiselect() ? value : value.slice(0, 1));
  } else {
    throw wrong();
  }
}

function hasNormalAppearance(field: PDFField): boolean {
  return field.acroField
    .getWidgets()
    .every((widget) => widget.getAppearances()?.normal !== undefined);
}

/** Text that the field would draw: what a text field, dropdown or list shows. */
function shownText(lib: PdfLib, field: PDFField): string {
  if (field instanceof lib.PDFTextField) return field.getText() ?? '';
  if (field instanceof lib.PDFDropdown) return field.getSelected().join('');
  if (field instanceof lib.PDFOptionList) return field.getOptions().join('');
  return '';
}

/**
 * Draws a field's appearance with `font`. Returns the characters the font
 * cannot draw, or null when drawing failed for another reason; an empty list
 * means it was drawn.
 */
function redraw(lib: PdfLib, field: PDFField, font: PDFFont): string[] | null {
  if (field instanceof lib.PDFCheckBox || field instanceof lib.PDFRadioGroup) {
    // Their on and off pictures already exist; the value picks one. Only a
    // widget with no picture at all needs one made.
    if (hasNormalAppearance(field)) return [];
    try {
      field.updateAppearances();
      return [];
    } catch {
      return null;
    }
  }
  if (
    field instanceof lib.PDFTextField ||
    field instanceof lib.PDFDropdown ||
    field instanceof lib.PDFOptionList
  ) {
    const missing = unencodable(font, shownText(lib, field));
    if (missing.length > 0) return missing;
    try {
      field.updateAppearances(font);
      return [];
    } catch {
      return null;
    }
  }
  return hasNormalAppearance(field) ? [] : null;
}

/**
 * Gives a widget that shows nothing in a reader an empty picture, so that
 * flattening leaves it out instead of failing: a signature or button with no
 * appearance (an unsigned signature box), or a checkbox or radio button whose
 * current state has no picture and no Off picture either.
 */
function blankUndrawable(lib: PdfLib, field: PDFField, blank: () => PDFRef): void {
  const toggle = field instanceof lib.PDFCheckBox || field instanceof lib.PDFRadioGroup;
  const bare = field instanceof lib.PDFSignature || field instanceof lib.PDFButton;
  if (!toggle && !bare) return;
  for (const widget of field.acroField.getWidgets()) {
    const ap = widget.dict.lookup(lib.PDFName.of('AP'));
    const normal = ap instanceof lib.PDFDict ? ap.get(lib.PDFName.of('N')) : undefined;
    if (bare && normal === undefined) {
      widget.setNormalAppearance(blank());
    } else if (toggle && normal instanceof lib.PDFDict) {
      // The same choice of picture that flattening makes.
      const picked = normal.get(field.acroField.getValue()) ?? normal.get(lib.PDFName.of(OFF));
      if (!(picked instanceof lib.PDFRef)) widget.setNormalAppearance(blank());
    }
  }
}

/**
 * Fills the named fields and saves a new PDF. Values are checked against the
 * field first (kind, length, choices) and a `ToolError` names the field that
 * does not take its value. The appearance of each changed field is redrawn
 * with Helvetica; a value with characters Helvetica cannot draw is kept with
 * no drawn appearance, and the file asks readers to draw it (`readerDrawn`).
 * With `flatten`, every field is drawn into its page and the form removed;
 * a field that cannot be drawn is then refused.
 */
export async function fillPdfForm(
  bytes: Uint8Array,
  fills: readonly FieldFill[],
  options: FillOptions,
): Promise<FillResult> {
  const { lib, pdf } = await open(bytes);
  const acroForm = pdf.catalog.getAcroForm();
  const needAppearances =
    acroForm?.dict.lookup(lib.PDFName.of(NEED_APPEARANCES)) === lib.PDFBool.True;
  // pdf-lib cannot keep XFA in step with the fields; without it, every reader
  // shows the values written here. getForm() would drop it with a warning.
  acroForm?.dict.delete(lib.PDFName.of('XFA'));
  let form;
  let all: PDFField[];
  try {
    form = pdf.getForm();
    all = form.getFields();
  } catch (cause) {
    throw new ToolError(s.formUnreadable, { cause });
  }
  const byName = new Map(all.map((field) => [field.getName(), field]));
  const changed = new Set<PDFField>();
  for (const fill of fills) {
    const field = byName.get(fill.name);
    if (!field) throw new ToolError(s.unknownField(fill.name));
    try {
      setValue(lib, field, fill);
    } catch (cause) {
      if (cause instanceof ToolError) throw cause;
      throw new ToolError(s.cannotSet(fill.name), { cause });
    }
    changed.add(field);
  }

  const font = await pdf.embedFont(lib.StandardFonts.Helvetica);
  const readerDrawn: string[] = [];
  // Buttons and signatures are never redrawn: one with no picture shows nothing.
  const redrawable = (field: PDFField) =>
    !(field instanceof lib.PDFSignature || field instanceof lib.PDFButton);
  const toDraw = options.flatten
    ? all.filter(
        (field) =>
          changed.has(field) ||
          (redrawable(field) && (needAppearances || !hasNormalAppearance(field))),
      )
    : [...changed];
  for (const field of toDraw) {
    const missing = redraw(lib, field, font);
    if (missing !== null && missing.length === 0) continue;
    if (options.flatten) {
      throw missing === null
        ? new ToolError(s.cannotFlattenField(field.getName()), { detail: s.cannotFlattenHelp })
        : new ToolError(s.cannotFlattenCharacters(field.getName(), missing.join(' ')), {
            detail: s.cannotFlattenCharactersHelp,
          });
    }
    for (const widget of field.acroField.getWidgets()) widget.dict.delete(lib.PDFName.of('AP'));
    readerDrawn.push(field.getName());
  }
  for (const field of all) form.markFieldAsClean(field.ref);

  if (options.flatten) {
    let blankRef: PDFRef | undefined;
    const blank = () => (blankRef ??= pdf.context.register(pdf.context.formXObject([])));
    for (const field of all) blankUndrawable(lib, field, blank);
    try {
      form.flatten({ updateFieldAppearances: false });
    } catch (cause) {
      throw new ToolError(s.cannotFlatten, { detail: s.cannotFlattenHelp, cause });
    }
  } else if (readerDrawn.length > 0) {
    form.acroForm.dict.set(lib.PDFName.of(NEED_APPEARANCES), lib.PDFBool.True);
  }
  const saved = await pdf.save({ updateFieldAppearances: false });
  return { bytes: saved, readerDrawn };
}
