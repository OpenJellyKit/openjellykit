import type { Readout } from '@/lib/readout';
import { code } from '@/lib/strings';
import { s } from './strings';

export type AsciiRow = {
  code: number;
  dec: string;
  hex: string;
  oct: string;
  bin: string;
  /** The character itself, or the control code's abbreviation. */
  char: string;
  name: string;
  control: boolean;
  /** Searchable notations of a control character: ^C and, where one exists, \n. */
  notations: string[];
};

const ABBREVIATIONS = [
  'NUL',
  'SOH',
  'STX',
  'ETX',
  'EOT',
  'ENQ',
  'ACK',
  'BEL',
  'BS',
  'HT',
  'LF',
  'VT',
  'FF',
  'CR',
  'SO',
  'SI',
  'DLE',
  'DC1',
  'DC2',
  'DC3',
  'DC4',
  'NAK',
  'SYN',
  'ETB',
  'CAN',
  'EM',
  'SUB',
  'ESC',
  'FS',
  'GS',
  'RS',
  'US',
];

const ESCAPES: Record<number, string> = {
  0: code`\\0`,
  7: code`\\a`,
  8: code`\\b`,
  9: code`\\t`,
  10: code`\\n`,
  11: code`\\v`,
  12: code`\\f`,
  13: code`\\r`,
  27: code`\\e`,
};

function controlIndex(value: number): number {
  return value === 127 ? 32 : value;
}

let table: AsciiRow[] | null = null;

export function asciiTable(): AsciiRow[] {
  if (table) return table;
  const controlNames = s.controlNames.split('|');
  const symbolNames = s.symbolNames.split('|');
  const rows: AsciiRow[] = [];
  let symbol = 0;
  for (let value = 0; value < 128; value += 1) {
    const character = String.fromCharCode(value);
    const control = value < 32 || value === 127;
    let name: string;
    let char = character;
    const notations: string[] = [];
    if (control) {
      char = value === 127 ? 'DEL' : (ABBREVIATIONS[value] ?? '');
      notations.push(`^${String.fromCharCode(value ^ 0x40)}`);
      const escape = ESCAPES[value];
      if (escape) notations.push(escape);
      name = s.controlDetail(controlNames[controlIndex(value)] ?? '', notations.join(', '));
    } else if (/[A-Z]/.test(character)) {
      name = s.capital(character);
    } else if (/[a-z]/.test(character)) {
      name = s.small(character);
    } else if (/[0-9]/.test(character)) {
      name = s.digit(character);
    } else {
      name = symbolNames[symbol] ?? '';
      symbol += 1;
      if (value === 32) char = s.space;
    }
    rows.push({
      code: value,
      dec: String(value),
      hex: value.toString(16).toUpperCase().padStart(2, '0'),
      oct: value.toString(8).padStart(3, '0'),
      bin: value.toString(2).padStart(8, '0'),
      char,
      name,
      control,
      notations,
    });
  }
  table = rows;
  return rows;
}

function numberMatches(query: string): Set<number> {
  const found = new Set<number>();
  const add = (digits: string, radix: number) => {
    const value = Number.parseInt(digits, radix);
    if (value >= 0 && value < 128) found.add(value);
  };
  let match: RegExpExecArray | null;
  if (/^\d{1,3}$/.test(query)) add(query, 10);
  if ((match = /^(?:0x|\\x|%)?([0-9a-f]{1,2})$/.exec(query)) && match[1]) {
    // Bare digits only count as hex when they are two digits long, as hex codes are written.
    if (match[1].length === 2 || match[1] !== query) add(match[1], 16);
  }
  if ((match = /^(?:0o|\\)?0?([0-7]{3})$/.exec(query)) && match[1]) add(match[1], 8);
  if ((match = /^(?:0b)?([01]{7,8})$/.exec(query)) && match[1]) add(match[1], 2);
  return found;
}

/**
 * The rows a search names. A single typed character matches itself (and the
 * code with that decimal number); longer queries match a number in any base,
 * an abbreviation, a ^X or \n notation, or part of a name.
 */
export function searchAscii(query: string): AsciiRow[] {
  const rows = asciiTable();
  if (query.length === 1) {
    return rows.filter((row) => row.code === query.charCodeAt(0) || row.dec === query);
  }
  const needle = query.trim().toLowerCase();
  if (needle === '') return rows;
  const numbers = numberMatches(needle);
  return rows.filter(
    (row) =>
      numbers.has(row.code) ||
      (row.control && row.char.toLowerCase() === needle) ||
      row.notations.some((notation) => notation.toLowerCase() === needle) ||
      row.name.toLowerCase().includes(needle),
  );
}

export function asciiReadout(query: string): Readout {
  const rows = searchAscii(query);
  const shown = query.length === 1 ? query : query.trim();
  const summary =
    shown === ''
      ? { tone: 'neutral' as const, text: s.all }
      : rows.length === 0
        ? { tone: 'warn' as const, text: s.none(shown) }
        : { tone: 'info' as const, text: s.matches(rows.length, shown) };
  if (rows.length === 0) return { summary, sections: [] };
  return {
    summary,
    sections: [
      {
        kind: 'table',
        title: s.table,
        columns: [s.dec, s.hex, s.oct, s.bin, s.char, s.name],
        rows: rows.map((row) => [row.dec, row.hex, row.oct, row.bin, row.char, row.name]),
        numeric: [0, 1, 2, 3],
      },
    ],
  };
}
