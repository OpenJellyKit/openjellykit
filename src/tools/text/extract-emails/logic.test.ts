import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { extract } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const defaults = defaultValues(fields);
const run = (text: string, overrides: Partial<Options> = {}) =>
  extract(text, { ...defaults, ...overrides });

describe('extract emails', () => {
  it('finds the sample’s addresses, deduplicated without regard to case and sorted', () => {
    expect(run(s.sample)).toEqual({
      output: 'Jon.Park@example.com\nmaria.lopez@example.com\npress@example.org',
      notice: { tone: 'info', text: '3 email addresses, 1 duplicate removed.' },
    });
  });

  it('keeps duplicates and the order found when asked', () => {
    const text = 'b@x.io, A@x.io; b@x.io';
    expect(run(text, { unique: false, order: 'appearance' }).output).toBe('b@x.io\nA@x.io\nb@x.io');
    expect(run(text, { order: 'appearance' }).output).toBe('b@x.io\nA@x.io');
  });

  it('treats addresses differing only in case as one', () => {
    expect(run('Ann@X.io ann@x.io ANN@x.IO')).toEqual({
      output: 'Ann@x.io',
      notice: { tone: 'info', text: '1 email address, 2 duplicates removed.' },
    });
  });

  it('handles international addresses', () => {
    expect(run('Пишите: иван@почта.рф').output).toBe('иван@почта.рф');
  });

  it('says so when there is nothing to find', () => {
    expect(run('no addresses @here')).toEqual({
      output: '',
      notice: { tone: 'warn', text: s.noEmails },
    });
    expect(run('')).toEqual({ output: '', notice: { tone: 'warn', text: s.noEmails } });
  });
});

describe('extract links', () => {
  it('finds the sample’s links, trimmed of punctuation', () => {
    expect(run(s.sample, { find: 'urls' })).toEqual({
      output: [
        'https://docs.example.com/guides/launch_(2026)',
        'https://intranet.example.com/launch/review-deck?v=3',
        'www.example.org/videos/launch',
      ].join('\n'),
      notice: { tone: 'info', text: '3 links.' },
    });
  });

  it('keeps links that differ only in case apart', () => {
    expect(run('https://x.io/A https://x.io/a https://x.io/A', { find: 'urls' })).toEqual({
      output: 'https://x.io/A\nhttps://x.io/a',
      notice: { tone: 'info', text: '2 links, 1 duplicate removed.' },
    });
  });

  it('says so when there is nothing to find', () => {
    expect(run('example.com is not linked', { find: 'urls' })).toEqual({
      output: '',
      notice: { tone: 'warn', text: s.noUrls },
    });
  });

  it('copes with two megabytes of links', () => {
    const text = 'see https://example.com/page and '.repeat(60_000);
    const started = performance.now();
    expect(run(text, { find: 'urls' }).notice.text).toBe('1 link, 59,999 duplicates removed.');
    expect(performance.now() - started).toBeLessThan(5_000);
  });
});
