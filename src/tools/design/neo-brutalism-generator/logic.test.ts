import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { buildCss, previewStates, states, textColor } from './logic';
import { fields, type Options } from './options';

const base: Options = defaultValues(fields);

describe('neo-brutalism-generator', () => {
  it('builds the default button with lift, press and focus rules', () => {
    expect(buildCss(base)).toBe(
      [
        '.brutal-button {',
        '  background: #ffd60a;',
        '  color: #111111;',
        '  border: 3px solid #111111;',
        '  border-radius: 0;',
        '  box-shadow: 6px 6px 0 #111111;',
        '  padding: 12px 20px;',
        '  font-family: inherit;',
        '  font-weight: 700;',
        '  cursor: pointer;',
        '  transition: transform 120ms ease, box-shadow 120ms ease;',
        '}',
        '',
        '.brutal-button:hover {',
        '  transform: translate(-2px, -2px);',
        '  box-shadow: 8px 8px 0 #111111;',
        '}',
        '',
        '.brutal-button:active {',
        '  transform: translate(6px, 6px);',
        '  box-shadow: 0 0 0 #111111;',
        '}',
        '',
        '.brutal-button:focus-visible {',
        '  outline: 3px solid #111111;',
        '  outline-offset: 3px;',
        '}',
      ].join('\n'),
    );
  });

  it('presses exactly into the shadow, whatever the offsets', () => {
    const active = states({ ...base, shadowX: 4, shadowY: 10 }).find((state) =>
      state.selector.endsWith(':active'),
    );
    expect(active?.properties).toEqual({
      transform: 'translate(4px, 10px)',
      'box-shadow': '0 0 0 #111111',
    });
  });

  it('drops the hover rule for press-only and every state rule for none', () => {
    const selectors = (options: Options) => states(options).map((state) => state.selector);
    expect(selectors({ ...base, motion: 'press' })).toEqual([
      '.brutal-button',
      '.brutal-button:active',
      '.brutal-button:focus-visible',
    ]);
    expect(selectors({ ...base, component: 'card', motion: 'none' })).toEqual(['.brutal-card']);
  });

  it('gives an input a focus lift instead of hover and press', () => {
    const list = states({ ...base, component: 'input', motion: 'press' });
    expect(list.map((state) => state.selector)).toEqual(['.brutal-input', '.brutal-input:focus']);
    expect(list[0]?.properties.padding).toBe('10px 14px');
    expect(list[0]?.properties['font-weight']).toBeUndefined();
    expect(list[1]?.properties['box-shadow']).toBe('8px 8px 0 #111111');
  });

  it('sizes a tag smaller and bold', () => {
    const [rest] = states({ ...base, component: 'tag' });
    expect(rest?.properties['font-size']).toBe('14px');
    expect(rest?.properties['font-weight']).toBe('700');
  });

  it('chooses readable text unless told otherwise', () => {
    expect(textColor({ ...base, fill: '#1d4ed8' })).toBe('#ffffff');
    expect(textColor({ ...base, autoText: false, textColor: '#ff0000' })).toBe('#ff0000');
  });

  it('clamps edited values and allows a zero shadow', () => {
    const [rest] = states({ ...base, borderWidth: 99, shadowX: -5, shadowY: 0, radius: 400 });
    expect(rest?.properties.border).toBe('8px solid #111111');
    expect(rest?.properties['box-shadow']).toBe('0 0 0 #111111');
    expect(rest?.properties['border-radius']).toBe('24px');
  });

  it('lists the preview states without the focus ring', () => {
    expect(previewStates(base).map((entry) => entry.state)).toEqual(['normal', 'hover', 'active']);
    expect(previewStates({ ...base, component: 'input' }).map((entry) => entry.state)).toEqual([
      'normal',
      'focus',
    ]);
    expect(previewStates(base)[2]?.properties.padding).toBe('12px 20px');
  });
});
