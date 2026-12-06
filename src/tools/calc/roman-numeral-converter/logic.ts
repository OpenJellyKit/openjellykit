import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

/** Values in descending order, with the six subtractive pairs in their places. */
const TABLE: readonly [string, number][] = [
  ['M', 1000],
  ['CM', 900],
  ['D', 500],
  ['CD', 400],
  ['C', 100],
  ['XC', 90],
  ['L', 50],
  ['XL', 40],
  ['X', 10],
  ['IX', 9],
  ['V', 5],
  ['IV', 4],
  ['I', 1],
];

const LETTERS: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };

/* The Unicode "Roman numeral" characters (U+2160 to U+217F), spelled with plain letters. */
const UNICODE_NUMERALS = 'I II III IV V VI VII VIII IX X XI XII L C D M'.split(' ');

const STANDARD = /^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/;

/** Splits a number into its numeral parts: 1994 → M, CM, XC, IV. */
export function romanParts(value: number): [string, number][] {
  if (!Number.isInteger(value)) throw new ToolError(s.wholeOnly);
  if (value === 0) throw new ToolError(s.zero, { detail: s.zeroDetail });
  if (value < 0) throw new ToolError(s.wholeOnly);
  if (value > 3999) throw new ToolError(s.tooLarge, { detail: s.tooLargeDetail });
  const parts: [string, number][] = [];
  let rest = value;
  for (const [symbol, amount] of TABLE) {
    while (rest >= amount) {
      parts.push([symbol, amount]);
      rest -= amount;
    }
  }
  return parts;
}

export function toRoman(value: number): string {
  return romanParts(value)
    .map(([symbol]) => symbol)
    .join('');
}

/** Upper-cases a numeral and replaces the Unicode numeral characters with letters. */
export function normalizeNumeral(text: string): string {
  let result = '';
  for (const character of text.replace(/\s/g, '')) {
    const code = character.codePointAt(0) ?? 0;
    if (code >= 0x2160 && code <= 0x217f) result += UNICODE_NUMERALS[(code - 0x2160) % 16] ?? '';
    else result += character.toUpperCase();
  }
  return result;
}

export type ParsedNumeral = {
  value: number;
  numeral: string;
  standard: boolean;
};

/**
 * Reads a numeral by the usual rule (a letter before a larger one is
 * subtracted) and says whether it was written in the standard form.
 */
export function fromRoman(text: string): ParsedNumeral {
  const numeral = normalizeNumeral(text);
  if (numeral === '') throw new ToolError(s.enterSomething);
  if (numeral.length > 20) throw new ToolError(s.numeralTooLong);
  const values: number[] = [];
  for (const character of numeral) {
    const value = LETTERS[character];
    if (value === undefined) {
      throw new ToolError(s.notANumeral(character), { detail: s.numeralLetters });
    }
    values.push(value);
  }
  let total = 0;
  values.forEach((value, index) => {
    const next = values[index + 1] ?? 0;
    total += value < next ? -value : value;
  });
  if (total > 3999) throw new ToolError(s.numeralTooLarge);
  if (total <= 0) throw new ToolError(s.zero, { detail: s.zeroDetail });
  return { value: total, numeral, standard: STANDARD.test(numeral) };
}

export function calculate(inputs: Inputs): Readout {
  const text = inputs.input.trim();
  if (text === '') throw new ToolError(s.enterSomething);

  if (/^[+-]?[\d.,]*\d[\d.,]*$/.test(text)) {
    const value = Number(text.replace(/,/g, ''));
    const parts = romanParts(value);
    const numeral = parts.map(([symbol]) => symbol).join('');
    return {
      sections: [
        {
          kind: 'stats',
          stats: [
            { label: s.romanNumeral, value: numeral },
            { label: s.number, value: String(value) },
          ],
        },
        partsTable(parts, value),
      ],
    };
  }

  const parsed = fromRoman(text);
  const standard = toRoman(parsed.value);
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.number, value: String(parsed.value) },
        { label: s.standardForm, value: standard },
      ],
    },
  ];
  if (!parsed.standard) {
    sections.push({ kind: 'note', tone: 'warn', text: s.notStandard(parsed.numeral, standard) });
  }
  sections.push(partsTable(romanParts(parsed.value), parsed.value));
  return { sections };
}

function partsTable(parts: [string, number][], total: number): ReadoutSection {
  return {
    kind: 'table',
    title: s.sum(parts.map(([, amount]) => amount).join(' + '), String(total)),
    columns: [s.part, s.value],
    rows: parts.map(([symbol, amount]) => [symbol, String(amount)]),
    numeric: [1],
  };
}
