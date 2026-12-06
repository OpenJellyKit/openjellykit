import { describe, expect, it } from 'vitest';
import { extractHashtags } from './logic';
import { s } from './strings';

const base = { order: 'frequency', counts: true, mergeCase: true } as const;

describe('extractHashtags', () => {
  it('lists each tag once with its count, most used first', () => {
    const result = extractHashtags('#b #a #B #c #a #b', base);
    expect(result.output).toBe('#b\t3\n#a\t2\n#c\t1');
    expect(result.notice).toEqual({ tone: 'ok', text: '6 hashtags found, 3 different.' });
  });

  it('lists tags without counts, in order of first appearance', () => {
    expect(
      extractHashtags('#b #a #B', { ...base, order: 'appearance', counts: false }).output,
    ).toBe('#b\n#a');
  });

  it('lists tags alphabetically', () => {
    const options = { ...base, order: 'alpha', counts: false } as const;
    expect(extractHashtags('#zeta #Alpha #beta', options).output).toBe('#Alpha\n#beta\n#zeta');
  });

  it('keeps tags that differ only in case apart when asked', () => {
    expect(extractHashtags('#Tag #tag #tag', { ...base, mergeCase: false }).output).toBe(
      '#tag\t2\n#Tag\t1',
    );
  });

  it('counts one hashtag', () => {
    expect(extractHashtags('#solo', base).notice.text).toBe('1 hashtag found, 1 different.');
  });

  it('works on the sample', () => {
    const result = extractHashtags(s.sample, base);
    expect(result.output.split('\n')[0]).toBe('#sunset\t2');
    expect(result.output).toContain('#旅行\t1');
    expect(result.notice.text).toBe('10 hashtags found, 7 different.');
  });

  it('says so when there are none', () => {
    expect(extractHashtags('no tags here, only C# and #1', base)).toEqual({
      output: '',
      notice: { tone: 'info', text: 'No hashtags found.' },
    });
  });

  it('copes with a large text', () => {
    const text = Array.from({ length: 20_000 }, (_, i) => `post ${i} #tag${i % 100}x`).join('\n');
    const result = extractHashtags(text, base);
    expect(result.output.split('\n')).toHaveLength(100);
    expect(result.notice.text).toBe('20,000 hashtags found, 100 different.');
  });
});
