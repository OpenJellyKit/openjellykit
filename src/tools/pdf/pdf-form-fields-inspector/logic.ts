import { jsonToCsv } from '@/engines/csv';
import type {
  FormField,
  FormFieldKind,
  FormFieldValue,
  FormFlag,
  PdfForm,
} from '@/engines/pdf-form';
import { formatPageList } from '@/engines/pdf-inspect';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { s } from './strings';

export const KIND_LABELS: Record<FormFieldKind, string> = {
  text: s.kindText,
  checkbox: s.kindCheckbox,
  radio: s.kindRadio,
  dropdown: s.kindDropdown,
  list: s.kindList,
  button: s.kindButton,
  signature: s.kindSignature,
};

const FLAG_LABELS: Record<FormFlag, string> = {
  readOnly: s.flagReadOnly,
  required: s.flagRequired,
  noExport: s.flagNoExport,
  multiline: s.flagMultiline,
  password: s.flagPassword,
  fileSelect: s.flagFileSelect,
  doNotSpellCheck: s.flagDoNotSpellCheck,
  doNotScroll: s.flagDoNotScroll,
  comb: s.flagComb,
  richText: s.flagRichText,
  noToggleToOff: s.flagNoToggleToOff,
  radiosInUnison: s.flagRadiosInUnison,
  editable: s.flagEditable,
  sort: s.flagSort,
  multiSelect: s.flagMultiSelect,
  commitOnSelChange: s.flagCommitOnSelChange,
};

/** A value as a person reads it in the table. */
export function describeValue(value: FormFieldValue, kind: FormFieldKind): string {
  if (value === null) return s.none;
  if (typeof value === 'boolean') return value ? s.checked : s.unchecked;
  if (Array.isArray(value)) return value.length === 0 ? s.empty : value.join(', ');
  if (value === '' && kind === 'text') return s.empty;
  return value;
}

function describeFlags(field: FormField): string {
  const labels = field.flags.map((flag) => FLAG_LABELS[flag]);
  if (field.maxLength !== null) labels.push(s.maxLength(field.maxLength));
  return labels.length > 0 ? labels.join(', ') : s.none;
}

/** The readout: a summary, notes on what may surprise, and one row per field. */
export function formReadout(form: PdfForm): Readout {
  const notes: ReadoutSection[] = [];
  if (form.fields.length === 0) {
    return {
      summary: { tone: 'neutral', text: form.xfa ? s.xfaOnly : s.noFields },
      sections: form.xfa ? [] : [{ kind: 'note', tone: 'info', text: s.noFieldsHelp }],
    };
  }
  if (form.xfa) notes.push({ kind: 'note', tone: 'warn', text: s.xfa });
  if (form.truncated) {
    notes.push({ kind: 'note', tone: 'warn', text: s.truncated(form.fields.length) });
  }
  if (form.needAppearances) notes.push({ kind: 'note', tone: 'info', text: s.needAppearances });

  const counts = new Map<FormFieldKind, number>();
  for (const field of form.fields) counts.set(field.kind, (counts.get(field.kind) ?? 0) + 1);
  const required = form.fields.filter((field) => field.flags.includes('required')).length;

  return {
    summary: { tone: 'ok', text: s.summary(form.fields.length, required) },
    sections: [
      ...notes,
      {
        kind: 'stats',
        title: s.kindTotals,
        stats: [...counts].map(([kind, count]) => ({
          label: KIND_LABELS[kind],
          value: String(count),
        })),
      },
      {
        kind: 'table',
        title: s.resultTitle,
        columns: [
          s.columnName,
          s.columnType,
          s.columnValue,
          s.columnDefault,
          s.columnFlags,
          s.columnPages,
        ],
        rows: form.fields.map((field) => [
          field.name,
          KIND_LABELS[field.kind],
          describeValue(field.value, field.kind),
          describeValue(field.defaultValue, field.kind),
          describeFlags(field),
          field.pages.length > 0 ? formatPageList(field.pages) : s.noPage,
        ]),
      },
    ],
  };
}

/** The form as JSON for scripts: the engine's facts, unchanged, plus the file. */
export function formJson(form: PdfForm, fileName: string): string {
  return `${JSON.stringify(
    {
      file: fileName,
      pageCount: form.pageCount,
      xfa: form.xfa,
      needAppearances: form.needAppearances,
      truncated: form.truncated,
      fields: form.fields,
    },
    null,
    2,
  )}\n`;
}

function csvValue(value: FormFieldValue): string {
  if (value === null) return '';
  if (Array.isArray(value)) return value.join('; ');
  return String(value);
}

/**
 * The form as CSV, one row per field, with stable machine values (type and
 * flag ids, true/false for checkboxes); lists are joined with "; ". Cells a
 * spreadsheet would run as a formula are prefixed with an apostrophe.
 */
export async function formCsv(form: PdfForm): Promise<string> {
  const rows = form.fields.map((field) => ({
    name: field.name,
    type: field.kind,
    value: csvValue(field.value),
    default: csvValue(field.defaultValue),
    options: field.options.join('; '),
    flags: field.flags.join(' '),
    maxLength: field.maxLength === null ? '' : String(field.maxLength),
    pages: field.pages.join('; '),
    tooltip: field.tooltip ?? '',
  }));
  const { output } = await jsonToCsv(JSON.stringify(rows), {
    delimiter: 'comma',
    header: true,
    escapeFormulas: true,
  });
  return `${output}\n`;
}

/** "Form.pdf" -> "Form-fields". */
export function exportBaseName(pdfName: string): string {
  return `${pdfName.replace(/\.pdf$/i, '').trim() || 'form'}-fields`;
}
