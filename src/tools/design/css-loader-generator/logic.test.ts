import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { buildCss, buildHtml, childCount } from './logic';
import { fields, type Options } from './options';

const base: Options = defaultValues(fields);
const at = (patch: Partial<Options>): Options => ({ ...base, ...patch });
const STYLES: Options['style'][] = ['ring', 'dual-ring', 'dots', 'bars', 'pulse', 'progress'];

const balanced = (css: string) => css.split('{').length === css.split('}').length;

describe('buildCss', () => {
  it('writes the classic spinning ring', () => {
    const css = buildCss(
      at({ style: 'ring', size: 48, thickness: 5, color: '#2563EB', track: '#dbeafe', speed: 1 }),
    );
    expect(css).toContain('width: 48px;');
    expect(css).toContain('border: 5px solid #dbeafe;');
    expect(css).toContain('border-top-color: #2563eb;');
    expect(css).toContain('animation: loader-spin 1s linear infinite;');
    expect(css).toContain('@keyframes loader-spin {\n  to {\n    transform: rotate(360deg);');
  });

  it('colors the top and bottom of a double ring, on a clear track', () => {
    const css = buildCss(at({ style: 'dual-ring' }));
    expect(css).toContain('solid transparent;');
    expect(css).toContain('border-top-color:');
    expect(css).toContain('border-bottom-color:');
  });

  it('keeps a hole in the ring however thick it is asked to be', () => {
    expect(buildCss(at({ style: 'ring', size: 16, thickness: 24 }))).toContain('border: 7px solid');
  });

  it('staggers the dots by a share of the cycle', () => {
    const css = buildCss(at({ style: 'dots', speed: 1.5 }));
    expect(css).toContain('.loader > span:nth-child(2) {\n  animation-delay: 0.24s;');
    expect(css).toContain('.loader > span:nth-child(3) {\n  animation-delay: 0.48s;');
  });

  it('staggers four bars', () => {
    const css = buildCss(at({ style: 'bars', speed: 1 }));
    expect(css).toContain('nth-child(4) {\n  animation-delay: 0.36s;');
    expect(css).not.toContain('nth-child(5)');
  });

  it('slides a progress bar across its whole track', () => {
    const css = buildCss(at({ style: 'progress', thickness: 4 }));
    expect(css).toContain('.loader::before {');
    expect(css).toContain('height: 4px;');
    expect(css).toContain('translateX(250%)');
  });

  it('slows every style down threefold for reduced motion', () => {
    for (const style of STYLES) {
      const css = buildCss(at({ style, speed: 0.8 }));
      expect(css).toMatch(
        /@media \(prefers-reduced-motion: reduce\) \{[^}]*animation-duration: 2\.4s;/,
      );
    }
  });

  it('produces balanced CSS for every style', () => {
    for (const style of STYLES) expect(balanced(buildCss(at({ style })))).toBe(true);
  });

  it('names classes and keyframes after the class it is given', () => {
    const css = buildCss(at({ style: 'pulse' }), 'preview-x');
    expect(css).toContain('.preview-x {');
    expect(css).toContain('@keyframes preview-x-pulse');
    expect(css).not.toMatch(/\.loader\b/);
  });

  it('refuses a class name that could break out of the selector', () => {
    expect(() => buildCss(base, 'x{}body')).toThrow();
  });

  it('clamps hostile numbers', () => {
    const css = buildCss(at({ size: Number.NaN, speed: -4 }));
    expect(css).toContain('width: 16px;');
    expect(css).toContain('0.3s linear');
  });
});

describe('buildHtml', () => {
  it('writes an empty status element for single-element styles', () => {
    expect(buildHtml(at({ style: 'ring', label: 'Loading' }), 'Loading')).toBe(
      '<div class="loader" role="status" aria-label="Loading"></div>',
    );
  });

  it('adds one span per dot or bar', () => {
    expect(buildHtml(at({ style: 'dots' }), 'x').match(/<span><\/span>/g)).toHaveLength(3);
    expect(buildHtml(at({ style: 'bars' }), 'x').match(/<span><\/span>/g)).toHaveLength(4);
    expect(childCount('progress')).toBe(0);
  });

  it('escapes the label and keeps Unicode', () => {
    expect(buildHtml(at({ label: '"><script>é 加载中' }), 'x')).toContain(
      'aria-label="&quot;&gt;&lt;script&gt;é 加载中"',
    );
  });

  it('uses the fallback label when the field is blank', () => {
    expect(buildHtml(at({ label: '   ' }), 'Loading')).toContain('aria-label="Loading"');
  });
});
