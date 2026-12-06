import {
  parseTable,
  profileColumns,
  type ColumnProfile,
  type ColumnType,
  type Table,
} from '@/engines/csv-profile';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

/** Columns listed in the overview table, and columns given sections of their own. */
export const MAX_TABLE_COLUMNS = 200;
export const MAX_DETAIL_COLUMNS = 25;
const TOP_VALUES = 8;
const MAX_OUTLIERS = 20;
const MAX_VALUE_CHARS = 80;

export type Analysis = {
  rows: number;
  columns: number;
  delimiter: Table['delimiter'];
  ragged: number;
  header: boolean;
  profiles: ColumnProfile[];
};

type ReadOptions = Pick<Options, 'delimiter' | 'header'>;

/**
 * Keeps the last table read, so that changing an option that only affects the
 * profile (bins, missing words) does not parse the text again.
 */
export function createAnalyzer() {
  let last: { text: string; read: ReadOptions; table: Table } | null = null;
  return async function analyze(text: string, options: Options): Promise<Analysis> {
    const read = { delimiter: options.delimiter, header: options.header };
    let table: Table;
    if (
      last &&
      last.text === text &&
      last.read.delimiter === read.delimiter &&
      last.read.header === read.header
    ) {
      table = last.table;
    } else {
      last = null;
      table = await parseTable(text, read);
      last = { text, read, table };
    }
    const profiles = profileColumns(table, {
      bins: options.bins,
      missingTokens: options.missingTokens,
      topValues: TOP_VALUES,
      maxOutliers: MAX_OUTLIERS,
    });
    return {
      rows: table.rows.length,
      columns: table.columns,
      delimiter: table.delimiter,
      ragged: table.ragged,
      header: table.headers !== null,
      profiles,
    };
  };
}

/** Up to four decimals, grouped; exponent form for values too large or small to read that way. */
export function displayNumber(value: number): string {
  const size = Math.abs(value);
  if (Number.isFinite(value) && size !== 0 && (size >= 1e15 || size < 1e-4)) {
    return value.toExponential(4).replace(/\.?0+e/, 'e');
  }
  return formatNumber(value, 4);
}

function share(part: number, whole: number): string {
  return s.percent(whole === 0 ? 0 : (part / whole) * 100);
}

function columnName(profile: ColumnProfile): string {
  return profile.name ?? s.columnN(profile.index + 1);
}

function shorten(value: string): string {
  if (value === '') return s.blankValue;
  const chars = [...value];
  return chars.length > MAX_VALUE_CHARS
    ? s.truncated(chars.slice(0, MAX_VALUE_CHARS).join(''))
    : value;
}

const TYPE_LABELS: Record<ColumnType, string> = {
  number: s.number,
  boolean: s.boolean,
  date: s.date,
  text: s.text,
  empty: s.empty,
};

function overviewRow(profile: ColumnProfile, rows: number): string[] {
  const { numeric, length } = profile;
  let min = s.none;
  let max = s.none;
  if (profile.minText !== null && profile.maxText !== null) {
    min = shorten(profile.minText);
    max = shorten(profile.maxText);
  } else if (length) {
    min = s.characters(length.min);
    max = s.characters(length.max);
  }
  return [
    shorten(columnName(profile)),
    TYPE_LABELS[profile.type],
    formatNumber(profile.count, 0),
    s.countShare(formatNumber(profile.missing, 0), share(profile.missing, rows)),
    formatNumber(profile.unique, 0),
    min,
    max,
    numeric ? displayNumber(numeric.mean) : s.none,
    numeric ? displayNumber(numeric.median) : s.none,
  ];
}

function detailSections(profile: ColumnProfile): ReadoutSection[] {
  const name = shorten(columnName(profile));
  const { numeric } = profile;
  if (numeric) {
    const sections: ReadoutSection[] = [
      {
        kind: 'rows',
        title: s.spreadOf(name),
        rows: [
          {
            label: s.stdDev,
            value: numeric.stdDev === null ? s.none : displayNumber(numeric.stdDev),
            mono: true,
          },
          {
            label: s.quartiles,
            value: s.pair(displayNumber(numeric.q1), displayNumber(numeric.q3)),
            mono: true,
          },
          {
            label: s.normalRange,
            value: s.range(displayNumber(numeric.lowerFence), displayNumber(numeric.upperFence)),
            mono: true,
          },
          {
            label: s.outliers,
            value: s.outlierCount(numeric.outlierCount, share(numeric.outlierCount, profile.count)),
            mono: true,
            tone: numeric.outlierCount > 0 ? 'warn' : undefined,
          },
        ],
      },
      {
        kind: 'table',
        title: s.distributionOf(name),
        columns: [s.bin, s.count, s.share],
        numeric: [1, 2],
        rows: numeric.histogram.map((bin, index, all) => [
          s.binRange(displayNumber(bin.from), displayNumber(bin.to), index === all.length - 1),
          formatNumber(bin.count, 0),
          share(bin.count, profile.count),
        ]),
      },
    ];
    if (numeric.outliers.length > 0) {
      sections.push({
        kind: 'table',
        title: s.outliersIn(name),
        columns: [s.row, s.value],
        numeric: [0, 1],
        rows: numeric.outliers.map((outlier) => [
          formatNumber(outlier.row, 0),
          shorten(outlier.text),
        ]),
      });
      if (numeric.outlierCount > numeric.outliers.length) {
        sections.push({
          kind: 'note',
          tone: 'info',
          text: s.moreOutliers(numeric.outliers.length, numeric.outlierCount),
        });
      }
    }
    return sections;
  }
  if (profile.top.length === 0) return [];
  return [
    {
      kind: 'table',
      title: s.commonValuesIn(name),
      columns: [s.value, s.count, s.share],
      numeric: [1, 2],
      rows: profile.top.map((entry) => [
        shorten(entry.value),
        formatNumber(entry.count, 0),
        share(entry.count, profile.count),
      ]),
    },
  ];
}

const DELIMITER_LABELS: Record<Table['delimiter'], string> = {
  comma: s.comma,
  semicolon: s.semicolon,
  tab: s.tab,
  pipe: s.pipe,
  custom: s.custom,
};

export function buildReadout(analysis: Analysis): Readout {
  const { rows, columns, profiles } = analysis;
  const missingCells = profiles.reduce((sum, profile) => sum + profile.missing, 0);
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.rows, value: formatNumber(rows, 0) },
        { label: s.columns, value: formatNumber(columns, 0) },
        {
          label: s.missingCells,
          value: s.countShare(formatNumber(missingCells, 0), share(missingCells, rows * columns)),
        },
        { label: s.delimiterUsed, value: DELIMITER_LABELS[analysis.delimiter] },
      ],
    },
  ];
  if (analysis.ragged > 0) {
    const text = analysis.header ? s.ragged(analysis.ragged) : s.raggedNoHeader(analysis.ragged);
    sections.push({ kind: 'note', tone: 'warn', text });
  }

  if (rows > 0) {
    sections.push({
      kind: 'table',
      title: s.columnsTitle,
      columns: [s.column, s.type, s.values, s.missing, s.unique, s.min, s.max, s.mean, s.median],
      numeric: [2, 3, 4, 7, 8],
      rows: profiles.slice(0, MAX_TABLE_COLUMNS).map((profile) => overviewRow(profile, rows)),
    });
    if (profiles.length > MAX_TABLE_COLUMNS) {
      sections.push({
        kind: 'note',
        tone: 'info',
        text: s.tooManyColumns(MAX_TABLE_COLUMNS, profiles.length),
      });
    }
    if (profiles.length > MAX_DETAIL_COLUMNS) {
      sections.push({ kind: 'note', tone: 'info', text: s.detailsLimited(MAX_DETAIL_COLUMNS) });
    }
    for (const profile of profiles.slice(0, MAX_DETAIL_COLUMNS)) {
      sections.push(...detailSections(profile));
    }
  }

  return {
    summary:
      rows === 0
        ? { tone: 'warn', text: s.noDataRows }
        : { tone: 'ok', text: s.profiled(rows, columns) },
    sections,
  };
}
