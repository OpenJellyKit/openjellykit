import {
  compensatedSum,
  decimalPlaces,
  decimalSum,
  formatDecimal,
  readNumber,
  snap,
  tidy,
} from '@/engines/decimal-numbers';
import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { MAX_CHARS, type Inputs } from './options';
import { s } from './strings';

export const MAX_ITEMS = 50_000;
/** Rows listed in the breakdown table; the result always uses every item. */
export const ROWS_SHOWN = 100;

const LINES = /\r\n|\r|\n/;
const SPACES = /\s+/u;

/**
 * Splits a line into fields on the first of tab, semicolon or comma that it contains, and on
 * spaces only when it has none of them. A comma inside a space-separated line would otherwise
 * turn "Math 1,200 3" into a name "Math 1" and a value of 200 without a word of warning.
 */
function splitLine(line: string): string[] {
  const delimiter = ['\t', ';', ','].find((candidate) => line.includes(candidate));
  const fields = delimiter === undefined ? line.split(SPACES) : line.split(delimiter);
  return fields.map((field) => field.trim()).filter((field) => field !== '');
}
const DIGIT = /[0-9]/;

export type Item = {
  /** The name written before the numbers, or empty. */
  label: string;
  /** 1-based line number in the input. */
  line: number;
  value: number;
  weight: number;
};

/** A trailing percent sign is allowed, so "Exam 85 40%" reads as value 85, weight 40. */
function readAmount(token: string): number | undefined {
  return readNumber(token.endsWith('%') ? token.slice(0, -1) : token);
}

/**
 * Reads one item per line: an optional name, then the value, then the weight. A first line
 * with no digits in it is a header pasted from a spreadsheet and is skipped.
 */
export function parseItems(text: string): Item[] {
  const items: Item[] = [];
  let seenContent = false;
  const lines = text.split(LINES);
  for (let index = 0; index < lines.length; index += 1) {
    const line = index + 1;
    const tokens = splitLine(lines[index] ?? '');
    if (tokens.length === 0) continue;
    const first = !seenContent;
    seenContent = true;
    if (first && !DIGIT.test(lines[index] ?? '')) continue;

    const value = readAmount(tokens.at(-2) ?? '');
    const weight = readAmount(tokens.at(-1) ?? '');
    if (tokens.length < 2 || value === undefined || weight === undefined) {
      throw new ToolError(s.needsTwo(line), { detail: s.needsTwoDetail });
    }
    const labelTokens = tokens.slice(0, -2);
    if (labelTokens.length > 0 && labelTokens.every((token) => readAmount(token) !== undefined)) {
      throw new ToolError(s.tooManyNumbers(line), { detail: s.tooManyNumbersDetail });
    }
    if (weight < 0) {
      throw new ToolError(s.negativeWeight(line), { detail: s.negativeWeightDetail });
    }
    if (items.length >= MAX_ITEMS) throw new ToolError(s.tooMany(MAX_ITEMS));
    items.push({
      label: labelTokens.join(' ').replace(/\s+/gu, ' '),
      line,
      value,
      weight: weight === 0 ? 0 : weight,
    });
  }
  return items;
}

export type WeightedResult = {
  count: number;
  weightedSum: number;
  totalWeight: number;
  mean: number;
  /** The ordinary mean of the values, every item counted once. */
  plainMean: number;
};

export function weightedAverage(items: readonly Item[]): WeightedResult {
  if (items.length === 0) throw new ToolError(s.enterPairs, { detail: s.enterPairsDetail });

  let productPlaces = 0;
  const products: number[] = [];
  const weights: number[] = [];
  const values: number[] = [];
  for (const item of items) {
    products.push(item.value * item.weight);
    weights.push(item.weight);
    values.push(item.value);
    // A product of decimals has as many places as its two factors together.
    productPlaces = Math.max(productPlaces, decimalPlaces(item.value) + decimalPlaces(item.weight));
  }

  const weightedSum = snap(compensatedSum(products), productPlaces);
  const totalWeight = decimalSum(weights);
  const valueSum = decimalSum(values);
  if (![weightedSum, totalWeight, valueSum].every(Number.isFinite)) {
    throw new ToolError(s.tooLarge, { detail: s.tooLargeDetail });
  }
  if (totalWeight === 0) throw new ToolError(s.zeroWeight, { detail: s.zeroWeightDetail });

  return {
    count: items.length,
    weightedSum: tidy(weightedSum),
    totalWeight: tidy(totalWeight),
    mean: tidy(weightedSum / totalWeight),
    plainMean: tidy(valueSum / items.length),
  };
}

export function calculate(inputs: Inputs): Readout {
  const items = parseItems(inputs.pairs);
  const result = weightedAverage(items);
  const exact = (value: number) => formatDecimal(value);
  const rounded = (value: number) =>
    formatDecimal(value, inputs.decimals === 'auto' ? 'auto' : Number(inputs.decimals));

  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.weightedMean, value: rounded(result.mean) },
        { label: s.totalWeight, value: exact(result.totalWeight) },
        { label: s.items, value: exact(result.count) },
        { label: s.plainMean, value: rounded(result.plainMean), hint: s.plainMeanHint },
      ],
    },
    {
      kind: 'rows',
      title: s.working,
      rows: [
        { label: s.weightedSum, value: exact(result.weightedSum), mono: true },
        { label: s.totalWeight, value: exact(result.totalWeight), mono: true },
        {
          label: s.division,
          value: `${exact(result.weightedSum)} ÷ ${exact(result.totalWeight)} = ${exact(result.mean)}`,
          mono: true,
          copy: true,
        },
      ],
    },
    {
      kind: 'table',
      title: s.breakdown,
      columns: [s.item, s.value, s.weight, s.share],
      numeric: [1, 2, 3],
      rows: items
        .slice(0, ROWS_SHOWN)
        .map((item) => [
          item.label || s.unnamed(item.line),
          exact(item.value),
          exact(item.weight),
          s.percent(formatDecimal((item.weight / result.totalWeight) * 100, 1)),
        ]),
    },
  ];
  if (items.length > ROWS_SHOWN) {
    sections.push({ kind: 'note', tone: 'info', text: s.moreRows(ROWS_SHOWN, items.length) });
  }
  if (inputs.pairs.length >= MAX_CHARS) {
    sections.unshift({ kind: 'note', tone: 'warn', text: s.truncated(MAX_CHARS) });
  }
  return { sections };
}
