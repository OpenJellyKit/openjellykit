import { measure } from '@/engines/post-length';
import { defaultValues } from '@/lib/fields';
import { describe, expect, it } from 'vitest';
import { platformRule, splitThread, transform, type SplitOptions } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const defaults = defaultValues(fields) as Options;
const opts = (patch: Partial<Options> = {}): Options => ({ ...defaults, ...patch });

const squash = (text: string) => text.replace(/\s+/gu, ' ').trim();
const stripNumber = (post: string) => post.replace(/ \(?\d+\/\d+\)?$/u, '');

function assertWithin(posts: string[], options: SplitOptions) {
  const { limit, counting } = platformRule(options);
  for (const post of posts) expect(measure(post, counting)).toBeLessThanOrEqual(limit);
}

const essay = Array.from(
  { length: 40 },
  (_, i) => `Sentence number ${i + 1} says something reasonably useful about the topic.`,
).join(' ');

describe('splitThread', () => {
  it('leaves a short text as one post without a number', () => {
    expect(splitThread('  Hello there.  ', opts())).toEqual({
      posts: ['Hello there.'],
      limit: 280,
      split: false,
      length: 12,
    });
  });

  it('returns nothing for empty or blank input', () => {
    expect(splitThread('', opts()).posts).toEqual([]);
    expect(splitThread(' \n\t ', opts()).posts).toEqual([]);
  });

  it('splits at sentence ends, numbers each post and keeps every post within the limit', () => {
    const { posts } = splitThread(essay, opts());
    expect(posts.length).toBeGreaterThan(1);
    assertWithin(posts, opts());
    posts.forEach((post, index) => {
      expect(post.endsWith(` ${index + 1}/${posts.length}`)).toBe(true);
      expect(stripNumber(post)).toMatch(/topic\.$/u);
    });
    expect(squash(posts.map(stripNumber).join(' '))).toBe(squash(essay));
  });

  it('fills each post in word mode', () => {
    const bySentence = splitThread(essay, opts()).posts;
    const byWord = splitThread(essay, opts({ breakAt: 'word' })).posts;
    expect(byWord.length).toBeLessThanOrEqual(bySentence.length);
    assertWithin(byWord, opts({ breakAt: 'word' }));
    expect(squash(byWord.map(stripNumber).join(' '))).toBe(squash(essay));
  });

  it('puts the number first, in brackets, or leaves it out', () => {
    const start = splitThread(essay, opts({ numbering: 'start', numberStyle: 'paren' })).posts;
    expect(start[0]).toMatch(/^\(1\/\d+\) Sentence/u);
    const none = splitThread(essay, opts({ numbering: 'none' })).posts;
    expect(none[0]).toMatch(/topic\.$/u);
    assertWithin(none, opts({ numbering: 'none' }));
  });

  it('uses each platform’s limit and way of counting', () => {
    expect(platformRule({ platform: 'x', customLimit: 1 })).toEqual({ limit: 280, counting: 'x' });
    expect(platformRule({ platform: 'threads', customLimit: 1 }).limit).toBe(500);
    expect(platformRule({ platform: 'bluesky', customLimit: 1 }).limit).toBe(300);
    for (const platform of ['threads', 'bluesky'] as const) {
      assertWithin(splitThread(essay, opts({ platform })).posts, opts({ platform }));
    }
    const custom = opts({ platform: 'custom', customLimit: 100 });
    const posts = splitThread(essay, custom).posts;
    assertWithin(posts, custom);
    expect(posts.length).toBeGreaterThan(20);
  });

  it('counts CJK double on X, so a CJK text splits sooner', () => {
    const cjk = '今日はとても良い天気です。'.repeat(40);
    const x = splitThread(cjk, opts()).posts;
    assertWithin(x, opts());
    expect(x[0]).toMatch(/。 1\/\d+$/u);
    const threads = splitThread(cjk, opts({ platform: 'threads' })).posts;
    expect(threads.length).toBeLessThan(x.length);
    expect(x.map(stripNumber).join('')).toBe(cjk);
  });

  it('never cuts a link, and counts it as 23 on X', () => {
    const link = `https://example.com/a/very/long/path?query=${'x'.repeat(300)}&b=2`;
    const text = `${'Intro words here. '.repeat(10)}Read this: ${link}. ${'More words follow. '.repeat(20)}`;
    const posts = splitThread(text, opts()).posts;
    assertWithin(posts, opts());
    expect(posts.some((post) => post.includes(link))).toBe(true);
  });

  it('keeps emoji sequences whole', () => {
    const text = '👨‍👩‍👧‍👦'.repeat(400);
    const posts = splitThread(text, opts({ numbering: 'none' })).posts;
    expect(posts.join('')).toBe(text);
    expect(posts[0]).toBe('👨‍👩‍👧‍👦'.repeat(140));
  });

  it('hard-splits a word longer than a post', () => {
    const text = 'a'.repeat(1000);
    const posts = splitThread(text, opts()).posts;
    assertWithin(posts, opts());
    expect(posts.map(stripNumber).join('')).toBe(text);
    expect(posts).toHaveLength(4);
  });

  it('reserves room for two-digit numbers when the thread passes nine posts', () => {
    const custom = opts({ platform: 'custom', customLimit: 60 });
    const posts = splitThread(essay, custom).posts;
    expect(posts.length).toBeGreaterThan(9);
    assertWithin(posts, custom);
    expect(posts.at(-1)).toMatch(new RegExp(` ${posts.length}/${posts.length}$`, 'u'));
  });

  it('keeps paragraph breaks inside a post', () => {
    const text = `${'First paragraph sentence. '.repeat(3).trim()}\n\n${'Second one here. '.repeat(30)}`;
    const [first] = splitThread(text, opts()).posts;
    expect(first).toContain('\n\n');
  });

  it('refuses a custom limit too small for numbered posts', () => {
    expect(() => splitThread(essay, opts({ platform: 'custom', customLimit: 10 }))).toThrow(
      s.limitTooSmall(10),
    );
  });

  it('handles a long text quickly', () => {
    const big = essay.repeat(150);
    const started = performance.now();
    const posts = splitThread(big, opts()).posts;
    expect(performance.now() - started).toBeLessThan(5000);
    assertWithin(posts, opts());
  });
});

describe('transform', () => {
  it('joins posts with the chosen divider and says how many there are', () => {
    const ruled = transform(essay, opts());
    const count = ruled.output.split('\n\n---\n\n').length;
    expect(ruled.notice).toEqual({ tone: 'info', text: s.splitInto(count, 280) });
    expect(transform(essay, opts({ divider: 'blank' })).output.split('\n\n\n')).toHaveLength(count);
  });

  it('says when nothing needs splitting', () => {
    expect(transform('Short.', opts()).notice).toEqual({ tone: 'ok', text: s.fitsInOne(6, 280) });
    expect(transform('', opts())).toEqual({ output: '' });
  });
});
