import { describe, expect, it } from 'vitest';
import { formatMarkdown, setextToAtx } from './logic';
import type { Options } from './options';
import { s } from './strings';

const base: Options = { headings: 'atx', wrap: 'preserve', width: 80 };
const fmt = async (text: string, options: Partial<Options> = {}) =>
  (await formatMarkdown(text, { ...base, ...options })).output;

describe('setextToAtx', () => {
  it('rewrites level 1 and level 2 underlines', () => {
    expect(setextToAtx('Title\n=====', 1)).toBe('# Title');
    expect(setextToAtx('Part two\n---', 2)).toBe('## Part two');
  });

  it('joins a heading written over several lines', () => {
    expect(setextToAtx('First line\nsecond line\n===', 1)).toBe('# First line second line');
    expect(setextToAtx('Quoted\n> more words\n> ---', 2)).toBe('## Quoted more words');
  });

  it('escapes a trailing run of # that would read as a closing sequence', () => {
    expect(setextToAtx('Issue #\n===', 1)).toBe('# Issue \\#');
    expect(setextToAtx('##\n===', 1)).toBe('# \\##');
    expect(setextToAtx('Learn C#\n===', 1)).toBe('# Learn C#');
  });

  it('drops a hard-break backslash but keeps an escaped one', () => {
    expect(setextToAtx('One\\\ntwo\n===', 1)).toBe('# One two');
    expect(setextToAtx('Path C:\\\\\n===', 1)).toBe('# Path C:\\\\');
  });
});

describe('formatMarkdown', () => {
  it('turns underlined headings into # headings', async () => {
    const result = await formatMarkdown('Title\n=====\n\nSub\n---\n\ntext\n', base);
    expect(result.output).toBe('# Title\n\n## Sub\n\ntext\n');
    expect(result.headingsConverted).toBe(2);
  });

  it('converts an underlined heading in a file that starts with a byte order mark', async () => {
    expect(await fmt('﻿Title\n=====\n\nSub\n---\n')).toBe('﻿# Title\n\n## Sub\n');
  });

  it('keeps underlined headings when asked', async () => {
    const result = await formatMarkdown('Title\n=====\n', { ...base, headings: 'keep' });
    expect(result.output).toBe('Title\n=====\n');
    expect(result.headingsConverted).toBe(0);
  });

  it('converts headings inside quotes and lists', async () => {
    expect(await fmt('> Quote\n> ---\n')).toBe('> ## Quote\n');
    expect(await fmt('- Item\n  ===\n')).toBe('- # Item\n');
  });

  it('leaves a thematic break alone', async () => {
    expect(await fmt('Para\n\n---\n\nMore\n')).toBe('Para\n\n---\n\nMore\n');
  });

  it('normalises list markers, emphasis and ordered numbering', async () => {
    expect(await fmt('* one\n+ two\n')).toBe('- one\n\n* two\n');
    expect(await fmt('*em* and __strong__\n')).toBe('_em_ and **strong**\n');
    expect(await fmt('1) a\n2) b\n')).toBe('1. a\n2. b\n');
  });

  it('collapses runs of blank lines', async () => {
    expect(await fmt('a\n\n\n\n\nb\n')).toBe('a\n\nb\n');
  });

  it('aligns tables and keeps column alignment markers', async () => {
    expect(await fmt('| a | bb |\n|:-|--:|\n| long cell | x |\n')).toBe(
      '| a         |  bb |\n| :-------- | --: |\n| long cell |   x |\n',
    );
  });

  it('leaves code blocks untouched', async () => {
    const code = '```js\nconst  a=1\n```\n';
    expect(await fmt(code)).toBe(code);
  });

  it('wraps, unwraps or keeps prose lines', async () => {
    const words = 'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu';
    expect(await fmt(`${words}\n`, { wrap: 'always', width: 40 })).toBe(
      'alpha beta gamma delta epsilon zeta eta\ntheta iota kappa lambda mu\n',
    );
    expect(await fmt('one\ntwo\n', { wrap: 'never' })).toBe('one two\n');
    expect(await fmt('one\ntwo\n', { wrap: 'preserve' })).toBe('one\ntwo\n');
  });

  it('keeps front matter', async () => {
    expect(await fmt('---\ntitle: x\n---\n\nText\n')).toBe('---\ntitle: x\n---\n\nText\n');
  });

  it('handles Unicode text and headings', async () => {
    expect(await fmt('Café 🎉 日本語\n===\n\n* naïve\n')).toBe('# Café 🎉 日本語\n\n- naïve\n');
  });

  it('normalises Windows line endings', async () => {
    expect(await fmt('Title\r\n=====\r\n\r\ntext\r\n')).toBe('# Title\n\ntext\n');
  });

  it('reports unchanged input', async () => {
    const result = await formatMarkdown('# Tidy\n\nAlready fine.\n', base);
    expect(result.changed).toBe(false);
  });

  it('formats empty and whitespace-only input to nothing', async () => {
    expect(await fmt('')).toBe('');
    expect(await fmt('   \n\n  ')).toBe('');
  });

  it('copes with unclosed constructs', async () => {
    expect(await fmt('[a\n\n```\nx')).toBe('[a\n\n```\nx\n```\n');
  });

  it('formats a long document', async () => {
    const doc = Array.from({ length: 400 }, (_, i) => `Heading ${i}\n---\n* item ${i}\n`).join(
      '\n',
    );
    const output = await fmt(doc);
    expect(output.match(/^## Heading/gm)).toHaveLength(400);
    expect(output).not.toMatch(/^---$/m);
  });

  it('has a message for a formatting failure', () => {
    expect(s.couldNotFormat).toMatch(/could not be formatted/);
  });
});
