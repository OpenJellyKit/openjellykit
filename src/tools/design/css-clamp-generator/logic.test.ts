import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { buildClamp, clampReadout, previewWidths } from './logic';
import { fields, type Inputs } from './options';

const base: Inputs = { ...defaultValues(fields) };

function sectionText(inputs: Inputs): string {
  return JSON.stringify(clampReadout(inputs));
}

describe('buildClamp', () => {
  it('computes the default 16px to 32px between 360px and 1280px', () => {
    // slope = 16 / 920 = 0.0173913 → 1.7391vw; intercept = 16 − 6.2609 = 9.7391px = 0.6087rem
    const { clamp, declaration } = buildClamp(base);
    expect(declaration).toBe('clamp(1rem, 0.6087rem + 1.7391vw, 2rem)');
    expect(clamp.slope).toBeCloseTo(16 / 920, 12);
  });

  it('writes a declaration for a chosen property', () => {
    expect(buildClamp({ ...base, property: 'font-size' }).declaration).toBe(
      'font-size: clamp(1rem, 0.6087rem + 1.7391vw, 2rem);',
    );
    expect(buildClamp({ ...base, property: 'max-width', output: 'px' }).declaration).toBe(
      'max-width: clamp(16px, 9.7391px + 1.7391vw, 32px);',
    );
  });

  it('reads sizes given in rem', () => {
    const rem = buildClamp({ ...base, sizeUnit: 'rem', small: 1, large: 2 });
    expect(rem.declaration).toBe(buildClamp(base).declaration);
    const root20 = buildClamp({ ...base, sizeUnit: 'rem', small: 1, large: 2, root: 20 });
    // 20px to 40px: slope 20 / 920 → 2.1739vw; intercept 20 − 7.8261 = 12.1739px = 0.6087rem
    expect(root20.declaration).toBe('clamp(1rem, 0.6087rem + 2.1739vw, 2rem)');
    expect(root20.clamp.minPx).toBe(20);
  });

  it('lists the size at both chosen widths and the common ones, in order', () => {
    const { widths } = buildClamp({ ...base, minViewport: 400, maxViewport: 1200 });
    const viewports = widths.map((row) => row.viewport);
    expect(viewports).toEqual([320, 375, 390, 400, 768, 1024, 1200, 1280, 1440, 1920]);
    expect(widths.find((row) => row.viewport === 400)!.px).toBeCloseTo(16, 10);
    expect(widths.find((row) => row.viewport === 1200)!.px).toBeCloseTo(32, 10);
    expect(widths[0]!.px).toBe(16);
    expect(widths.at(-1)!.px).toBe(32);
  });

  it('does not repeat a chosen width that is already in the list', () => {
    const viewports = buildClamp(base).widths.map((row) => row.viewport);
    expect(viewports.filter((width) => width === 1280)).toHaveLength(1);
  });

  it('reports impossible input in words', () => {
    expect(() => buildClamp({ ...base, maxViewport: 360 })).toThrow(
      'The maximum viewport width must be larger than the minimum.',
    );
    expect(() => buildClamp({ ...base, root: 0 })).toThrow(
      'The root font size must be greater than zero.',
    );
    expect(() => buildClamp({ ...base, small: Number.NaN })).toThrow(
      'Every value must be a number.',
    );
  });
});

describe('previewWidths', () => {
  it('gives the two chosen widths and the midpoint', () => {
    const rows = previewWidths(base);
    expect(rows.map((row) => row.viewport)).toEqual([360, 820, 1280]);
    expect(rows[0]!.px).toBeCloseTo(16, 10);
    expect(rows[1]!.px).toBeCloseTo(24, 10);
    expect(rows[2]!.px).toBeCloseTo(32, 10);
  });
});

describe('clampReadout', () => {
  it('summarises growth and shrinking', () => {
    expect(clampReadout(base).summary?.text).toBe(
      'Grows from 1rem at 360px wide to 2rem at 1280px wide.',
    );
    expect(clampReadout({ ...base, small: 32, large: 16, output: 'px' }).summary?.text).toBe(
      'Shrinks from 32px at 360px wide to 16px at 1280px wide.',
    );
  });

  it('collapses equal sizes', () => {
    const readout = clampReadout({ ...base, small: 20, large: 20 });
    expect(readout.summary?.text).toBe('Stays at 1.25rem at every width, so no clamp() is needed.');
    expect(readout.sections.some((section) => section.kind === 'rows')).toBe(false);
  });

  it('warns about zoom only for a font size that grows more than 2.5 times', () => {
    expect(sectionText({ ...base, property: 'font-size', small: 16, large: 40 })).not.toContain(
      'WCAG 1.4.4',
    );
    expect(sectionText({ ...base, property: 'font-size', small: 16, large: 48 })).toContain(
      'The large size is 3 times the small one.',
    );
    expect(sectionText({ ...base, property: 'font-size', small: 0, large: 48 })).toContain(
      'The large size is ∞ times',
    );
    expect(sectionText({ ...base, property: 'padding', small: 16, large: 64 })).not.toContain(
      'WCAG',
    );
  });

  it('explains the rem assumption only when writing rem', () => {
    expect(sectionText(base)).toContain('1rem = 16px');
    expect(sectionText({ ...base, output: 'px' })).not.toContain('1rem =');
  });

  it('handles the largest values the form allows', () => {
    const readout = clampReadout({
      ...base,
      small: 0,
      large: 100000,
      minViewport: 1,
      maxViewport: 100000,
    });
    expect(readout.sections[0]).toMatchObject({ kind: 'code' });
  });
});
