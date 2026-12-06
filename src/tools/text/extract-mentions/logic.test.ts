import { describe, expect, it } from 'vitest';
import { extractMentions } from './logic';
import { s } from './strings';

const base = { order: 'frequency', counts: true, mergeCase: true } as const;

describe('extractMentions', () => {
  it('lists each handle once with its count, most mentioned first', () => {
    const result = extractMentions('@sam hi @Lee, @lee and @sam and @LEE', base);
    expect(result.output).toBe('@Lee\t3\n@sam\t2');
    expect(result.notice).toEqual({ tone: 'ok', text: '5 mentions found, 2 different.' });
  });

  it('lists handles in order of first appearance without counts', () => {
    const options = { ...base, order: 'appearance', counts: false } as const;
    expect(extractMentions('@zed @amy @zed', options).output).toBe('@zed\n@amy');
  });

  it('lists handles alphabetically', () => {
    const options = { ...base, order: 'alpha', counts: false } as const;
    expect(extractMentions('@zed @Amy @bo', options).output).toBe('@Amy\n@bo\n@zed');
  });

  it('keeps case apart when asked', () => {
    expect(extractMentions('@Amy @amy', { ...base, mergeCase: false }).output).toBe(
      '@Amy\t1\n@amy\t1',
    );
  });

  it('works on the sample, leaving out the e-mail address', () => {
    const result = extractMentions(s.sample, base);
    expect(result.output).toBe(
      '@maria_codes\t2\n@devon.lee\t1\n@events-team\t1\n@nadia@fosstodon.org\t1',
    );
    expect(result.output).not.toContain('example.org');
  });

  it('says so when there are none', () => {
    expect(extractMentions('write to me@example.com', base)).toEqual({
      output: '',
      notice: { tone: 'info', text: 'No @mentions found.' },
    });
  });

  it('handles Unicode handles and a single mention', () => {
    const result = extractMentions('gracias @José', base);
    expect(result.output).toBe('@José\t1');
    expect(result.notice.text).toBe('1 mention found, 1 different.');
  });

  it('copes with a large text', () => {
    const text = Array.from({ length: 30_000 }, (_, i) => `reply to @user${i % 250}`).join('\n');
    expect(extractMentions(text, base).output.split('\n')).toHaveLength(250);
  });
});
