import { describe, expect, it } from 'vitest';
import { STYLE_IDS } from '@/engines/unicode-text-styles';
import { renderStyles, stylesIn } from './logic';
import { fields } from './options';
import { s } from './strings';

const GROUPS = fields.group.options.map((option) => option.value);

describe('stylesIn', () => {
  it('lists every style under "all", in the engine order', () => {
    expect(stylesIn('all')).toEqual(STYLE_IDS);
  });

  it('puts every style in at least one group of its own', () => {
    const grouped = new Set(GROUPS.filter((g) => g !== 'all').flatMap((g) => stylesIn(g)));
    expect(grouped.size).toBe(STYLE_IDS.length);
  });

  it('gives every non-empty group a label and every style a name', () => {
    for (const group of GROUPS) expect(stylesIn(group).length).toBeGreaterThan(0);
    for (const style of STYLE_IDS) expect(typeof s[style]).toBe('string');
  });

  it('builds the groups the style routes open on', () => {
    expect(stylesIn('bold')).toEqual([
      'bold',
      'boldItalic',
      'sansBold',
      'sansBoldItalic',
      'boldScript',
      'boldFraktur',
    ]);
    expect(stylesIn('italic')).toEqual(['italic', 'boldItalic', 'sansItalic', 'sansBoldItalic']);
    expect(stylesIn('cursive')).toEqual(['script', 'boldScript']);
    expect(stylesIn('bubble')).toEqual([
      'circled',
      'negativeCircled',
      'squared',
      'negativeSquared',
      'parenthesized',
    ]);
    expect(stylesIn('small')).toEqual(['smallCaps', 'superscript']);
    expect(stylesIn('lines')).toEqual([
      'strikethrough',
      'underline',
      'doubleUnderline',
      'slash',
      'overline',
    ]);
    expect(stylesIn('upsideDown')).toEqual(['upsideDown']);
  });
});

describe('renderStyles', () => {
  it('returns nothing for empty text', () => {
    expect(renderStyles('', 'all')).toEqual([]);
  });

  it('writes the text in each style of the group', () => {
    expect(renderStyles('Hi 5', 'bold')[0]).toEqual({
      style: 'bold',
      text: '\u{1D407}\u{1D422} \u{1D7D3}',
      keptAsTyped: [],
    });
    expect(renderStyles('hello', 'upsideDown')[0]?.text).toBe('ollǝɥ');
  });

  it('says which letters and digits a style cannot write', () => {
    const [script] = renderStyles('Open 7 days', 'cursive');
    expect(script?.keptAsTyped).toEqual(['7']);
    const [smallCaps] = renderStyles('Quiz quick box 42', 'small');
    expect(smallCaps?.keptAsTyped).toEqual(['2', '4', 'q', 'x']);
  });

  it('caps the list of characters it names', () => {
    const [script] = renderStyles('0123456789', 'cursive');
    expect(script?.keptAsTyped).toHaveLength(10);
    const [squared] = renderStyles('0123456789', 'bubble').slice(2);
    expect(squared?.keptAsTyped.length).toBeLessThanOrEqual(12);
  });

  it('keeps emoji, other scripts and line breaks', () => {
    const [bold] = renderStyles('ok 👍\nжук 中', 'bold');
    expect(bold?.text).toBe('\u{1D428}\u{1D424} 👍\nжук 中');
  });

  it('handles the largest input the page accepts', () => {
    const text = 'Fresh coffee 7 days '.repeat(500);
    const results = renderStyles(text, 'all');
    expect(results).toHaveLength(STYLE_IDS.length);
    for (const result of results) expect(result.text.length).toBeGreaterThanOrEqual(text.length);
  });
});
