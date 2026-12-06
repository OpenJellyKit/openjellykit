/**
 * A structured result: what inspectors and calculators hand to the UI.
 *
 * `logic.ts` can build one of these with no knowledge of React, and the
 * <Readout> component in @/ui renders it consistently everywhere.
 */

export type Tone = 'neutral' | 'ok' | 'warn' | 'danger' | 'info';

export type ReadoutStat = {
  label: string;
  value: string;
  /** Small line under the value. */
  hint?: string;
};

export type ReadoutRow = {
  label: string;
  value: string;
  /** Monospace value: ids, hashes, numbers that should align. */
  mono?: boolean;
  /** Show a copy button for the value. */
  copy?: boolean;
  tone?: Tone;
  hint?: string;
};

export type ReadoutSegment = {
  text: string;
  /** `hit` highlights a match; `add` and `remove` are for comparisons. */
  tone?: 'hit' | 'add' | 'remove';
};

export type ReadoutSection =
  /** A grid of headline figures. The first stat is the most prominent. */
  | { kind: 'stats'; title?: string; stats: ReadoutStat[] }
  /** Label and value pairs. */
  | { kind: 'rows'; title?: string; rows: ReadoutRow[] }
  /** A block of preformatted text with a copy button. */
  | { kind: 'code'; title?: string; text: string; wrap?: boolean }
  /** A data table. `numeric` lists the column indexes to right-align. */
  | { kind: 'table'; title?: string; columns: string[]; rows: string[][]; numeric?: number[] }
  /** Running text with highlighted spans: matches, insertions, deletions. */
  | { kind: 'segments'; title?: string; segments: ReadoutSegment[]; mono?: boolean }
  /** A sentence of guidance or a caveat. */
  | { kind: 'note'; tone: Tone; text: string };

export type Readout = {
  /** One-line verdict shown at the top and announced to screen readers. */
  summary?: { tone: Tone; text: string };
  sections: ReadoutSection[];
};
