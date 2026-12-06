import { defaultValues } from '@/lib/fields';
import { describe, expect, it } from 'vitest';
import { GROWTH_TIMEOUT, measureGrowth } from '@/lib/growth';
import { countInlineHashtags, FILLERS, formatCaption, isBlankLine, transform } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const defaults = defaultValues(fields) as Options;
const opts = (patch: Partial<Options> = {}): Options => ({ ...defaults, ...patch });
const B = '⠀';

describe('formatCaption', () => {
  it('fills empty lines with a Braille blank by default', () => {
    expect(formatCaption('One\n\nTwo\n\n\nThree', opts()).output).toBe(
      `One\n${B}\nTwo\n${B}\n${B}\nThree`,
    );
  });

  it('uses the chosen filler', () => {
    for (const [filler, char] of Object.entries(FILLERS)) {
      expect(formatCaption('a\n\nb', opts({ filler: filler as Options['filler'] })).output).toBe(
        `a\n${char}\nb`,
      );
    }
  });

  it('removes trailing spaces, Windows line endings and blank lines at either end', () => {
    expect(formatCaption('\n\n  \r\nHello   \r\n\r\nWorld\t\n\n', opts()).output).toBe(
      `Hello\n${B}\nWorld`,
    );
  });

  it('collapses runs of empty lines when asked', () => {
    expect(formatCaption('a\n\n\n\nb', opts({ collapse: true })).output).toBe(`a\n${B}\nb`);
  });

  it('is idempotent: lines it filled before count as empty', () => {
    const once = formatCaption('Hi\n\nthere\n\n#a #b', opts()).output;
    expect(formatCaption(once, opts()).output).toBe(once);
    const dot = formatCaption('a\n\nb', opts({ filler: 'dot' })).output;
    expect(formatCaption(dot, opts({ filler: 'dot' })).output).toBe(dot);
    expect(formatCaption(`a\nㅤ\nb`, opts()).output).toBe(`a\n${B}\nb`);
  });

  it('gathers the closing hashtags onto one line, removes repeats and keeps a gap', () => {
    const result = formatCaption(
      'Great day.\n\n#sun #Beach\n\n#beach, #sea #SUN\n#日本 #café',
      opts({ hashtagGap: 2 }),
    );
    expect(result.output).toBe(`Great day.\n${B}\n${B}\n#sun #Beach #sea #日本 #café`);
    expect(result).toMatchObject({ closingTags: 5, duplicatesRemoved: 2, totalHashtags: 5 });
  });

  it('puts the hashtags straight under the caption with a gap of 0', () => {
    expect(formatCaption('Text\n\n\n#a #b', opts({ hashtagGap: 0 })).output).toBe('Text\n#a #b');
  });

  it('never collapses the gap that was asked for', () => {
    expect(formatCaption('Text\n#a', opts({ hashtagGap: 3, collapse: true })).output).toBe(
      `Text\n${B}\n${B}\n${B}\n#a`,
    );
  });

  it('leaves hashtags inside the text alone and stops at a line with other words', () => {
    const result = formatCaption('Loving #summer\n\n#one and more\n#two', opts());
    expect(result.output).toBe(`Loving #summer\n${B}\n#one and more\n${B}\n#two`);
    expect(result.closingTags).toBe(1);
  });

  it('handles a caption made only of hashtags', () => {
    expect(formatCaption('#a #b\n#a', opts()).output).toBe('#a #b');
  });

  it('does not tidy when switched off', () => {
    const result = formatCaption('Hi\n#a #a\n\n#b', opts({ tidyHashtags: false }));
    expect(result.output).toBe(`Hi\n#a #a\n${B}\n#b`);
    expect(result.closingTags).toBeNull();
  });

  it('keeps emoji and other scripts intact', () => {
    expect(formatCaption('👨‍👩‍👧‍👦 家族\n\nمرحبا', opts()).output).toBe(`👨‍👩‍👧‍👦 家族\n${B}\nمرحبا`);
  });

  it('returns nothing for empty or blank input', () => {
    expect(formatCaption('', opts()).output).toBe('');
    expect(formatCaption(` \n${B}\n\t`, opts()).output).toBe('');
  });

  it('handles a large caption', () => {
    const big = 'line of text\n\n'.repeat(50_000);
    const result = formatCaption(big, opts());
    expect(result.filledLines).toBe(49_999);
  });

  it(
    'takes time in proportion to a caption ending in a long run of hashtag lines',
    () => {
      const caption = (count: number) =>
        `Intro\n\n${Array.from({ length: count }, (_, i) => `#${i.toString(36)}`).join('\n')}`;
      const growth = measureGrowth(caption, (text) => formatCaption(text, opts()), {
        start: 1_000,
        max: 40_000,
      });
      expect(growth.ok, growth.detail).toBe(true);
      // 160,000 one-tag lines, just under the 1 MB input limit.
      const tags = Array.from({ length: 160_000 }, (_, i) => `#${i.toString(36)}`);
      const result = formatCaption(caption(160_000), opts());
      expect(result.closingTags).toBe(160_000);
      expect(result.output).toBe(`Intro\n${B}\n${tags.join(' ')}`);
    },
    GROWTH_TIMEOUT,
  );
});

describe('helpers', () => {
  it('recognises blank lines', () => {
    expect(isBlankLine('')).toBe(true);
    expect(isBlankLine(' ​ ')).toBe(true);
    expect(isBlankLine('.')).toBe(true);
    expect(isBlankLine('..')).toBe(false);
    expect(isBlankLine('a')).toBe(false);
  });

  it('counts hashtags but not numbers, HTML entities or anchors inside words', () => {
    expect(countInlineHashtags('#one #2024 #y2k &#39; a#b #日本')).toBe(3);
  });
});

describe('transform', () => {
  it('reports what it did', () => {
    expect(transform('a\n\nb\n\n#x #x', opts()).notice).toEqual({
      tone: 'ok',
      text: s.done(2, 1, 1),
    });
    expect(transform('a', opts({ tidyHashtags: false })).notice?.text).toBe(s.done(0, null, 0));
    expect(s.done(1, 2, 0)).toBe(
      '1 empty line filled so they survive pasting. 2 hashtags at the end.',
    );
  });

  it('warns about more than 30 hashtags', () => {
    const tags = Array.from({ length: 31 }, (_, i) => `#t${i}`).join(' ');
    expect(transform(`Hi\n${tags}`, opts()).notice).toEqual({
      tone: 'warn',
      text: s.tooManyHashtags(31),
    });
  });

  it('warns about a caption over 2,200 characters', () => {
    expect(transform('a'.repeat(2201), opts()).notice).toEqual({
      tone: 'warn',
      text: s.tooLong('2,201'),
    });
    expect(transform('a'.repeat(2200), opts()).notice?.tone).toBe('ok');
  });

  it('gives empty output for empty input', () => {
    expect(transform('', opts())).toEqual({ output: '' });
  });
});
