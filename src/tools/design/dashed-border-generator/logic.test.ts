import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import {
  backgroundImage,
  borderCss,
  borderOf,
  borderSvgFile,
  dashPattern,
  isInvisible,
  isSolid,
  previewBox,
} from './logic';
import { fields, type Options } from './options';

const base: Options = defaultValues(fields);

describe('dashPattern', () => {
  it('keeps flat dashes exactly as set', () => {
    expect(dashPattern({ ...base, dash: 14, gap: 8, cap: 'butt' })).toEqual({
      dash: 14,
      gap: 8,
      period: 22,
    });
  });

  it('takes the reach of round and square ends off the dash, keeping the repeat', () => {
    // A 3 px line is drawn 6 px wide; each end reaches 3 px past the dash.
    expect(dashPattern({ ...base, width: 3, dash: 14, gap: 8, cap: 'round' })).toEqual({
      dash: 8,
      gap: 14,
      period: 22,
    });
    expect(dashPattern({ ...base, width: 3, dash: 14, gap: 8, cap: 'square' }).period).toBe(22);
  });

  it('makes dots from zero-length round dashes', () => {
    expect(dashPattern({ ...base, width: 4, dash: 0, gap: 10, cap: 'round' })).toEqual({
      dash: 0,
      gap: 10,
      period: 10,
    });
  });

  it('forces values into range', () => {
    expect(borderOf({ ...base, width: 999, dash: -5, gap: Number.NaN, radius: 1e6 })).toEqual({
      width: 24,
      dash: 0,
      gap: 8,
      radius: 120,
      duration: 1,
    });
  });
});

describe('isSolid and isInvisible', () => {
  it('a pattern with no gap is a solid line', () => {
    expect(isSolid({ ...base, gap: 0, cap: 'butt' })).toBe(true);
    expect(borderSvgFile({ ...base, gap: 0, cap: 'butt' })).toContain('stroke-dasharray="none"');
  });

  it('flat dashes of length 0 draw nothing', () => {
    expect(isInvisible({ ...base, dash: 0, cap: 'butt' })).toBe(true);
    expect(isInvisible({ ...base, dash: 0, cap: 'round' })).toBe(false);
    expect(isInvisible(base)).toBe(false);
  });
});

describe('borderSvgFile', () => {
  it('draws a doubled stroke around the whole box', () => {
    expect(borderSvgFile(base)).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">' +
        '<rect width="100%" height="100%" fill="none" rx="12" ry="12" stroke="#0b7c78" ' +
        'stroke-width="6" stroke-dasharray="14 8" stroke-linecap="butt"/></svg>',
    );
  });

  it('animates the offset by one repeat, either way', () => {
    const svg = borderSvgFile({ ...base, animate: true, duration: 1.5 });
    expect(svg).toContain(
      '<animate attributeName="stroke-dashoffset" values="0;-22" dur="1.5s" repeatCount="indefinite"/></rect>',
    );
    expect(borderSvgFile({ ...base, animate: true, reverse: true })).toContain('values="0;22"');
  });

  it('does not animate a solid line', () => {
    expect(borderSvgFile({ ...base, animate: true, gap: 0 })).not.toContain('<animate');
  });
});

describe('backgroundImage and borderCss', () => {
  it('wraps the SVG in an escaped data URI', () => {
    const value = backgroundImage(base);
    expect(value.startsWith('url("data:image/svg+xml,%3Csvg ')).toBe(true);
    expect(value).toContain('stroke=%22%230b7c78%22');
    expect(value.endsWith('")')).toBe(true);
    expect(value.slice(5, -2)).not.toMatch(/[<>#"]/);
  });

  it('writes the radius and the image', () => {
    const css = borderCss(base);
    expect(css).toContain('border-radius: 12px;');
    expect(css).toContain('background-image: url("data:image/svg+xml,');
    expect(css).not.toContain('prefers-reduced-motion');
  });

  it('adds a still version for people who ask for less motion', () => {
    const css = borderCss({ ...base, animate: true });
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    const [moving, still] = css.split('@media');
    expect(moving).toContain('animate');
    expect(still).not.toContain('animate');
  });
});

describe('previewBox', () => {
  it('rounds and limits the preview size', () => {
    expect(previewBox({ ...base, boxWidth: 99.6, boxHeight: 5000 })).toEqual({
      width: 100,
      height: 800,
    });
  });
});
