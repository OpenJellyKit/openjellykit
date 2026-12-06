import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { isToolError } from '@/lib/errors';
import {
  buildCss,
  formatRatio,
  previewCss,
  PREVIEW_CLASS,
  selectorParts,
  thumbContrast,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const base: Options = defaultValues(fields);

function errorOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    if (isToolError(error)) return error.message;
    throw error;
  }
  throw new Error('expected a ToolError');
}

describe('selectorParts', () => {
  it('splits a list at top-level commas only', () => {
    expect(selectorParts('.a, .b')).toEqual(['.a', '.b']);
    expect(selectorParts(':is(.a, .b) .c,html')).toEqual([':is(.a, .b) .c', 'html']);
    expect(selectorParts('[data-x="1,2"], .y')).toEqual(['[data-x="1,2"]', '.y']);
    expect(selectorParts('  .café-ünïcode  ')).toEqual(['.café-ünïcode']);
    expect(selectorParts('.list > li:hover')).toEqual(['.list > li:hover']);
  });

  it('refuses selectors that could break out of the rule', () => {
    for (const bad of [
      '.a { color: red }',
      '.a; .b',
      '@media print',
      '.a /* x */',
      '</style><script>',
      '.a\\',
      ':is(.a',
      '.a)',
      '"open',
      '.a,,.b',
      '.a,',
    ]) {
      expect(errorOf(() => selectorParts(bad))).toBe(s.badSelector);
    }
    expect(errorOf(() => selectorParts('   '))).toBe(s.emptySelector);
    expect(errorOf(() => selectorParts('.a'.repeat(101)))).toBe(s.longSelector(200));
  });
});

describe('buildCss', () => {
  it('writes the default rules, standard ones wrapped for browsers without WebKit', () => {
    expect(buildCss(base)).toBe(
      [
        '@supports not selector(::-webkit-scrollbar) {',
        '  .scroll-area {',
        '    scrollbar-width: thin;',
        '    scrollbar-color: #0b7c78 #e3ecee;',
        '  }',
        '}',
        '',
        '.scroll-area::-webkit-scrollbar {',
        '  width: 12px;',
        '  height: 12px;',
        '}',
        '',
        '.scroll-area::-webkit-scrollbar-track {',
        '  background: #e3ecee;',
        '}',
        '',
        '.scroll-area::-webkit-scrollbar-thumb {',
        '  background-color: #0b7c78;',
        '  border-radius: 6px;',
        '  border: 2px solid transparent;',
        '  background-clip: padding-box;',
        '}',
        '',
        '.scroll-area::-webkit-scrollbar-thumb:hover {',
        '  background-color: #075f5c;',
        '}',
        '',
        '.scroll-area::-webkit-scrollbar-corner {',
        '  background: #e3ecee;',
        '}',
      ].join('\n'),
    );
  });

  it('writes the standard rule bare with the both strategy and leaves out auto width', () => {
    const css = buildCss({ ...base, strategy: 'both', width: 'auto' });
    expect(css.startsWith('.scroll-area {\n  scrollbar-color: #0b7c78 #e3ecee;\n}')).toBe(true);
    expect(css).not.toContain('@supports');
    expect(css).not.toContain('scrollbar-width');
  });

  it('drops the inset border at zero and passes sizes through', () => {
    const css = buildCss({ ...base, inset: 0, size: 4, radius: 0 });
    expect(css).not.toContain('background-clip');
    expect(css).toContain('width: 4px;\n  height: 4px;');
    expect(css).toContain('border-radius: 0px;');
  });

  it('gives every part of a selector list its own pseudo-element', () => {
    const css = buildCss({ ...base, selector: 'html, .panel' });
    expect(css).toContain(
      'html::-webkit-scrollbar-thumb:hover,\n.panel::-webkit-scrollbar-thumb:hover {',
    );
    expect(css).toContain('  html,\n  .panel {');
  });

  it('styles only the preview class in the preview', () => {
    const css = previewCss({ ...base, selector: 'html' });
    expect(css).toContain(`.${PREVIEW_CLASS}::-webkit-scrollbar {`);
    expect(css).not.toContain('html');
    // A bad selector does not stop the preview.
    expect(() => previewCss({ ...base, selector: '{' })).not.toThrow();
  });
});

describe('contrast', () => {
  it('measures thumb against track with WCAG 2', () => {
    expect(thumbContrast({ ...base, thumb: '#000000', track: '#ffffff' })).toBeCloseTo(21, 6);
    expect(thumbContrast({ ...base, thumb: '#777777', track: '#ffffff' })).toBeCloseTo(4.48, 2);
    expect(thumbContrast({ ...base, thumb: '#ffffff', track: '#ffffff' })).toBe(1);
    expect(thumbContrast(base)).toBeGreaterThan(3);
  });

  it('cuts rather than rounds the shown ratio', () => {
    expect(formatRatio(2.999)).toBe('2.99');
    expect(formatRatio(3)).toBe('3.00');
    expect(formatRatio(21)).toBe('21.00');
  });
});
