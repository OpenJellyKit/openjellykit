import { describe, expect, it } from 'vitest';
import { GROWTH_TIMEOUT, measureGrowth } from '@/lib/growth';
import { defaultValues } from '@/lib/fields';
import { ToolError } from '@/lib/errors';
import {
  buildCommit,
  commitCommand,
  commitReadout,
  parseFooters,
  shellQuote,
  wrapText,
} from './logic';
import { fields, type Inputs } from './options';

const base: Inputs = { ...defaultValues(fields), description: 'add a thing' };
const make = (patch: Partial<Inputs>) => buildCommit({ ...base, ...patch });

describe('buildCommit header', () => {
  it('builds the spec examples', () => {
    expect(
      make({ type: 'feat', description: 'allow provided config object to extend other configs' })
        .header,
    ).toBe('feat: allow provided config object to extend other configs');
    expect(make({ type: 'feat', scope: 'lang', description: 'add Polish language' }).header).toBe(
      'feat(lang): add Polish language',
    );
    expect(
      make({ type: 'feat', scope: 'api', breaking: true, description: 'send an email' }).header,
    ).toBe('feat(api)!: send an email');
    expect(make({ type: 'docs', description: 'correct spelling of CHANGELOG' }).message).toBe(
      'docs: correct spelling of CHANGELOG',
    );
  });

  it('collapses whitespace in the description and trims the scope', () => {
    expect(make({ scope: '  core ', description: '  fix   the\tthing ' }).header).toBe(
      'feat(core): fix the thing',
    );
  });

  it('keeps Unicode as written', () => {
    const commit = make({ scope: 'i18n', description: 'ajouter le français 🇫🇷 et 日本語' });
    expect(commit.header).toBe('feat(i18n): ajouter le français 🇫🇷 et 日本語');
  });

  it('refuses an empty description and a bad scope', () => {
    expect(() => make({ description: '   ' })).toThrow('Write a short description of the change.');
    expect(() => make({ scope: 'a(b)' })).toThrow(
      'The scope cannot contain brackets, a colon or a line break.',
    );
    expect(() => make({ scope: 'a:b' })).toThrow(ToolError);
  });
});

describe('buildCommit message', () => {
  it('joins header, body and footers with blank lines', () => {
    const commit = make({
      type: 'fix',
      description: 'prevent racing of requests',
      body: 'Introduce a request id.\n\nRemove timeouts.',
      footers: 'Reviewed-by: Z\nRefs: #123',
    });
    expect(commit.message).toBe(
      'fix: prevent racing of requests\n\nIntroduce a request id.\n\nRemove timeouts.\n\nReviewed-by: Z\nRefs: #123',
    );
  });

  it('writes a breaking-change note as the first footer, only when breaking is on', () => {
    const on = make({ breaking: true, breakingNote: 'config is now YAML', footers: 'Refs: #9' });
    expect(on.message).toBe('feat!: add a thing\n\nBREAKING CHANGE: config is now YAML\nRefs: #9');
    const off = make({ breaking: false, breakingNote: 'ignored' });
    expect(off.message).toBe('feat: add a thing');
  });

  it('treats a BREAKING CHANGE footer as breaking without adding !', () => {
    const commit = make({ type: 'fix', footers: 'BREAKING CHANGE: drops Node 16' });
    expect(commit.header).toBe('fix: add a thing');
    expect(commit.breaking).toBe(true);
    expect(commit.impact).toBe('major');
  });

  it('works out the release impact', () => {
    expect(make({ type: 'feat' }).impact).toBe('minor');
    expect(make({ type: 'fix' }).impact).toBe('patch');
    expect(make({ type: 'chore' }).impact).toBe('none');
    expect(make({ type: 'chore', breaking: true }).impact).toBe('major');
  });

  it('wraps the body only when asked', () => {
    const long = 'word '.repeat(30).trim();
    expect(make({ body: long, wrapBody: false }).body).toBe(long);
    const wrapped = make({ body: long, wrapBody: true }).body.split('\n');
    expect(wrapped.length).toBeGreaterThan(1);
    for (const line of wrapped) expect(line.length).toBeLessThanOrEqual(72);
  });

  it('gives advice without refusing', () => {
    expect(make({ description: 'Add a thing.' }).advice).toHaveLength(2);
    expect(make({ description: 'x'.repeat(80) }).advice[0]).toContain('86 characters');
    expect(make({ scope: 'two words' }).advice).toHaveLength(1);
    expect(make({}).advice).toEqual([]);
  });
});

describe('parseFooters', () => {
  it('reads both separators and continuation lines', () => {
    expect(parseFooters('Refs #133\nReviewed-by: Ana\n  and Ben\n\nBREAKING-CHANGE: x')).toEqual([
      { token: 'Refs', separator: ' #', value: '133' },
      { token: 'Reviewed-by', separator: ': ', value: 'Ana\nand Ben' },
      { token: 'BREAKING-CHANGE', separator: ': ', value: 'x' },
    ]);
    expect(parseFooters('')).toEqual([]);
    expect(parseFooters('  \n\r\n')).toEqual([]);
  });

  it('names the line that is not a footer', () => {
    expect(() => parseFooters('Refs: #1\nReviewed by: Ana')).toThrow(
      'Footer line 2 (“Reviewed by: Ana”) is not in the form Token: value or Token #value.',
    );
    expect(() => parseFooters('Refs:')).toThrow(ToolError);
    expect(() => parseFooters('  indented')).toThrow(
      'The first footer line cannot be indented: it has no footer to continue.',
    );
  });

  it('keeps hostile tokens as plain data', () => {
    expect(parseFooters('constructor: x')).toEqual([
      { token: 'constructor', separator: ': ', value: 'x' },
    ]);
    expect(() => parseFooters('__proto__: x')).toThrow(ToolError);
  });
});

describe('wrapText', () => {
  it('wraps at word boundaries and never splits a long word', () => {
    const url = `https://example.com/${'a'.repeat(90)}`;
    expect(wrapText(`see ${url} now`, 72)).toBe(`see\n${url}\nnow`);
    expect(wrapText('aaa bbb ccc', 7)).toBe('aaa bbb\nccc');
  });

  it('keeps short and indented lines and aligns list items', () => {
    expect(wrapText('short\n\n    code that is long enough to pass the limit', 10)).toBe(
      'short\n\n    code that is long enough to pass the limit',
    );
    expect(wrapText('- one two three four', 10)).toBe('- one two\n  three\n  four');
  });

  it('counts code points, not UTF-16 units', () => {
    expect(wrapText('😀😀😀 😀😀', 6)).toBe('😀😀😀 😀😀');
    expect(wrapText('', 72)).toBe('');
  });

  it(
    'wraps a very large body in time that grows with its length',
    () => {
      const body = (words: number) => 'lorem ipsum dolor '.repeat(words);
      const growth = measureGrowth(body, (text) => wrapText(text), { start: 50, max: 20_000 });
      expect(growth.ok, growth.detail).toBe(true);
      const out = wrapText(body(20_000));
      expect(out.split('\n').every((line) => line.length <= 72)).toBe(true);
    },
    GROWTH_TIMEOUT,
  );
});

describe('commitCommand', () => {
  it('quotes each block for a POSIX shell', () => {
    expect(shellQuote("it's")).toBe(`'it'\\''s'`);
    const commit = make({ type: 'fix', description: "don't crash", footers: 'Refs: #2' });
    expect(commitCommand(commit)).toBe(`git commit -m 'fix: don'\\''t crash' -m 'Refs: #2'`);
  });
});

describe('commitReadout', () => {
  it('leads with the impact and shows the message', () => {
    const readout = commitReadout({ ...base, type: 'fix' });
    expect(readout.summary?.tone).toBe('ok');
    const [stats, message] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats[0]?.value).toBe('Patch');
    expect(message?.kind === 'code' && message.text).toBe('fix: add a thing');
  });

  it('warns with a count when there is advice', () => {
    const readout = commitReadout({ ...base, description: 'Add it.' });
    expect(readout.summary).toEqual({
      tone: 'warn',
      text: 'This is a valid Conventional Commits message, with 2 suggestions.',
    });
  });
});
