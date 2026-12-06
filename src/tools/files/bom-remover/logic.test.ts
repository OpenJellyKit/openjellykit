import { describe, expect, it } from 'vitest';
import { applyMark, describeMark, markOf } from './logic';
import { s } from './strings';

const utf8 = (text: string) => new TextEncoder().encode(text);
const bytes = (...values: number[]) => new Uint8Array(values);
const remove = { mode: 'remove' } as const;
const add = { mode: 'add' } as const;

describe('applyMark: remove', () => {
  it('removes a UTF-8 mark and keeps the rest byte for byte', () => {
    const out = applyMark(utf8('﻿name,city\r\nZoë,Kraków\r\n'), 'a.csv', remove);
    expect(out).toEqual(utf8('name,city\r\nZoë,Kraków\r\n'));
  });

  it('removes UTF-16 and UTF-32 marks', () => {
    expect(applyMark(bytes(0xff, 0xfe, 0x41, 0x00), 'a', remove)).toEqual(bytes(0x41, 0x00));
    expect(applyMark(bytes(0xfe, 0xff, 0x00, 0x41), 'a', remove)).toEqual(bytes(0x00, 0x41));
    expect(applyMark(bytes(0xff, 0xfe, 0, 0, 0x41, 0, 0, 0), 'a', remove)).toEqual(
      bytes(0x41, 0, 0, 0),
    );
  });

  it('removes only the first mark when there are two', () => {
    expect(applyMark(utf8('﻿﻿x'), 'a', remove)).toEqual(utf8('﻿x'));
  });

  it('turns a file holding only a mark into an empty file', () => {
    expect(applyMark(bytes(0xef, 0xbb, 0xbf), 'a', remove).length).toBe(0);
  });

  it('refuses a file with no mark, naming it', () => {
    expect(() => applyMark(utf8('plain'), 'notes.txt', remove)).toThrow(
      s.nothingToRemove('notes.txt'),
    );
    expect(() => applyMark(new Uint8Array(0), 'empty.txt', remove)).toThrow(
      s.nothingToRemove('empty.txt'),
    );
  });

  it('does not mistake a mark-like sequence in the middle for a mark', () => {
    expect(() => applyMark(utf8('a﻿b'), 'x', remove)).toThrow(s.nothingToRemove('x'));
  });
});

describe('applyMark: add', () => {
  it('adds EF BB BF in front of UTF-8 text', () => {
    const out = applyMark(utf8('日本語 🦊'), 'a.txt', add);
    expect([...out.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder().decode(out)).toBe('日本語 🦊');
    expect(new TextDecoder('utf-8', { ignoreBOM: true }).decode(out)).toBe('﻿日本語 🦊');
  });

  it('adds a mark to an empty file', () => {
    expect(applyMark(new Uint8Array(0), 'a', add)).toEqual(bytes(0xef, 0xbb, 0xbf));
  });

  it('refuses a file that already has one', () => {
    expect(() => applyMark(utf8('﻿x'), 'a.csv', add)).toThrow(s.alreadyMarked('a.csv'));
  });

  it('refuses UTF-16 text', () => {
    expect(() => applyMark(bytes(0xff, 0xfe, 0x41, 0), 'w.txt', add)).toThrow(
      s.otherEncoding('w.txt', 'utf-16le'),
    );
  });

  it('refuses text that is not UTF-8', () => {
    expect(() => applyMark(bytes(0x63, 0x61, 0x66, 0xe9), 'latin.txt', add)).toThrow(
      s.notUtf8('latin.txt'),
    );
  });

  it('round-trips a large file', () => {
    const big = new Uint8Array(5_000_000).fill(0x61);
    const marked = applyMark(big, 'big', add);
    expect(marked.length).toBe(5_000_003);
    expect(applyMark(marked, 'big', remove)).toEqual(big);
  });
});

describe('describeMark', () => {
  it('names the mark or says there is none', () => {
    expect(markOf(utf8('﻿a'))).toBe('utf-8');
    expect(describeMark(utf8('﻿a'))).toBe(s.hasMark('utf-8'));
    expect(describeMark(bytes(0xfe, 0xff))).toBe(s.hasMark('utf-16be'));
    expect(describeMark(utf8('a'))).toBe(s.noMark);
  });
});
