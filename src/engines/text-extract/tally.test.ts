import { describe, expect, it } from 'vitest';
import { GROWTH_TIMEOUT, measureGrowth } from '@/lib/growth';
import { codePointBefore, orderTally, scanHashtags, scanMentions, tally, tallyLines } from '.';

const texts = (found: { text: string }[]) => found.map((item) => item.text);

describe('codePointBefore', () => {
  it('returns the whole character before a position', () => {
    expect(codePointBefore('a😀b', 3)).toBe('😀');
    expect(codePointBefore('ab', 1)).toBe('a');
  });
  it('returns nothing at the start', () => {
    expect(codePointBefore('ab', 0)).toBe('');
  });
  it('returns a lone low surrogate as it is', () => {
    expect(codePointBefore('\uDC00x', 1)).toBe('\uDC00');
  });
});

describe('tally', () => {
  it('counts by key, keeps the first spelling and the order of first appearance', () => {
    const result = tally([
      { key: 'a', text: 'A' },
      { key: 'b', text: 'b' },
      { key: 'a', text: 'a' },
    ]);
    expect(result).toEqual([
      { key: 'a', text: 'A', count: 2, first: 0 },
      { key: 'b', text: 'b', count: 1, first: 1 },
    ]);
  });

  it('is empty for nothing found', () => {
    expect(tally([])).toEqual([]);
  });

  it('keeps a key named __proto__ like any other', () => {
    const result = tally([
      { key: '__proto__', text: '#__proto__' },
      { key: '__proto__', text: '#__proto__' },
    ]);
    expect(result).toHaveLength(1);
    expect(result[0]?.count).toBe(2);
  });
});

describe('orderTally', () => {
  const items = tally([
    { key: 'b', text: 'beta' },
    { key: 'a', text: 'Alpha' },
    { key: 'c', text: 'gamma' },
    { key: 'a', text: 'alpha' },
    { key: 'c', text: 'gamma' },
  ]);

  it('orders by appearance', () => {
    expect(texts(orderTally(items, 'appearance'))).toEqual(['beta', 'Alpha', 'gamma']);
  });

  it('orders by frequency, ties by first appearance', () => {
    expect(texts(orderTally(items, 'frequency'))).toEqual(['Alpha', 'gamma', 'beta']);
  });

  it('orders alphabetically, ignoring case and accents, with numbers in numeric order', () => {
    const mixed = tally(
      ['#item10', '#Item2', '#éclair', '#eagle'].map((t) => ({ key: t, text: t })),
    );
    expect(texts(orderTally(mixed, 'alpha'))).toEqual(['#eagle', '#éclair', '#Item2', '#item10']);
  });

  it('does not change its input', () => {
    const before = texts(items);
    orderTally(items, 'alpha');
    expect(texts(items)).toEqual(before);
  });
});

describe('tallyLines', () => {
  const items = tally([
    { key: 'x', text: '#x' },
    { key: 'x', text: '#x' },
    { key: 'y', text: '#y' },
  ]);
  it('writes one item per line', () => {
    expect(tallyLines(items, false)).toBe('#x\n#y');
  });
  it('puts the count after a tab', () => {
    expect(tallyLines(items, true)).toBe('#x\t2\n#y\t1');
  });
  it('is empty for nothing', () => {
    expect(tallyLines([], true)).toBe('');
  });
});

describe('scanHashtags', () => {
  it('finds tags in a post', () => {
    expect(
      texts(scanHashtags('Sunset at the pier #travel #Photography, then #travel again.', true)),
    ).toEqual(['#travel', '#Photography', '#travel']);
  });

  it('finds tags in other scripts and with accents', () => {
    expect(texts(scanHashtags('#東京 #café #москва #हिन्दी #مرحبا', true))).toEqual([
      '#東京',
      '#café',
      '#москва',
      '#हिन्दी',
      '#مرحبا',
    ]);
  });

  it('accepts the full-width number sign and writes it as #', () => {
    expect(texts(scanHashtags('＃日本', true))).toEqual(['#日本']);
  });

  it('merges case and composed or decomposed accents into one key', () => {
    const [a, b, c] = scanHashtags('#Café #café #CAFÉ', true);
    expect(a?.key).toBe('café');
    expect(b?.key).toBe('café');
    expect(c?.key).toBe('café');
    expect(b?.text).toBe('#café');
  });

  it('keeps case apart when asked', () => {
    const keys = scanHashtags('#Tag #tag', false).map((item) => item.key);
    expect(keys).toEqual(['Tag', 'tag']);
  });

  it('ignores numbers, entities, web addresses and # inside words', () => {
    const text =
      'Item #1 and #2024, it&#39;s at example.com/page#section or /#/route, C# and ##double';
    expect(texts(scanHashtags(text, true))).toEqual([]);
  });

  it('allows digits and underscores alongside letters', () => {
    expect(texts(scanHashtags('#web3 #2024goals #snake_case #_x', true))).toEqual([
      '#web3',
      '#2024goals',
      '#snake_case',
      '#_x',
    ]);
  });

  it('stops at punctuation and emoji', () => {
    expect(texts(scanHashtags('(#launch) #ship!🚀 #go-live', true))).toEqual([
      '#launch',
      '#ship',
      '#go',
    ]);
  });

  it('accepts a tag right after an emoji', () => {
    expect(texts(scanHashtags('🚀#launch', true))).toEqual(['#launch']);
  });

  it('is empty for empty text', () => {
    expect(scanHashtags('', true)).toEqual([]);
  });

  it(
    'handles a very long text in time that grows with its length',
    () => {
      expect(scanHashtags('word #tag '.repeat(50_000), true)).toHaveLength(50_000);
      const growth = measureGrowth(
        (size) => 'word #tag '.repeat(size),
        (text) => scanHashtags(text, true),
        { start: 500, max: 50_000 },
      );
      expect(growth.ok, growth.detail).toBe(true);
    },
    GROWTH_TIMEOUT,
  );
});

describe('scanMentions', () => {
  it('finds handles in a post', () => {
    expect(texts(scanMentions('Thanks @alice and @Bob_99! cc @alice.', true))).toEqual([
      '@alice',
      '@Bob_99',
      '@alice',
    ]);
  });

  it('keeps dots and hyphens inside a handle but not at its end', () => {
    expect(texts(scanMentions('@jane.doe. and @the-team-', true))).toEqual([
      '@jane.doe',
      '@the-team',
    ]);
  });

  it('keeps a fediverse address whole', () => {
    expect(
      texts(scanMentions('Follow @alice@mastodon.social. Or @bob@example.co.uk', true)),
    ).toEqual(['@alice@mastodon.social', '@bob@example.co.uk']);
  });

  it('does not take e-mail addresses', () => {
    expect(texts(scanMentions('mail jane.doe@example.com or a+b@test.io', true))).toEqual([]);
  });

  it('skips a handle followed by a stray @', () => {
    expect(texts(scanMentions('@broken@ and @ok', true))).toEqual(['@ok']);
  });

  it('finds handles in other scripts', () => {
    expect(texts(scanMentions('@Ñandú @用户 @иван', true))).toEqual(['@Ñandú', '@用户', '@иван']);
  });

  it('merges case unless asked not to', () => {
    expect(scanMentions('@Alice @alice', true).map((m) => m.key)).toEqual(['alice', 'alice']);
    expect(scanMentions('@Alice @alice', false).map((m) => m.key)).toEqual(['Alice', 'alice']);
  });

  it('ignores a lone @', () => {
    expect(scanMentions('meet @ 5pm @ @@', true)).toEqual([]);
  });

  it('is empty for empty text', () => {
    expect(scanMentions('', true)).toEqual([]);
  });

  it(
    'takes time in proportion to long runs of handle punctuation',
    () => {
      expect(texts(scanMentions(`@a${'.-'.repeat(200_000)}`, true))).toEqual(['@a']);
      expect(scanMentions(`@a@b${'.c-'.repeat(100_000)}`, true)).toHaveLength(1);
      expect(scanMentions('@a@b.c '.repeat(50_000), true)).toHaveLength(50_000);
      expect(scanHashtags(`#${'‍'.repeat(200_000)}a`, true)).toHaveLength(1);
      const cases: [(size: number) => string, (text: string) => unknown][] = [
        [(size) => `@a${'.-'.repeat(size)}`, (text) => scanMentions(text, true)],
        [(size) => `@a@b${'.c-'.repeat(size)}`, (text) => scanMentions(text, true)],
        [(size) => '@a@b.c '.repeat(size), (text) => scanMentions(text, true)],
        [(size) => `#${'‍'.repeat(size)}a`, (text) => scanHashtags(text, true)],
      ];
      for (const [hostile, scan] of cases) {
        const growth = measureGrowth(hostile, scan, { start: 1_000, max: 200_000 });
        expect(growth.ok, `${hostile(2)}: ${growth.detail}`).toBe(true);
      }
    },
    GROWTH_TIMEOUT,
  );
});
