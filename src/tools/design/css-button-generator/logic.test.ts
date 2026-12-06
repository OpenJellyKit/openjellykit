import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { buildCss, buttonStates, restingColors, restingContrast } from './logic';
import { fields, type Options } from './options';

const base: Options = defaultValues(fields);

describe('css-button-generator', () => {
  it('builds a solid button with darker hover and pressed states', () => {
    const { base: rest, hover, active } = buttonStates(base);
    expect(rest.background).toBe('#0b7c78');
    expect(rest.color).toBe('#ffffff');
    expect(rest.padding).toBe('10px 20px');
    expect(rest['border-radius']).toBe('8px');
    expect(hover).toEqual({ background: '#0a6d6a' });
    expect(active.transform).toBe('translateY(1px)');
  });

  it('writes four rules in a stable order', () => {
    const css = buildCss(base);
    const order = ['.button {', '.button:hover {', '.button:active {', '.button:focus-visible {'];
    const positions = order.map((selector) => css.indexOf(selector));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect(css).toContain('  font-weight: 600;');
    expect(css).toContain('  outline: 2px solid #0b7c78;');
  });

  it('makes an outline button that fills on hover', () => {
    const { base: rest, hover } = buttonStates({ ...base, style: 'outline', borderWidth: 3 });
    expect(rest.background).toBe('transparent');
    expect(rest.border).toBe('3px solid #0b7c78');
    expect(rest.color).toBe('#0b7c78');
    expect(hover).toEqual({ background: '#0b7c78', color: '#ffffff' });
  });

  it('makes a soft button from a light tint of the color', () => {
    const { base: rest } = buttonStates({ ...base, style: 'soft' });
    expect(rest.background).toBe('#daebeb');
    expect(restingColors({ ...base, style: 'soft' }).background).toBe('#daebeb');
  });

  it('makes a neo-brutal button that lifts on hover and presses into its shadow', () => {
    const {
      base: rest,
      hover,
      active,
    } = buttonStates({ ...base, style: 'brutal', borderWidth: 2 });
    expect(rest.border).toBe('2px solid #111111');
    expect(rest['box-shadow']).toBe('4px 4px 0 #111111');
    expect(hover).toEqual({
      transform: 'translate(-2px, -2px)',
      'box-shadow': '6px 6px 0 #111111',
    });
    expect(active).toEqual({ transform: 'translate(4px, 4px)', 'box-shadow': '0 0 0 #111111' });
  });

  it('picks dark text on a light color and honours a chosen text color', () => {
    expect(buttonStates({ ...base, color: '#ffd60a' }).base.color).toBe('#111111');
    expect(buttonStates({ ...base, autoText: false, textColor: '#ff00ff' }).base.color).toBe(
      '#ff00ff',
    );
  });

  it('reports the resting contrast', () => {
    expect(restingContrast(base)).toBeGreaterThan(4.5);
    expect(restingContrast({ ...base, autoText: false, textColor: '#0b7c78' })).toBe(1);
    expect(restingContrast({ ...base, style: 'outline', color: '#ffff00' })).toBeLessThan(1.1);
  });

  it('keeps the focus ring visible on a page of the same color', () => {
    const { focus } = buttonStates({ ...base, color: '#ffffff', page: '#ffffff' });
    expect(focus.outline).toBe('2px solid #111111');
  });

  it('clamps the border width and keeps the label out of the CSS', () => {
    const css = buildCss({ ...base, style: 'outline', borderWidth: 99, label: '<b>😀</b>' });
    expect(css).toContain('border: 6px solid #0b7c78;');
    expect(css).not.toContain('😀');
  });
});
