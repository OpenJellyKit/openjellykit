import { describe, expect, it } from 'vitest';
import { GROWTH_TIMEOUT, measureGrowth } from '@/lib/growth';
import {
  checkLimits,
  countAll,
  countHashtags,
  countWords,
  inspect,
  LIMITS,
  smsInfo,
} from './logic';
import { s } from './strings';

describe('smsInfo', () => {
  it('fits 160 standard characters in one segment and splits the 161st', () => {
    expect(smsInfo('a'.repeat(160))).toMatchObject({ encoding: 'gsm', segments: 1, leftInLast: 0 });
    expect(smsInfo('a'.repeat(161))).toMatchObject({ segments: 2, leftInLast: 153 * 2 - 161 });
    expect(smsInfo('a'.repeat(306))).toMatchObject({ segments: 2, leftInLast: 0 });
    expect(smsInfo('a'.repeat(307))).toMatchObject({ segments: 3 });
  });

  it('counts extension characters as two septets', () => {
    const info = smsInfo('€'.repeat(80));
    expect(info).toMatchObject({ encoding: 'gsm', units: 160, segments: 1 });
    expect(info.extended).toEqual(['€']);
    expect(smsInfo('€'.repeat(81)).segments).toBe(2);
  });

  it('never splits an escape pair across segments', () => {
    // 152 plain septets, then a two-septet character that would straddle 153.
    const info = smsInfo('a'.repeat(152) + '{' + 'b'.repeat(10));
    expect(info.units).toBe(164);
    expect(info.segments).toBe(2);
    expect(info.leftInLast).toBe(153 - 12);
  });

  it('switches to UCS-2 for an emoji or a character outside the alphabet', () => {
    expect(smsInfo('Hi 😀')).toMatchObject({ encoding: 'ucs2', units: 5, segments: 1 });
    expect(smsInfo('ç').encoding).toBe('ucs2');
    expect(smsInfo('Ç').encoding).toBe('gsm');
    expect(smsInfo('x'.repeat(70) + 'ł').segments).toBe(2);
    expect(smsInfo('ł'.repeat(70)).segments).toBe(1);
    expect(smsInfo('ł'.repeat(134)).segments).toBe(2);
    expect(smsInfo('ł'.repeat(135)).segments).toBe(3);
  });

  it('never splits a surrogate pair across segments', () => {
    const info = smsInfo('ł'.repeat(66) + '😀'.repeat(3));
    expect(info.units).toBe(72);
    expect(info.segments).toBe(2);
    expect(info.leftInLast).toBe(67 - 6);
  });

  it('reports no segments for empty text', () => {
    expect(smsInfo('')).toMatchObject({ units: 0, segments: 0 });
  });

  it(
    'takes time in proportion to a text with thousands of different non-GSM characters',
    () => {
      // Fifteen characters per distinct one, so the text and the set of distinct characters grow
      // together: checking each against a list of those seen would grow with the square.
      const text = (length: number) => {
        const distinct = Math.max(1, Math.floor(length / 15));
        let built = '';
        for (let i = 0; i < length; i += 1) built += String.fromCodePoint(0x4e00 + (i % distinct));
        return built;
      };
      const growth = measureGrowth(text, smsInfo, { start: 1_500, max: 75_000 });
      expect(growth.ok, growth.detail).toBe(true);
      const info = smsInfo(text(300_000));
      expect(info.encoding).toBe('ucs2');
      expect(info.nonGsm).toHaveLength(20_000);
      expect(info.nonGsm.slice(0, 2)).toEqual(['一', '丁']);
    },
    GROWTH_TIMEOUT,
  );
});

describe('counts', () => {
  it('counts hashtags as the networks link them', () => {
    expect(countHashtags('#one #two, #Três #日本 #123 a#b &#39; ##x')).toBe(4);
    expect(countHashtags('')).toBe(0);
  });

  it('counts words in several scripts', () => {
    expect(countWords('Hello, wonderful world!')).toBe(3);
    expect(countWords('')).toBe(0);
    expect(countWords('   ')).toBe(0);
  });

  it('counts graphemes, the X weight and UTF-16 units separately', () => {
    const counts = countAll('Hi 👨‍👩‍👧‍👦\n日本');
    expect(counts.characters).toBe(7);
    expect(counts.x).toBe(3 + 2 + 1 + 4);
    expect(counts.utf16).toBe('Hi 👨‍👩‍👧‍👦\n日本'.length);
    expect(counts.lines).toBe(2);
    expect(countAll('').lines).toBe(0);
  });
});

describe('checkLimits', () => {
  it('fits exactly at a limit and is over one past it', () => {
    const at = checkLimits(countAll('a'.repeat(280))).find((row) => row.label === s.xPost);
    expect(at).toMatchObject({ used: 280, over: false });
    const past = checkLimits(countAll('字'.repeat(141))).find((row) => row.label === s.xPost);
    expect(past).toMatchObject({ used: 282, over: true });
  });

  it('counts a long link as 23 on X but in full elsewhere', () => {
    const text = `https://example.com/${'p'.repeat(300)}`;
    const rows = checkLimits(countAll(text));
    expect(rows.find((row) => row.label === s.xPost)?.over).toBe(false);
    expect(rows.find((row) => row.label === s.blueskyPost)?.over).toBe(true);
  });

  it('checks the Instagram hashtag limit by count', () => {
    const tags = Array.from({ length: 31 }, (_, i) => `#tag${i}`).join(' ');
    expect(
      checkLimits(countAll(tags)).find((row) => row.label === s.instagramHashtags),
    ).toMatchObject({ used: 31, over: true });
  });

  it('has a limit for every platform the copy names', () => {
    expect(LIMITS.map((entry) => entry.limit)).toEqual([
      280, 500, 300, 2200, 30, 150, 3000, 220, 4000, 100, 5000, 500, 160,
    ]);
  });
});

describe('inspect', () => {
  it('summarises a text that fits everywhere', () => {
    const readout = inspect('Short and sweet.');
    expect(readout.summary).toEqual({ tone: 'ok', text: s.summaryFits('16') });
  });

  it('counts only hard limits as over, not the search snippet guideline', () => {
    // Over the YouTube title and Instagram bio limits; the snippet guideline is not counted.
    expect(inspect('a'.repeat(161)).summary).toEqual({
      tone: 'warn',
      text: s.summaryOver('161', 2),
    });
    const readout = inspect('a'.repeat(301));
    expect(readout.summary).toEqual({ tone: 'warn', text: s.summaryOver('301', 5) });
    const snippet = readout.sections.find((section) => section.kind === 'table');
    expect(snippet?.kind === 'table' && snippet.rows.at(-1)?.at(-1)).toBe(s.mayBeCut);
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table?.kind === 'table' && table.rows[0]).toEqual([
      s.xPost,
      '301',
      '280',
      '-21',
      s.overBy('21'),
    ]);
  });

  it('treats Windows line endings as one line break', () => {
    expect(inspect('a\r\nb').sections[0]).toMatchObject({
      kind: 'stats',
      stats: expect.arrayContaining([{ label: s.lines, value: '2' }]),
    });
  });

  it('explains why a message is sent as Unicode', () => {
    const notes = inspect('Café ☕').sections.filter((section) => section.kind === 'note');
    expect(notes[0]).toEqual({ kind: 'note', tone: 'info', text: s.ucs2Because('“☕”') });
  });

  it('handles a large paste', () => {
    const readout = inspect('word '.repeat(200_000));
    expect(readout.summary?.tone).toBe('warn');
  });
});
