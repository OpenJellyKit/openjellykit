import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { ToolError } from '@/lib/errors';
import type { Readout } from '@/lib/readout';
import { notationReadout } from './logic';
import { fields, type Inputs } from './options';
import { s } from './strings';

function errorOf(run: () => unknown): ToolError {
  try {
    run();
  } catch (error) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

const run = (patch: Partial<Inputs>) => notationReadout({ ...defaultValues(fields), ...patch });

function all(readout: Readout): Record<string, string> {
  const section = readout.sections.find((x) => x.kind === 'rows');
  return section?.kind === 'rows'
    ? Object.fromEntries(section.rows.map((r) => [r.label, r.value]))
    : {};
}

const notes = (readout: Readout) =>
  readout.sections.flatMap((x) => (x.kind === 'note' ? [x.text] : []));

describe('notationReadout', () => {
  it('converts the sample to every notation', () => {
    const readout = run({});
    expect(readout.summary?.text).toBe(s.summary('0.000045', '4.5 × 10⁻⁵'));
    expect(all(readout)).toEqual({
      [s.scientific]: '4.5 × 10⁻⁵',
      [s.eNotation]: '4.5e-5',
      [s.engineering]: '45 × 10⁻⁶',
      [s.engineeringE]: '45e-6',
      [s.si]: '45 µ',
      [s.plain]: '0.000045',
      [s.order]: '-5',
      [s.figuresKept]: '2',
    });
  });

  it('converts from scientific notation back to a decimal', () => {
    expect(all(run({ number: '6.02214076 × 10^23' }))[s.plain]).toBe('602214076000000000000000');
    expect(all(run({ number: '1.6e-19' }))[s.plain]).toBe('0.00000000000000000016');
    expect(all(run({ number: '3.0 × 10⁸' }))).toMatchObject({
      [s.scientific]: '3.0 × 10⁸',
      [s.engineering]: '300 × 10⁶',
      [s.si]: '300 M',
      [s.figuresKept]: '2',
    });
    expect(all(run({ number: '-2.5E3' }))[s.plain]).toBe('-2500');
  });

  it('keeps significant zeros and drops ambiguous ones with a note', () => {
    expect(all(run({ number: '0.002500' }))[s.scientific]).toBe('2.500 × 10⁻³');
    const ambiguous = run({ number: '1200' });
    expect(all(ambiguous)[s.scientific]).toBe('1.2 × 10³');
    expect(notes(ambiguous)).toEqual([s.uncertainNote('1200', '1.200 × 10³')]);
    expect(all(run({ number: '1200.' }))[s.scientific]).toBe('1.200 × 10³');
  });

  it('rounds to a chosen number of figures', () => {
    const rounded = run({ number: '299792458', precision: 'round', figures: 3 });
    expect(all(rounded)).toMatchObject({
      [s.scientific]: '3.00 × 10⁸',
      [s.plain]: '300000000',
    });
    expect(notes(rounded)).toEqual([s.plainAmbiguous]);
    const padded = run({ number: '5', precision: 'round', figures: 3 });
    expect(all(padded)[s.plain]).toBe('5.00');
    expect(notes(padded)).toEqual([s.padded]);
  });

  it('handles zero, extremes and missing SI prefixes', () => {
    expect(run({ number: '0' }).summary?.text).toBe(s.summaryZero);
    expect(all(run({ number: '0' }))[s.scientific]).toBe('0');
    const huge = all(run({ number: '1e5000' }));
    expect(huge[s.scientific]).toBe('1 × 10⁵⁰⁰⁰');
    expect(huge[s.plain]).toBe(s.notShown);
    expect(huge[s.si]).toBe(s.noSi);
    expect(all(run({ number: '7' }))[s.si]).toBe('7');
  });

  it('refuses bad input', () => {
    expect(errorOf(() => run({ number: '4.5 × 10' })).message).toContain('is not a number');
    expect(errorOf(() => run({ number: '' })).message).toBe('Enter a number.');
    expect(errorOf(() => run({ precision: 'round', figures: 0 })).message).toBe(s.badFigures(30));
    expect(errorOf(() => run({ precision: 'round', figures: 31 })).message).toBe(s.badFigures(30));
  });
});
