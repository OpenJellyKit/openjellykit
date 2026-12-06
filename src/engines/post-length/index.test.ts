import { describe, expect, it } from 'vitest';
import { findLinks, graphemeLength, graphemes, measure, X_LINK_LENGTH, xLength } from './index';

describe('xLength', () => {
  it('counts Latin text once per character', () => {
    expect(xLength('Hello, world!')).toEqual({ length: 13, links: 0 });
    expect(xLength('')).toEqual({ length: 0, links: 0 });
  });

  it('counts accented Latin, Greek and Cyrillic once', () => {
    expect(xLength('café').length).toBe(4);
    expect(xLength('Ελλάδα').length).toBe(6);
    expect(xLength('Привет').length).toBe(6);
  });

  it('normalises a decomposed accent before counting', () => {
    expect(xLength('café').length).toBe(4);
  });

  it('counts CJK and Hangul twice', () => {
    expect(xLength('日本語').length).toBe(6);
    expect(xLength('한국어').length).toBe(6);
  });

  it('counts the typographic punctuation X treats as light once', () => {
    expect(xLength('“quoted” – ok').length).toBe(13);
    expect(xLength('′').length).toBe(1);
    // U+2026 (ellipsis) is outside the light ranges.
    expect(xLength('…').length).toBe(2);
  });

  it('counts an emoji sequence as two however many code points it has', () => {
    expect(xLength('😀').length).toBe(2);
    expect(xLength('👍🏽').length).toBe(2);
    expect(xLength('👨‍👩‍👧‍👦').length).toBe(2);
    expect(xLength('🇳🇿').length).toBe(2);
    expect(xLength('1️⃣').length).toBe(2);
    expect(xLength('❤️').length).toBe(2);
  });

  it('counts every link as 23', () => {
    const long = `https://example.com/${'a'.repeat(200)}`;
    expect(xLength(long)).toEqual({ length: X_LINK_LENGTH, links: 1 });
    expect(xLength('see https://t.co').length).toBe(4 + X_LINK_LENGTH);
    expect(xLength('a example.com b www.test.org/x').length).toBe(2 + 23 + 3 + 23);
  });

  it('reaches exactly 280 at the boundary', () => {
    expect(xLength('a'.repeat(280)).length).toBe(280);
    expect(xLength('字'.repeat(140)).length).toBe(280);
    expect(xLength('字'.repeat(140) + 'a').length).toBe(281);
  });

  it('handles very large input', () => {
    expect(xLength('ab '.repeat(100_000)).length).toBe(300_000);
  });
});

describe('findLinks', () => {
  it('leaves sentence punctuation out of the link', () => {
    expect(findLinks('Read https://example.com/page.').map((l) => l.text)).toEqual([
      'https://example.com/page',
    ]);
    expect(findLinks('(see example.org)').map((l) => l.text)).toEqual(['example.org']);
  });

  it('keeps a closing bracket that pairs with one inside the link', () => {
    const wiki = 'https://en.wikipedia.org/wiki/Mercury_(planet)';
    expect(findLinks(`Read ${wiki}.`).map((l) => l.text)).toEqual([wiki]);
    expect(findLinks(`(see ${wiki})`).map((l) => l.text)).toEqual([wiki]);
    expect(xLength(`Read ${wiki}`).length).toBe(5 + 23);
    const hostile = `https://example.com${')'.repeat(200_000)}`;
    expect(findLinks(hostile).map((l) => l.text)).toEqual(['https://example.com']);
  });

  it('does not treat an email address or a file name as a link', () => {
    expect(findLinks('mail me@example.com')).toEqual([]);
    expect(findLinks('open notes.txt and index.js')).toEqual([]);
  });

  it('reports UTF-16 offsets', () => {
    const text = '😀 example.com';
    const [link] = findLinks(text);
    expect(link).toBeDefined();
    expect(text.slice(link!.start, link!.end)).toBe('example.com');
  });
});

describe('graphemes', () => {
  it('counts what a reader sees', () => {
    expect(graphemeLength('')).toBe(0);
    expect(graphemeLength('👨‍👩‍👧‍👦 café')).toBe(6);
    expect(graphemes('éa')).toEqual(['é', 'a']);
  });

  it('measures either way', () => {
    expect(measure('日本', 'x')).toBe(4);
    expect(measure('日本', 'graphemes')).toBe(2);
  });
});
