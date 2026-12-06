import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import {
  formatChapters,
  formatTime,
  MAX_CHAPTERS,
  parseChapters,
  parseTime,
  parseVideoLength,
  transform,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const base = defaultValues(fields) as Options;
const opts = (patch: Partial<Options> = {}): Options => ({ ...base, ...patch });

describe('parseTime', () => {
  it('reads minutes and seconds, and hours', () => {
    expect(parseTime('0:00')).toBe(0);
    expect(parseTime('4:05')).toBe(245);
    expect(parseTime('75:30')).toBe(4530);
    expect(parseTime('1:02:30')).toBe(3750);
  });

  it('refuses parts out of range', () => {
    expect(parseTime('1:60')).toBeNull();
    expect(parseTime('1:60:00')).toBeNull();
    expect(parseTime('1:00:61')).toBeNull();
    expect(parseTime('12')).toBeNull();
  });
});

describe('formatTime', () => {
  it('writes the short style YouTube uses', () => {
    expect(formatTime(0, 'short')).toBe('0:00');
    expect(formatTime(65, 'short')).toBe('1:05');
    expect(formatTime(3750, 'short')).toBe('1:02:30');
    expect(formatTime(65, 'short', true)).toBe('1:05');
  });

  it('adds hours for a uniform list and pads on request', () => {
    expect(formatTime(65, 'uniform', true)).toBe('0:01:05');
    expect(formatTime(65, 'uniform', false)).toBe('1:05');
    expect(formatTime(65, 'padded')).toBe('01:05');
    expect(formatTime(65, 'padded', true)).toBe('00:01:05');
    expect(formatTime(36000, 'padded')).toBe('10:00:00');
  });
});

describe('parseChapters', () => {
  it('reads leading, bracketed and trailing times with their titles', () => {
    const { chapters, skipped } = parseChapters(
      'Welcome - 0:00\n[0:42] Parts\n3:15 – Wiring\n7:05 | Code\n(9:00) Test\nOutro (12:00)\n- 13:00 Bulleted\nno time here\n\n',
    );
    expect(chapters).toEqual([
      { seconds: 0, title: 'Welcome' },
      { seconds: 42, title: 'Parts' },
      { seconds: 195, title: 'Wiring' },
      { seconds: 425, title: 'Code' },
      { seconds: 540, title: 'Test' },
      { seconds: 720, title: 'Outro' },
      { seconds: 780, title: 'Bulleted' },
    ]);
    expect(skipped).toBe(1);
  });

  it('keeps numbers and Unicode in titles', () => {
    const { chapters } = parseChapters('0:00 Top 10 cafés 🍰\n2:00 第二章\n4:00 2024 recap');
    expect(chapters.map((c) => c.title)).toEqual(['Top 10 cafés 🍰', '第二章', '2024 recap']);
  });

  it('accepts a time with no title', () => {
    expect(parseChapters('1:00').chapters).toEqual([{ seconds: 60, title: '' }]);
  });

  it('says which line has an impossible time', () => {
    expect(() => parseChapters('0:00 a\n1:75 b')).toThrow(s.badTime(2, '1:75'));
  });

  it('stops at the chapter ceiling', () => {
    const many = Array.from(
      { length: MAX_CHAPTERS + 1 },
      (_, i) => `${formatTime(i, 'short')} x`,
    ).join('\n');
    expect(() => parseChapters(many)).toThrow(s.tooMany(MAX_CHAPTERS));
  });

  it('stays fast on a hostile line without a time', () => {
    const started = Date.now();
    parseChapters(`${' '.repeat(200_000)}x${'-'.repeat(200_000)}`);
    expect(Date.now() - started).toBeLessThan(500);
  });

  it('stays fast on a title full of separators that do not reach its end', () => {
    const started = Date.now();
    const { chapters } = parseChapters(`0:00 a${' |-'.repeat(60_000)}b - `);
    expect(Date.now() - started).toBeLessThan(500);
    expect(chapters[0]?.title.endsWith('-b')).toBe(true);
  });
});

describe('parseVideoLength', () => {
  it('is optional and strict', () => {
    expect(parseVideoLength('  ')).toBeNull();
    expect(parseVideoLength('12:34')).toBe(754);
    expect(() => parseVideoLength('12m')).toThrow(s.badLength('12m'));
    expect(() => parseVideoLength('0:00')).toThrow(s.badLength('0:00'));
  });
});

describe('formatChapters', () => {
  const sample = s.sample;

  it('formats the sample cleanly with no problems', () => {
    const result = formatChapters(sample, opts());
    expect(result.output).toBe(
      '0:00 Welcome and what we will build\n0:42 The parts you need\n3:15 Wiring the sensor\n7:05 Writing the first sketch\n12:48 Testing on the bench\n15:30 What to try next',
    );
    expect(result.problems).toEqual([]);
  });

  it('uses the chosen separator and time style', () => {
    const input = '0:00 A\n30:00 B\n1:10:00 C';
    expect(formatChapters(input, opts({ separator: 'dash' })).output).toBe(
      '0:00 - A\n30:00 - B\n1:10:00 - C',
    );
    expect(formatChapters(input, opts({ style: 'uniform', separator: 'endash' })).output).toBe(
      '0:00:00 – A\n0:30:00 – B\n1:10:00 – C',
    );
    expect(formatChapters(input, opts({ style: 'padded', separator: 'pipe' })).output).toBe(
      '00:00:00 | A\n00:30:00 | B\n01:10:00 | C',
    );
  });

  it('sorts, or reports the order when sorting is off', () => {
    const input = '0:00 A\n2:00 C\n1:00 B';
    expect(formatChapters(input, opts()).output).toBe('0:00 A\n1:00 B\n2:00 C');
    const unsorted = formatChapters(input, opts({ sort: false }));
    expect(unsorted.output).toBe('0:00 A\n2:00 C\n1:00 B');
    expect(unsorted.problems).toContain(s.outOfOrder('1:00'));
  });

  it('adds a first chapter at 0:00, with its own title, or reports the gap', () => {
    const input = '1:00 B\n2:00 C';
    expect(formatChapters(input, opts({ introTitle: 'Start' })).output).toBe(
      '0:00 Start\n1:00 B\n2:00 C',
    );
    expect(formatChapters(input, opts({ introTitle: '  ' })).output.split('\n')[0]).toBe(
      '0:00 Intro',
    );
    const without = formatChapters(input, opts({ addIntro: false }));
    expect(without.problems).toEqual([s.fewerThanThree(2), s.notFromZero('1:00')]);
  });

  it('checks the minimum length, duplicates, titles and the end of the video', () => {
    const result = formatChapters(
      '0:00 A\n0:05 B\n1:00 C\n1:00 D\n2:00\n9:58 E\n10:30 F',
      opts({ videoLength: '10:00' }),
    );
    expect(result.problems).toEqual([
      s.tooShort('0:00', 5, 10),
      s.duplicate('1:00'),
      s.noTitle('2:00'),
      s.pastEnd('10:30', '10:00'),
    ]);
    expect(
      formatChapters('0:00 A\n1:00 B\n9:55 C', opts({ videoLength: '10:00' })).problems,
    ).toEqual([s.tooShort('9:55', 5, 10)]);
  });

  it('honours a custom shortest length', () => {
    const result = formatChapters('0:00 A\n0:30 B\n1:30 C', opts({ minSeconds: 60 }));
    expect(result.problems).toEqual([s.tooShort('0:00', 30, 60)]);
  });

  it('refuses text with no time at all', () => {
    expect(() => formatChapters('just words\nmore words', opts())).toThrow(s.noChapters);
    expect(() => formatChapters('', opts())).toThrow(s.noChapters);
  });
});

describe('transform', () => {
  it('reports success, and lines left out', () => {
    const result = transform('0:00 A\n1:00 B\nnote\n2:00 C', opts());
    expect(result.notice).toEqual({ tone: 'ok', text: `${s.ready(3)} ${s.skipped(1)}` });
  });

  it('warns when there are problems', () => {
    expect(transform('0:00 A', opts()).notice).toEqual({
      tone: 'warn',
      text: s.fewerThanThree(1),
    });
  });
});
