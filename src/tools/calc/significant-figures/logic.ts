import {
  eNotation,
  figuresOf,
  parseNumber,
  roundSignificant,
  scientificParts,
  timesTen,
  toPlain,
} from '@/engines/decimal-notation';
import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutSection, ReadoutStat } from '@/lib/readout';
import { MAX_FIGURES, type Inputs } from './options';
import { s } from './strings';

export function sigFigReadout(inputs: Inputs): Readout {
  const parsed = parseNumber(inputs.number);
  const n = inputs.figures;
  if (!Number.isInteger(n) || n < 1 || n > MAX_FIGURES)
    throw new ToolError(s.badFigures(MAX_FIGURES));
  const { sigFigs, isZero, value } = parsed;
  const ambiguous = sigFigs.min !== sigFigs.max;

  const stats: ReadoutStat[] = [
    {
      label: s.count,
      value: ambiguous ? s.countRange(sigFigs.min, sigFigs.max) : String(sigFigs.max),
    },
  ];
  if (!parsed.scientific) {
    stats.push({ label: s.decimalPlaces, value: String(Math.max(0, -value.exponent)) });
  }

  const sections: ReadoutSection[] = [
    { kind: 'stats', stats },
    {
      kind: 'segments',
      title: s.digitsTitle,
      mono: true,
      segments: parsed.marks.map((mark) =>
        mark.role === 'significant' ? { text: mark.text, tone: 'hit' } : { text: mark.text },
      ),
    },
    { kind: 'note', tone: 'info', text: isZero ? s.zeroNote : s.legend },
  ];
  if (ambiguous) {
    sections.push({ kind: 'note', tone: 'warn', text: s.uncertainNote(sigFigs.max - sigFigs.min) });
  }

  const rounded = roundSignificant(value, n, inputs.mode);
  const plain = toPlain(rounded);
  const parts = scientificParts(rounded);
  sections.push({
    kind: 'rows',
    title: s.roundedTitle(n),
    rows: [
      {
        label: s.plain,
        value: plain?.text ?? s.notShown,
        mono: plain !== undefined,
        copy: plain !== undefined,
      },
      { label: s.scientific, value: timesTen(parts), mono: true, copy: true },
      { label: s.eNotation, value: eNotation(parts), mono: true, copy: true },
    ],
  });
  if (plain && !plain.exact) sections.push({ kind: 'note', tone: 'info', text: s.plainAmbiguous });
  if (!isZero && figuresOf(value) < n)
    sections.push({ kind: 'note', tone: 'info', text: s.padded });

  const summary = isZero
    ? s.summaryZero
    : ambiguous
      ? s.summaryRange(sigFigs.min, sigFigs.max)
      : s.summary(sigFigs.max);
  return { summary: { tone: 'ok', text: summary }, sections };
}
