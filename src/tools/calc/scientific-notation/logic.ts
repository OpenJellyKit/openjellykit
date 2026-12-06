import {
  eNotation,
  engineeringParts,
  figuresOf,
  orderOf,
  parseNumber,
  roundSignificant,
  scientificParts,
  siPrefix,
  timesTen,
  toPlain,
  withoutUncertainZeros,
} from '@/engines/decimal-notation';
import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { MAX_FIGURES, type Inputs } from './options';
import { s } from './strings';

export function notationReadout(inputs: Inputs): Readout {
  const parsed = parseNumber(inputs.number);
  let value = withoutUncertainZeros(parsed);
  const notes: string[] = [];
  if (inputs.precision === 'round') {
    const n = inputs.figures;
    if (!Number.isInteger(n) || n < 1 || n > MAX_FIGURES) {
      throw new ToolError(s.badFigures(MAX_FIGURES));
    }
    if (!parsed.isZero && figuresOf(parsed.value) < n) notes.push(s.padded);
    value = roundSignificant(parsed.value, n, 'half-up');
  } else if (parsed.sigFigs.min !== parsed.sigFigs.max) {
    const kept = timesTen(scientificParts(parsed.value));
    notes.push(s.uncertainNote(inputs.number.trim(), kept));
  }

  const sci = scientificParts(value);
  const eng = engineeringParts(value);
  const si = siPrefix(value);
  const plain = toPlain(value);
  if (plain && !plain.exact) notes.push(s.plainAmbiguous);
  const scientific = timesTen(sci);

  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.scientific, value: scientific },
        { label: s.eNotation, value: eNotation(sci) },
        { label: s.engineering, value: timesTen(eng) },
      ],
    },
    {
      kind: 'rows',
      title: s.allTitle,
      rows: [
        { label: s.scientific, value: scientific, mono: true, copy: true },
        { label: s.eNotation, value: eNotation(sci), mono: true, copy: true },
        { label: s.engineering, value: timesTen(eng), mono: true, copy: true },
        { label: s.engineeringE, value: eNotation(eng), mono: true, copy: true },
        si
          ? { label: s.si, value: s.siValue(si.mantissa, si.symbol), mono: true, copy: true }
          : { label: s.si, value: s.noSi },
        plain
          ? { label: s.plain, value: plain.text, mono: true, copy: true }
          : { label: s.plain, value: s.notShown },
        { label: s.order, value: String(orderOf(value)), mono: true },
        { label: s.figuresKept, value: String(figuresOf(value)), mono: true },
      ],
    },
    ...notes.map((text): ReadoutSection => ({ kind: 'note', tone: 'info', text })),
  ];
  return {
    summary: {
      tone: 'ok',
      text: parsed.isZero ? s.summaryZero : s.summary(inputs.number.trim(), scientific),
    },
    sections,
  };
}
