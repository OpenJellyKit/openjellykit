import { describe, expect, it } from 'vitest';
import { applyStyle, flipText } from '@/engines/unicode-text-styles';
import { convertToPlain } from './logic';
import type { Options } from './options';
import { s } from './strings';

const defaults: Options = { stripMarks: true, unflip: false, normalizeAll: false };

describe('convertToPlain', () => {
  it('converts the sample to readable text', () => {
    expect(convertToPlain(s.sample, defaults).output).toBe(
      'New collection Live now below 30% off\nFull price Sale!',
    );
  });

  it('converts known code points: bold, script, circled, small caps, fullwidth', () => {
    expect(convertToPlain('\u{1D407}\u{1D41E}\u{1D425}\u{1D425}\u{1D428}', defaults).output).toBe(
      'Hello',
    );
    expect(convertToPlain('ℬ\u{1D4B6}\u{1D4C7}', defaults).output).toBe('Bar');
    expect(convertToPlain('Ⓐⓑ③', defaults).output).toBe('Ab3');
    expect(convertToPlain('ᴄᴀᴛ', defaults).output).toBe('cat');
    expect(convertToPlain('Ｈｉ　！', defaults).output).toBe('Hi !');
    expect(convertToPlain('\u{1F170}\u{1F171}\u{1F172}', defaults).output).toBe('ABC');
  });

  it('round-trips the styles the generator writes', () => {
    const text = 'Quick brown fox 2024';
    const styles = ['bold', 'italic', 'script', 'fraktur', 'doubleStruck', 'monospace'] as const;
    for (const style of styles) {
      expect(convertToPlain(applyStyle(text, style), defaults).output).toBe(text);
    }
    expect(convertToPlain(applyStyle(text, 'underline'), defaults).output).toBe(text);
    expect(convertToPlain(flipText(text), { ...defaults, unflip: true }).output).toBe(text);
  });

  it('keeps marks when asked, and leaves normal text alone', () => {
    const struck = applyStyle('old', 'strikethrough');
    expect(convertToPlain(struck, { ...defaults, stripMarks: false }).output).toBe(struck);
    expect(convertToPlain('café, naïve, Ελληνικά, 日本語 😀', defaults).output).toBe(
      'café, naïve, Ελληνικά, 日本語 😀',
    );
  });

  it('simplifies symbols only when asked', () => {
    expect(convertToPlain('ﬁve ½ ™', defaults).output).toBe('ﬁve ½ ™');
    expect(convertToPlain('ﬁve ½ ™', { ...defaults, normalizeAll: true }).output).toBe(
      'five 1⁄2 TM',
    );
  });

  it('reports how many characters it converted', () => {
    expect(convertToPlain('\u{1D400}b', defaults).notice).toEqual({
      tone: 'ok',
      text: '1 character converted.',
    });
    expect(convertToPlain('\u{1D400}\u{1D401}', defaults).notice.text).toBe(
      '2 characters converted.',
    );
    expect(convertToPlain('plain', defaults).notice).toEqual({
      tone: 'info',
      text: s.nothingConverted,
    });
  });

  it('handles empty and very large input', () => {
    expect(convertToPlain('', defaults).output).toBe('');
    const big = applyStyle('Styled text 123 ', 'sansBold').repeat(30_000);
    expect(convertToPlain(big, defaults).output).toBe('Styled text 123 '.repeat(30_000));
  });
});
