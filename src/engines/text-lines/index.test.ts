import { describe, expect, it } from 'vitest';
import { isBlankLine, joinLines, splitLines, trimLine } from './index';

describe('splitLines', () => {
  it('has no lines for empty text', () => {
    expect(splitLines('')).toEqual({ lines: [], eol: '\n', trailingNewline: false });
  });

  it('splits on each kind of line break and remembers the first', () => {
    expect(splitLines('a\nb\nc')).toEqual({
      lines: ['a', 'b', 'c'],
      eol: '\n',
      trailingNewline: false,
    });
    expect(splitLines('a\r\nb\r\n')).toEqual({
      lines: ['a', 'b'],
      eol: '\r\n',
      trailingNewline: true,
    });
    expect(splitLines('a\rb')).toEqual({ lines: ['a', 'b'], eol: '\r', trailingNewline: false });
    expect(splitLines('a\r\nb\nc').lines).toEqual(['a', 'b', 'c']);
  });

  it('treats a lone line break as one empty line', () => {
    expect(splitLines('\n')).toEqual({ lines: [''], eol: '\n', trailingNewline: true });
    expect(splitLines('\n\n')).toEqual({ lines: ['', ''], eol: '\n', trailingNewline: true });
  });

  it('keeps Unicode and astral characters intact', () => {
    expect(splitLines('héllo 👋\n日本語').lines).toEqual(['héllo 👋', '日本語']);
  });

  it('round-trips through joinLines', () => {
    for (const text of ['a', 'a\n', 'a\r\nb\r\n', '\n\nx', 'x\r\ry', '👩‍👩‍👧\n']) {
      const { lines, eol, trailingNewline } = splitLines(text);
      expect(joinLines(lines, eol, trailingNewline)).toBe(text);
    }
  });

  it('handles a very large text', () => {
    const text = 'line\n'.repeat(200_000);
    const result = splitLines(text);
    expect(result.lines).toHaveLength(200_000);
    expect(result.trailingNewline).toBe(true);
  });
});

describe('joinLines', () => {
  it('gives empty text for no lines', () => {
    expect(joinLines([], '\r\n', true)).toBe('');
  });
});

describe('trimLine and isBlankLine', () => {
  it('trims spaces, tabs and Unicode spaces at both ends only', () => {
    expect(trimLine(' \t a  b  　')).toBe('a  b');
    expect(trimLine('﻿x')).toBe('x');
    expect(trimLine('')).toBe('');
  });

  it('recognises blank lines', () => {
    expect(isBlankLine('')).toBe(true);
    expect(isBlankLine(' \t ')).toBe(true);
    expect(isBlankLine(' . ')).toBe(false);
    expect(isBlankLine('​')).toBe(false);
  });
});
