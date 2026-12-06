import { ToolError } from '@/lib/errors';
import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

/** Common US letter cut-offs, used for the table of other targets. */
export const LETTER_TARGETS: readonly [letter: string, percent: number][] = [
  ['A', 90],
  ['B', 80],
  ['C', 70],
  ['D', 60],
];

function checked(inputs: Inputs): { current: number; weight: number; target: number } {
  const { current, weight, target } = inputs;
  if (!Number.isFinite(current) || current < 0 || current > 200) {
    throw new ToolError(s.currentRange);
  }
  if (!Number.isFinite(weight) || weight <= 0 || weight > 100) throw new ToolError(s.weightRange);
  if (!Number.isFinite(target) || target < 0 || target > 200) throw new ToolError(s.targetRange);
  return { current, weight: weight / 100, target };
}

/** The final-exam score, in percent, that brings the course grade to `target`. */
export function requiredScore(current: number, weight: number, target: number): number {
  return (target - current * (1 - weight)) / weight;
}

/** The course grade, in percent, after a given score on the final. */
export function courseGrade(current: number, weight: number, finalScore: number): number {
  return current * (1 - weight) + finalScore * weight;
}

/**
 * Rounds a needed score up to the next tenth, so that scoring what is shown is
 * always enough. The small allowance keeps float noise from adding a tenth.
 */
export function roundUpTenth(value: number): number {
  return Math.ceil(value * 10 - 1e-9) / 10;
}

/** A figure the person typed, or one that follows from it exactly. */
const pct = (value: number) => s.percent(formatNumber(value, 2));
const neededText = (value: number) =>
  s.percent(formatFixed(value <= 0 ? 0 : roundUpTenth(value), 1));

function verdict(value: number): string {
  if (value <= 0) return s.secured;
  if (roundUpTenth(value) > 100) return s.impossible;
  return s.reachable;
}

export function calculate(inputs: Inputs): Readout {
  const { current, weight, target } = checked(inputs);
  const needed = requiredScore(current, weight, target);
  const targetText = pct(target);

  let summary: NonNullable<Readout['summary']>;
  if (needed <= 0) summary = { tone: 'ok', text: s.summarySecured(targetText) };
  else if (roundUpTenth(needed) > 100) {
    summary = { tone: 'warn', text: s.summaryOver(neededText(needed), targetText) };
  } else summary = { tone: 'ok', text: s.summaryNeed(neededText(needed), targetText) };

  const rows = LETTER_TARGETS.map(([letter, percent]) => {
    const value = requiredScore(current, weight, percent);
    return [s.letterTarget(letter, pct(percent)), neededText(value), verdict(value)];
  });
  if (!LETTER_TARGETS.some(([, percent]) => percent === target)) {
    const position = LETTER_TARGETS.findIndex(([, percent]) => percent < target);
    rows.splice(position === -1 ? rows.length : position, 0, [
      s.yourTarget(targetText),
      neededText(needed),
      verdict(needed),
    ]);
  }

  return {
    summary,
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.needed, value: neededText(needed) },
          { label: s.withFull, value: pct(courseGrade(current, weight, 100)), hint: s.courseGrade },
          { label: s.withZero, value: pct(courseGrade(current, weight, 0)), hint: s.courseGrade },
        ],
      },
      {
        kind: 'table',
        title: s.tableTitle,
        columns: [s.columnTarget, s.columnNeeded, s.columnVerdict],
        numeric: [1],
        rows,
      },
      { kind: 'note', tone: 'info', text: s.tableNote },
    ],
  };
}
