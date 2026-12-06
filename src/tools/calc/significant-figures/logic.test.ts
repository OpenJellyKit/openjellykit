import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { ToolError } from '@/lib/errors';
import type { Readout } from '@/lib/readout';
import { sigFigReadout } from './logic';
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

const run = (patch: Partial<Inputs>) => sigFigReadout({ ...defaultValues(fields), ...patch });

function rows(readout: Readout): string[] {
  const section = readout.sections.find((x) => x.kind === 'rows');
  return section?.kind === 'rows' ? section.rows.map((r) => r.value) : [];
}

function stats(readout: Readout): string[] {
  const section = readout.sections.find((x) => x.kind === 'stats');
  return section?.kind === 'stats' ? section.stats.map((r) => r.value) : [];
}

const notes = (readout: Readout) =>
  readout.sections.flatMap((x) => (x.kind === 'note' ? [x.text] : []));

describe('counting', () => {
  it('counts known examples', () => {
    const cases: [string, string][] = [
      ['0.004560', '4'],
      ['123.45', '5'],
      ['1002', '4'],
      ['0.0305', '3'],
      ['2.50', '3'],
      ['100.', '3'],
      ['6.022e23', '4'],
      ['5', '1'],
      ['1200', '2 to 4'],
      ['-0.00700', '3'],
    ];
    for (const [text, count] of cases)
      expect([text, stats(run({ number: text }))[0]]).toEqual([text, count]);
  });

  it('summarises, including ranges and zero', () => {
    expect(run({}).summary?.text).toBe(s.summary(4));
    expect(run({ number: '7' }).summary?.text).toBe(s.summary(1));
    const range = run({ number: '45000' });
    expect(range.summary?.text).toBe(s.summaryRange(2, 5));
    expect(notes(range)).toContain(s.uncertainNote(3));
    const zero = run({ number: '0.00' });
    expect(zero.summary?.text).toBe(s.summaryZero);
    expect(notes(zero)).toContain(s.zeroNote);
  });

  it('highlights only the significant digits', () => {
    const section = run({ number: '0.004560' }).sections[1];
    expect(section?.kind === 'segments' && section.segments).toEqual([
      { text: '0' },
      { text: '.' },
      { text: '00' },
      { text: '4560', tone: 'hit' },
    ]);
  });

  it('reports decimal places for plain numbers only', () => {
    expect(stats(run({ number: '0.004560' }))).toEqual(['4', '6']);
    expect(stats(run({ number: '4.560e-3' }))).toEqual(['4']);
  });
});

describe('rounding', () => {
  it('rounds to the chosen number of figures in every notation', () => {
    expect(rows(run({}))).toEqual(['0.0046', '4.6 × 10⁻³', '4.6e-3']);
    expect(rows(run({ number: '3.14159', figures: 3 }))).toEqual(['3.14', '3.14 × 10⁰', '3.14e0']);
    expect(rows(run({ number: '1.005', figures: 3 }))[0]).toBe('1.01');
    expect(rows(run({ number: '2.5', figures: 1, mode: 'half-even' }))[0]).toBe('2');
    expect(rows(run({ number: '2.5', figures: 1 }))[0]).toBe('3');
  });

  it('pads and flags precision plain notation cannot show', () => {
    const padded = run({ number: '2', figures: 3 });
    expect(rows(padded)[0]).toBe('2.00');
    expect(notes(padded)).toContain(s.padded);
    const hidden = run({ number: '1.2e4', figures: 3 });
    expect(rows(hidden)).toEqual(['12000', '1.20 × 10⁴', '1.20e4']);
    expect(notes(hidden)).toContain(s.plainAmbiguous);
    expect(rows(run({ number: '999.7', figures: 3 }))).toEqual(['1000', '1.00 × 10³', '1.00e3']);
    expect(rows(run({ number: '999.7', figures: 4 }))[0]).toBe('999.7');
    expect(rows(run({ number: '999.96', figures: 4 }))[0]).toBe('1000.');
  });

  it('says when the decimal is too long to write out', () => {
    expect(rows(run({ number: '1e5000', figures: 2 }))[0]).toBe(s.notShown);
  });

  it('refuses bad input', () => {
    expect(errorOf(() => run({ number: 'abc' })).message).toContain('“abc”');
    expect(errorOf(() => run({ number: '' })).message).toBe('Enter a number.');
    expect(errorOf(() => run({ figures: 0 })).message).toBe(s.badFigures(50));
    expect(errorOf(() => run({ figures: 51 })).message).toBe(s.badFigures(50));
    expect(errorOf(() => run({ figures: 2.5 })).message).toBe(s.badFigures(50));
  });
});
