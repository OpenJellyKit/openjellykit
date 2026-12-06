import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  DEFAULT_ITEM,
  buildCss,
  buildHtml,
  checkBasis,
  containerProperties,
  itemAt,
  itemProperties,
  parseItems,
  serializeItems,
  withItem,
  withoutItem,
} from './logic';
import { s } from './strings';

const container = {
  direction: 'row',
  wrap: 'nowrap',
  justifyContent: 'flex-start',
  alignItems: 'stretch',
  alignContent: 'normal',
  gap: 12,
} as const;

describe('checkBasis', () => {
  it('takes keywords, zero and lengths', () => {
    expect(checkBasis(' AUTO ')).toBe('auto');
    expect(checkBasis('content')).toBe('content');
    expect(checkBasis('0')).toBe('0');
    expect(checkBasis('120px')).toBe('120px');
    expect(checkBasis('33.5%')).toBe('33.5%');
    expect(checkBasis('.5rem')).toBe('.5rem');
  });

  it('refuses anything else with the same message', () => {
    for (const bad of ['', '12', '-5px', '1fr', 'calc(1px)', 'auto;color:red', '１px', '🎈']) {
      expect(() => checkBasis(bad)).toThrow(ToolError);
      expect(() => checkBasis(bad)).toThrow(s.badBasis);
    }
    expect(() => checkBasis(`${'1'.repeat(100_000)}px`)).toThrow(s.badBasis);
  });
});

describe('item text', () => {
  it('round-trips every setting', () => {
    const text = '2:g1,s0,b120px,o-1,acenter;5:abaseline';
    const items = parseItems(text);
    expect(items.get(2)).toEqual({
      grow: 1,
      shrink: 0,
      basis: '120px',
      order: -1,
      alignSelf: 'center',
    });
    expect(items.get(5)).toEqual({ ...DEFAULT_ITEM, alignSelf: 'baseline' });
    expect(serializeItems(items)).toBe(text);
  });

  it('skips what it cannot read, out-of-range items and defaults', () => {
    const items = parseItems('0:g1;13:g1;x:g1;3:zz,g99,o-50,bcalc(1px),ahover;4:g0;__proto__:g1;;');
    expect([...items.keys()]).toEqual([3]);
    expect(items.get(3)).toEqual({ ...DEFAULT_ITEM, grow: 10, order: -12 });
  });

  it('changes one item and removes it again', () => {
    const one = withItem('', 3, { grow: 2 });
    expect(one).toBe('3:g2');
    const two = withItem(one, 1, { alignSelf: 'flex-end' });
    expect(two).toBe('1:aflex-end;3:g2');
    expect(itemAt(two, 3).grow).toBe(2);
    expect(itemAt(two, 7)).toEqual(DEFAULT_ITEM);
    expect(withoutItem(two, 1)).toBe('3:g2');
    expect(withItem('3:g2', 3, { grow: 0 })).toBe('');
  });
});

describe('CSS', () => {
  it('writes the container with every main property', () => {
    expect(containerProperties(container)).toEqual({
      display: 'flex',
      'flex-direction': 'row',
      'flex-wrap': 'nowrap',
      'justify-content': 'flex-start',
      'align-items': 'stretch',
      gap: '12px',
    });
  });

  it('adds align-content only when lines can wrap, and writes a zero gap bare', () => {
    const props = containerProperties({
      ...container,
      wrap: 'wrap',
      alignContent: 'center',
      gap: 0,
    });
    expect(props['align-content']).toBe('center');
    expect(props.gap).toBe('0');
  });

  it('writes the flex shorthand only when grow, shrink or basis change', () => {
    expect(itemProperties(DEFAULT_ITEM)).toEqual({});
    expect(itemProperties({ ...DEFAULT_ITEM, grow: 1 })).toEqual({ flex: '1 1 auto' });
    expect(itemProperties({ ...DEFAULT_ITEM, order: 2, alignSelf: 'center' })).toEqual({
      order: '2',
      'align-self': 'center',
    });
  });

  it('builds the whole stylesheet, leaving out items beyond the count', () => {
    const css = buildCss({ ...container, count: 3, items: '2:g1,b0;5:g3' });
    expect(css).toBe(
      [
        '.container {',
        '  display: flex;',
        '  flex-direction: row;',
        '  flex-wrap: nowrap;',
        '  justify-content: flex-start;',
        '  align-items: stretch;',
        '  gap: 12px;',
        '}',
        '',
        '.item:nth-child(2) {',
        '  flex: 1 1 0;',
        '}',
      ].join('\n'),
    );
  });

  it('builds matching HTML', () => {
    expect(buildHtml(2)).toBe(
      '<div class="container">\n  <div class="item">1</div>\n  <div class="item">2</div>\n</div>',
    );
    expect(buildHtml(12).split('\n')).toHaveLength(14);
  });
});
