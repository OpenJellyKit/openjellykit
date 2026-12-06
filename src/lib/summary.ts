/**
 * A result written out as plain text: what "Copy summary" puts on the
 * clipboard, what an inspection report is saved as, and the list of inputs a
 * printed page starts with. Pure functions over data the page already holds;
 * nothing here reads a file or the network.
 */
import type { Field, Fields, FieldValue } from './fields';
import type { Readout, ReadoutSection } from './readout';
import { toTsv } from './table';
import { s } from '@/strings/summary';

export type InputLine = { label: string; value: string };

function shown(field: Field, value: FieldValue | undefined): string {
  switch (field.kind) {
    case 'toggle':
      return value ? s.yes : s.no;
    case 'select':
      return field.options.find((option) => option.value === value)?.label ?? String(value ?? '');
    case 'number': {
      const text = String(value ?? '');
      return field.unit && text ? s.withUnit(text, field.unit) : text;
    }
    default:
      return String(value ?? '').trim();
  }
}

/**
 * The form as a short list: each field that is showing, by its label, with
 * its value as the form words it (the chosen option's label, "Yes" or "No",
 * the number with its unit). Empty text fields are left out.
 */
export function inputLines(
  fields: Fields,
  values: Readonly<Record<string, FieldValue>>,
): InputLine[] {
  const lines: InputLine[] = [];
  for (const [key, field] of Object.entries(fields)) {
    if (field.when && !field.when(values)) continue;
    const value = shown(field, values[key]);
    if (value) lines.push({ label: field.label, value });
  }
  return lines;
}

function sectionText(section: ReadoutSection, tables: boolean): string | null {
  const titled = (body: string) =>
    section.kind !== 'note' && section.title ? `${section.title}\n${body}` : body;
  switch (section.kind) {
    case 'stats':
      return titled(
        section.stats
          .map((stat) =>
            stat.hint
              ? s.pairWithHint(stat.label, stat.value, stat.hint)
              : s.pair(stat.label, stat.value),
          )
          .join('\n'),
      );
    case 'rows':
      return titled(
        section.rows
          .map((row) =>
            row.hint
              ? s.pairWithHint(row.label, row.value, row.hint)
              : s.pair(row.label, row.value),
          )
          .join('\n'),
      );
    case 'code':
      return titled(section.text);
    case 'table':
      return tables ? titled(toTsv(section)) : null;
    case 'segments':
      return titled(section.segments.map((segment) => segment.text).join(''));
    case 'note':
      return section.text;
  }
}

/**
 * A readout as plain text: the verdict, then each section under its title,
 * with a blank line between them. `tables: false` leaves tables out, for a
 * summary that should stay short; a table has its own copy button.
 */
export function readoutText(readout: Readout, options: { tables?: boolean } = {}): string {
  const blocks: string[] = [];
  if (readout.summary?.text) blocks.push(readout.summary.text);
  for (const section of readout.sections) {
    const text = sectionText(section, options.tables !== false);
    if (text) blocks.push(text);
  }
  return blocks.join('\n\n');
}

/**
 * What "Copy summary" copies for a calculation: the tool's name, the inputs,
 * the figures, and last the link that reopens it, when there is one. The link
 * holds the form's values and nothing else.
 */
export function calculationSummary(parts: {
  title?: string;
  inputs: readonly InputLine[];
  readout: Readout;
  link?: string;
}): string {
  const blocks: string[] = [];
  if (parts.title) blocks.push(parts.title);
  if (parts.inputs.length > 0) {
    blocks.push(
      [s.inputs, ...parts.inputs.map((line) => s.pair(line.label, line.value))].join('\n'),
    );
  }
  const figures = readoutText(parts.readout, { tables: false });
  if (figures) blocks.push(figures);
  if (parts.link) blocks.push(parts.link);
  return blocks.join('\n\n');
}
