/**
 * What the page says about a file before it is converted, and about the PDF after: plain data
 * for <Readout>, built from the facts the worker returns.
 */
import { baseName } from '@/lib/files';
import { formatBytes } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { LayoutReport } from './layout';
import type { BookSummary, Converted, SheetSummary } from './logic';
import { formatCount, MAX_ROWS, type Encoding, type Extras, type SourceKind } from './read';
import { s } from './strings';

const KIND_LABELS: Record<SourceKind, () => string> = {
  xlsx: () => s.kindXlsx,
  xls: () => s.kindXls,
  ods: () => s.kindOds,
  csv: () => s.kindCsv,
  tsv: () => s.kindTsv,
};

const ENCODING_LABELS: Record<Encoding, () => string> = {
  'utf-8': () => s.encodingUtf8,
  'utf-16le': () => s.encodingUtf16,
  'utf-16be': () => s.encodingUtf16,
  'windows-1252': () => s.encodingWindows1252,
};

const DELIMITER_LABELS: Record<string, () => string> = {
  comma: () => s.comma,
  semicolon: () => s.semicolon,
  tab: () => s.tab,
  pipe: () => s.pipe,
};

/** What is not drawn, for the notes before and after the run. */
function extrasNotes(extras: Extras): ReadoutSection[] {
  const notes: ReadoutSection[] = [];
  if (extras.charts > 0) notes.push({ kind: 'note', tone: 'warn', text: s.charts(extras.charts) });
  if (extras.pictures > 0) {
    notes.push({ kind: 'note', tone: 'warn', text: s.pictures(extras.pictures) });
  }
  if (extras.shapes && extras.charts === 0 && extras.pictures === 0) {
    notes.push({ kind: 'note', tone: 'warn', text: s.shapes });
  }
  if (extras.comments > 0) notes.push({ kind: 'note', tone: 'info', text: s.comments });
  return notes;
}

export function fileReadout(summary: BookSummary): Readout {
  const workbook = summary.kind === 'xlsx' || summary.kind === 'xls' || summary.kind === 'ods';
  const sections: ReadoutSection[] = [];
  const sheet = summary.sheets[0];
  if (!workbook && sheet) {
    sections.push({
      kind: 'rows',
      rows: [
        { label: s.rowsLabel, value: formatCount(sheet.rows) },
        { label: s.columnsLabel, value: formatCount(sheet.columns) },
        ...(summary.encoding
          ? [{ label: s.encodingLabel, value: ENCODING_LABELS[summary.encoding]() }]
          : []),
        ...(summary.delimiter
          ? [{ label: s.delimiterLabel, value: DELIMITER_LABELS[summary.delimiter]?.() ?? '' }]
          : []),
      ],
    });
    if (sheet.tooManyRows) {
      sections.push({ kind: 'note', tone: 'danger', text: s.overRowLimit(formatCount(MAX_ROWS)) });
    }
  } else {
    sections.push({
      kind: 'table',
      title: s.sheetsTitle,
      columns: [s.numberHead, s.sheetHead, s.rowsHead, s.columnsHead, s.notesHead],
      numeric: [0, 2, 3],
      rows: summary.sheets
        .slice(0, 200)
        .map((item, index) => [
          String(index + 1),
          item.name,
          formatCount(item.rows),
          formatCount(item.columns),
          sheetNotes(item),
        ]),
    });
    const missingResults = summary.sheets.reduce(
      (total, item) => total + item.formulasWithoutValue,
      0,
    );
    if (missingResults > 0) {
      sections.push({ kind: 'note', tone: 'warn', text: s.formulasWithoutValue(missingResults) });
    }
  }
  sections.push(...extrasNotes(summary.extras));
  sections.push({ kind: 'note', tone: 'neutral', text: s.notCarried });
  const rows = summary.sheets.reduce((total, item) => total + item.rows, 0);
  return {
    summary: {
      tone: 'info',
      text: workbook
        ? s.fileSummaryWorkbook(KIND_LABELS[summary.kind](), summary.sheets.length, rows)
        : s.fileSummaryText(KIND_LABELS[summary.kind](), rows),
    },
    sections,
  };
}

function sheetNotes(sheet: SheetSummary): string {
  const notes: string[] = [];
  if (sheet.hidden) notes.push(s.hiddenSheet);
  if (sheet.rows === 0) notes.push(s.emptySheet);
  if (sheet.tooManyRows) notes.push(s.overRowLimitShort(formatCount(MAX_ROWS)));
  if (sheet.hiddenRows > 0) notes.push(s.hiddenRows(sheet.hiddenRows));
  if (sheet.hiddenColumns > 0) notes.push(s.hiddenColumns(sheet.hiddenColumns));
  if (sheet.merges > 0) notes.push(s.mergedRanges(sheet.merges));
  return notes.join(s.listSeparator);
}

export function resultReadout(converted: Converted, extras: Extras): Readout {
  const { report, selection } = converted;
  const sections: ReadoutSection[] = [];
  sections.push({
    kind: 'rows',
    title: report.sheets.length > 1 ? s.sheetsTitle : undefined,
    rows: report.sheets.map((sheet) => ({
      label: sheet.name || s.tableLabel,
      value: s.sheetResult(sheet.rows, sheet.columns, sheet.pages),
      hint: sheetHint(sheet),
    })),
  });
  if (report.missing.length > 0) {
    sections.push({
      kind: 'note',
      tone: 'warn',
      text: s.missingCharacters(report.missing.slice(0, 20).join(' '), report.missingCells),
    });
  }
  for (const sheet of report.sheets) {
    const label = sheet.name || s.tableLabel;
    if (sheet.headerRows > 0 && !sheet.headerRepeated) {
      sections.push({ kind: 'note', tone: 'warn', text: s.headerTooTall(label) });
    }
    if (sheet.splitRows > 0) {
      sections.push({ kind: 'note', tone: 'info', text: s.rowsSplit(label, sheet.splitRows) });
    }
    if (sheet.labelsReduced) {
      sections.push({
        kind: 'note',
        tone: 'info',
        text: s.labelsReduced(label, sheet.labelColumns),
      });
    }
  }
  if (selection.skippedEmpty.length > 0) {
    sections.push({
      kind: 'note',
      tone: 'info',
      text: s.skippedEmpty(selection.skippedEmpty.join(s.listSeparator)),
    });
  }
  const hidden = [
    selection.hiddenSheetsLeftOut > 0 ? s.hiddenSheets(selection.hiddenSheetsLeftOut) : null,
    selection.hiddenRowsLeftOut > 0 ? s.hiddenRows(selection.hiddenRowsLeftOut) : null,
    selection.hiddenColumnsLeftOut > 0 ? s.hiddenColumns(selection.hiddenColumnsLeftOut) : null,
  ].filter((part): part is string => part !== null);
  if (hidden.length > 0) {
    sections.push({
      kind: 'note',
      tone: 'info',
      text: s.hiddenLeftOut(hidden.join(s.listSeparator)),
    });
  }
  if (selection.merges > 0) {
    sections.push({ kind: 'note', tone: 'info', text: s.mergesNote(selection.merges) });
  }
  for (const item of selection.formulasWithoutValue) {
    sections.push({
      kind: 'note',
      tone: 'warn',
      text: s.formulasWithoutValueIn(item.name, item.count),
    });
  }
  sections.push(...extrasNotes(extras));
  return {
    summary: {
      tone: report.missing.length > 0 ? 'warn' : 'ok',
      text: s.resultSummary(
        converted.pages,
        formatBytes(converted.bytes.byteLength),
        converted.paper,
        report.orientation === 'landscape' ? s.landscape : s.portrait,
      ),
    },
    sections,
  };
}

function sheetHint(sheet: LayoutReport['sheets'][number]): string {
  const size = s.typeSize(Math.round(sheet.size * 10) / 10);
  if (sheet.mode === 'split') {
    const parts = sheet.parts.map((part) =>
      part.first === part.last ? part.first : s.columnRange(part.first, part.last),
    );
    return s.splitHint(size, sheet.parts.length, parts.join(s.listSeparator), sheet.labelColumns);
  }
  if (sheet.mode === 'shrunk') return s.shrunkHint(size);
  if (sheet.mode === 'wrapped') return s.wrappedHint(size);
  return s.naturalHint(size);
}

export function pdfName(name: string): string {
  return `${baseName(name)}.pdf`;
}
