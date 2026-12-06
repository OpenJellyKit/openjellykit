import { describe, expect, it } from 'vitest';
import { GROWTH_TIMEOUT, measureGrowth } from './growth';
import {
  admitFiles,
  DEFAULT_LIMITS,
  fileLimitError,
  fileWarning,
  MAX_TEXT_BYTES,
  resolveLimits,
  textFileLimitError,
  textLimitError,
} from './limits';

const MIB = 1024 * 1024;
const file = (name: string, size: number) => ({ name, size });

describe('resolveLimits', () => {
  it('fills in the defaults', () => {
    expect(resolveLimits()).toEqual({
      maxInputBytes: DEFAULT_LIMITS.maxInputBytes,
      maxTextBytes: 5 * MIB,
      maxFiles: 500,
      maxTotalBytes: null,
      warnBytes: null,
    });
  });

  it('keeps what the tool declares', () => {
    expect(
      resolveLimits({ maxInputBytes: 10, maxTextBytes: 20, maxFiles: 3, maxTotalBytes: 40 }),
    ).toEqual({
      maxInputBytes: 10,
      maxTextBytes: 20,
      maxFiles: 3,
      maxTotalBytes: 40,
      warnBytes: null,
    });
  });

  it('takes the file count from accepts when limits give none', () => {
    expect(resolveLimits(undefined, { maxFiles: 1 }).maxFiles).toBe(1);
    expect(resolveLimits({ maxFiles: 2 }, { maxFiles: 9 }).maxFiles).toBe(2);
  });

  it('never lets text exceed what a text area can hold', () => {
    expect(resolveLimits({ maxTextBytes: 10 * MAX_TEXT_BYTES }).maxTextBytes).toBe(MAX_TEXT_BYTES);
  });
});

describe('textLimitError', () => {
  const limits = { maxTextBytes: 12 };

  it('lets text through that fits', () => {
    expect(textLimitError('', limits)).toBeNull();
    expect(textLimitError('abcd', limits)).toBeNull();
    expect(textLimitError('twelve bytes', limits)).toBeNull();
  });

  it('measures UTF-8 bytes, not characters', () => {
    // Four characters, twelve bytes: fits exactly.
    expect(textLimitError('日本語文', limits)).toBeNull();
    // Five characters, fifteen bytes.
    expect(textLimitError('日本語文字', limits)?.message).toBe(
      'That is 15 B of text. This tool works on up to 12 B.',
    );
    // An emoji is two UTF-16 units and four bytes; three of them fit, four do not.
    expect(textLimitError('😀😀😀', limits)).toBeNull();
    expect(textLimitError('😀😀😀😀', limits)).not.toBeNull();
  });

  it('refuses with a message a person can act on', () => {
    const error = textLimitError('x'.repeat(6 * MIB), { maxTextBytes: 5 * MIB });
    expect(error?.name).toBe('ToolError');
    expect(error?.message).toBe('That is 6 MB of text. This tool works on up to 5 MB.');
    expect(error?.detail).toBe(
      'Nothing was changed. Try a smaller piece, or split the text first.',
    );
  });

  it(
    'decides a very large string from its length alone, without walking it',
    () => {
      const huge = 'é'.repeat(40 * MIB);
      expect(textLimitError(huge, { maxTextBytes: 5 * MIB })).not.toBeNull();
      // Deciding from the length alone takes the same time at any size; walking the string would
      // take four times as long for four times the text.
      const growth = measureGrowth(
        (size) => 'é'.repeat(size),
        (text) => textLimitError(text, { maxTextBytes: 1024 }),
        { start: MIB, max: 4 * MIB, limit: 2 },
      );
      expect(growth.ok, growth.detail).toBe(true);
    },
    GROWTH_TIMEOUT,
  );
});

describe('file checks', () => {
  it('judges a file by its size alone', () => {
    expect(fileLimitError(file('a.pdf', 10), { maxInputBytes: 10 })).toBeNull();
    expect(fileLimitError(file('a.pdf', 3 * MIB), { maxInputBytes: 2 * MIB })?.message).toBe(
      'a.pdf is 3 MB. This tool takes files up to 2 MB.',
    );
    expect(textFileLimitError(file('big.json', 6 * MIB), { maxTextBytes: 5 * MIB })?.message).toBe(
      'big.json is 6 MB. This tool takes files up to 5 MB.',
    );
    expect(textFileLimitError(file('ok.json', 5 * MIB), { maxTextBytes: 5 * MIB })).toBeNull();
  });
});

describe('admitFiles', () => {
  const limits = resolveLimits({
    maxInputBytes: 100,
    maxFiles: 3,
    maxTotalBytes: 250,
    warnBytes: 80,
  });

  it('takes everything that fits, in order', () => {
    const incoming = [file('a', 10), file('b', 20)];
    expect(admitFiles(incoming, limits)).toEqual({
      accepted: incoming,
      refused: [],
      warnings: [],
      refusedCount: 0,
    });
  });

  it('turns away a file that is too large and says which', () => {
    const result = admitFiles([file('small', 10), file('huge', 101)], limits);
    expect(result.accepted.map((item) => item.name)).toEqual(['small']);
    expect(result.refused).toEqual(['huge is 101 B. This tool takes files up to 100 B.']);
    expect(result.refusedCount).toBe(1);
  });

  it('stops at the file count, counting what the tool already holds', () => {
    const incoming = [file('a', 1), file('b', 1), file('c', 1), file('d', 1)];
    const fresh = admitFiles(incoming, limits);
    expect(fresh.accepted).toHaveLength(3);
    expect(fresh.refused).toEqual(['This tool takes up to 3 files at a time. 1 file left out.']);

    const held = admitFiles(incoming, limits, { count: 2, bytes: 2 });
    expect(held.accepted.map((item) => item.name)).toEqual(['a']);
    expect(held.refused).toEqual(['This tool takes up to 3 files at a time. 3 files left out.']);
    expect(held.refusedCount).toBe(3);
  });

  it('words the single-file case plainly', () => {
    const one = resolveLimits({ maxFiles: 1 });
    expect(admitFiles([file('a', 1), file('b', 1)], one).refused).toEqual([
      'This tool works on one file at a time. 1 file left out.',
    ]);
  });

  it('enforces the combined size across the whole queue', () => {
    const result = admitFiles([file('a', 90), file('b', 90), file('c', 90)], limits);
    expect(result.accepted.map((item) => item.name)).toEqual(['a', 'b']);
    expect(result.refused).toEqual([
      'c was left out: together the files would be more than 250 B, the most this tool takes at once.',
    ]);
    // A smaller file after the one that did not fit is still taken.
    const mixed = admitFiles([file('a', 90), file('b', 90), file('c', 90), file('d', 5)], limits);
    expect(mixed.accepted.map((item) => item.name)).toEqual(['a', 'b', 'd']);
  });

  it('warns about large files it still accepts', () => {
    const result = admitFiles([file('big', 80), file('small', 79)], limits);
    expect(result.accepted).toHaveLength(2);
    expect(result.warnings).toEqual([
      'big is 80 B. It may be slow, or more than this device has memory for.',
    ]);
  });

  it('gives the same warning for one file, for shells that take a single file', () => {
    expect(fileWarning(file('big', 80), limits)).toBe(
      'big is 80 B. It may be slow, or more than this device has memory for.',
    );
    expect(fileWarning(file('small', 79), limits)).toBeNull();
    expect(fileWarning(file('big', 80), { warnBytes: null })).toBeNull();
  });

  it('reads sizes only', () => {
    const guarded = {
      name: 'x',
      size: 5,
      arrayBuffer: () => {
        throw new Error('the file was read');
      },
    };
    expect(admitFiles([guarded], limits).accepted).toEqual([guarded]);
  });
});
