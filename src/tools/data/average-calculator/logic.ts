import {
  compensatedSum,
  decimalPlaces,
  formatDecimal,
  readNumber,
  snap,
  tidy,
} from '@/engines/decimal-numbers';
import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { MAX_CHARS, type Inputs } from './options';
import { s } from './strings';

export const MAX_VALUES = 100_000;
const MODES_SHOWN = 10;
const SEPARATORS = /[\s,;]+/u;

/** Splits a pasted list on commas, semicolons and whitespace and reads every item as a number. */
export function parseNumbers(text: string): number[] {
  const values: number[] = [];
  let position = 0;
  for (const token of text.split(SEPARATORS)) {
    if (token === '') continue;
    position += 1;
    if (position > MAX_VALUES) throw new ToolError(s.tooMany(MAX_VALUES));
    const value = readNumber(token);
    if (value === undefined) {
      const shown = [...token].length > 24 ? `${[...token].slice(0, 24).join('')}…` : token;
      throw new ToolError(s.notANumber(shown, position), { detail: s.notANumberDetail });
    }
    values.push(value);
  }
  return values;
}

export type Averages = {
  count: number;
  sum: number;
  mean: number;
  median: number;
  /** Positions (1-based) in the sorted list that the median is taken from. */
  medianPositions: [number] | [number, number];
  /** Most frequent values, smallest first; empty when none is more frequent than the rest. */
  modes: number[];
  modeCount: number;
  min: number;
  max: number;
  range: number;
};

export function averages(values: readonly number[]): Averages {
  const count = values.length;
  if (count === 0) throw new ToolError(s.enterNumbers, { detail: s.enterNumbersDetail });

  const raw = compensatedSum(values);
  if (!Number.isFinite(raw)) throw new ToolError(s.tooLarge, { detail: s.tooLargeDetail });
  let places = 0;
  for (const value of values) places = Math.max(places, decimalPlaces(value));
  const total = snap(raw, places);

  const sorted = Float64Array.from(values).sort();
  const at = (index: number) => sorted[index] ?? Number.NaN;
  const middle = Math.floor(count / 2);
  let median: number;
  let medianPositions: Averages['medianPositions'];
  if (count % 2 === 1) {
    median = at(middle);
    medianPositions = [middle + 1];
  } else {
    const low = at(middle - 1);
    const high = at(middle);
    // Halving each first keeps two values near the largest representable number finite.
    median = snap(low / 2 + high / 2, places + 1);
    medianPositions = [middle, middle + 1];
  }

  let modeCount = 0;
  let modes: number[] = [];
  const runLengths = new Set<number>();
  for (let start = 0; start < count;) {
    let end = start + 1;
    while (end < count && at(end) === at(start)) end += 1;
    const run = end - start;
    runLengths.add(run);
    if (run > modeCount) {
      modeCount = run;
      modes = [at(start)];
    } else if (run === modeCount) {
      modes.push(at(start));
    }
    start = end;
  }
  const distinct = runLengths.size === 1 && modes.length > 1;
  if (modeCount === 1 || distinct) modes = [];

  const min = at(0);
  const max = at(count - 1);
  return {
    count,
    sum: tidy(total),
    mean: tidy(total / count),
    median: tidy(median),
    medianPositions,
    modes: modes.map(tidy),
    modeCount,
    min: tidy(min),
    max: tidy(max),
    range: tidy(snap(max - min, places)),
  };
}

export function calculate(inputs: Inputs): Readout {
  const result = averages(parseNumbers(inputs.numbers));
  const exact = (value: number) => formatDecimal(value);
  const rounded = (value: number) =>
    formatDecimal(value, inputs.decimals === 'auto' ? 'auto' : Number(inputs.decimals));

  const shownModes = result.modes.slice(0, MODES_SHOWN).map(exact).join(', ');
  const modeText =
    result.modes.length === 0
      ? s.noMode
      : result.modes.length > MODES_SHOWN
        ? s.modesMore(shownModes, result.modes.length - MODES_SHOWN)
        : shownModes;

  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.mean, value: rounded(result.mean) },
        { label: s.median, value: rounded(result.median) },
        {
          label: s.mode,
          value: modeText,
          hint: result.modes.length === 0 ? s.noModeHint : s.modeHint(result.modeCount),
        },
        { label: s.count, value: exact(result.count) },
        { label: s.sum, value: exact(result.sum) },
      ],
    },
    {
      kind: 'rows',
      title: s.spread,
      rows: [
        { label: s.minimum, value: exact(result.min), mono: true },
        { label: s.maximum, value: exact(result.max), mono: true },
        { label: s.range, value: exact(result.range), mono: true },
      ],
    },
    {
      kind: 'rows',
      title: s.working,
      rows: [
        {
          label: s.meanFormula,
          value: `${exact(result.sum)} ÷ ${exact(result.count)} = ${exact(result.mean)}`,
          mono: true,
          copy: true,
        },
        {
          label: s.medianRule,
          value:
            result.medianPositions.length === 1
              ? s.medianOdd(result.medianPositions[0])
              : s.medianEven(result.medianPositions[0], result.medianPositions[1]),
        },
      ],
    },
  ];
  if (inputs.numbers.length >= MAX_CHARS) {
    sections.unshift({ kind: 'note', tone: 'warn', text: s.truncated(MAX_CHARS) });
  }
  return { sections };
}
