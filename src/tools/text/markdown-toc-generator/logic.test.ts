import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  buildToc,
  createSlugger,
  escapeLinkText,
  findHeadings,
  generateToc,
  githubSlug,
} from './logic';
import type { Options } from './options';
import { s } from './strings';

const base: Options = { from: '1', to: '6', style: 'dash', indent: '2', links: true };
const toc = async (md: string, options: Partial<Options> = {}) =>
  (await generateToc(md, { ...base, ...options })).output;

describe('githubSlug', () => {
  // Known answers: the ids GitHub gives these headings on a rendered README.
  it.each([
    ['Hello World', 'hello-world'],
    ['Units & measures', 'units--measures'],
    ["What's new in v2.0?", 'whats-new-in-v20'],
    ['snake_case and kebab-case', 'snake_case-and-kebab-case'],
    ['  padded  ', '--padded--'],
    ['Café Crème', 'café-crème'],
    ['日本語 の 見出し', '日本語-の-見出し'],
    ['Party 🎉 time', 'party--time'],
    ['C++ / C#', 'c--c'],
    ['Привет, мир', 'привет-мир'],
  ])('%s → %s', (text, slug) => {
    expect(githubSlug(text)).toBe(slug);
  });
});

describe('createSlugger', () => {
  it('numbers repeats in order', () => {
    const slug = createSlugger();
    expect(['Intro', 'Intro', 'Intro'].map(slug)).toEqual(['intro', 'intro-1', 'intro-2']);
  });

  it('skips a number already taken by a real heading', () => {
    const slug = createSlugger();
    expect(['Intro', 'Intro 1', 'Intro', 'Intro'].map(slug)).toEqual([
      'intro',
      'intro-1',
      'intro-2',
      'intro-3',
    ]);
  });

  it('keeps a key named like an object property apart', () => {
    const slug = createSlugger();
    expect(['__proto__', 'constructor', 'constructor'].map(slug)).toEqual([
      '__proto__',
      'constructor',
      'constructor-1',
    ]);
  });
});

describe('findHeadings', () => {
  it('reads # and underlined headings with their levels', async () => {
    const headings = await findHeadings('Title\n=====\n\nPart\n----\n\n### Deep ###\n');
    expect(headings.map((h) => [h.level, h.text, h.slug])).toEqual([
      [1, 'Title', 'title'],
      [2, 'Part', 'part'],
      [3, 'Deep', 'deep'],
    ]);
  });

  it('removes markup but keeps the visible words', async () => {
    const [heading] = await findHeadings(
      '## Use `npm i` with **care**, see [docs](https://x.test) ![logo](l.png) <b>now</b> &amp; \\#1\n',
    );
    expect(heading?.text).toBe('Use npm i with care, see docs  now & #1');
    expect(heading?.slug).toBe('use-npm-i-with-care-see-docs--now--1');
  });

  it('ignores headings inside code, HTML comments and front matter', async () => {
    const md =
      '---\ntitle: Notes\n---\n\n# Real\n\n```\n# Not a heading\n```\n\n    # indented code\n\n<!--\n# hidden\n-->\n';
    const headings = await findHeadings(md);
    expect(headings.map((h) => h.text)).toEqual(['Real']);
  });

  it('counts headings in quotes and lists for ids but marks them', async () => {
    const headings = await findHeadings('# A\n\n> # A\n\n- # A\n\n# A\n');
    expect(headings.map((h) => [h.slug, h.topLevel])).toEqual([
      ['a', true],
      ['a-1', false],
      ['a-2', false],
      ['a-3', true],
    ]);
  });

  it('handles Windows line endings and a byte order mark', async () => {
    const headings = await findHeadings('\ufeffOne\r\n===\r\n\r\n## Two\r\n');
    expect(headings.map((h) => h.text)).toEqual(['One', 'Two']);
  });

  it('decodes numeric character references', async () => {
    const [heading] = await findHeadings('# Caf&#233; &#x1F389;\n');
    expect(heading?.text).toBe('Café 🎉');
  });
});

describe('generateToc', () => {
  const doc =
    '# Guide\n\n## Install\n\n### Linux\n\n### macOS\n\n## Use\n\n#### Deep\n\n## Usage\n';

  it('nests by level with dash bullets and anchor links', async () => {
    expect(await toc(doc, { from: '2', to: '4' })).toBe(
      [
        '- [Install](#install)',
        '  - [Linux](#linux)',
        '  - [macOS](#macos)',
        '- [Use](#use)',
        '  - [Deep](#deep)',
        '- [Usage](#usage)',
      ].join('\n'),
    );
  });

  it('honours the level range', async () => {
    expect(await toc(doc, { from: '1', to: '2' })).toBe(
      '- [Guide](#guide)\n  - [Install](#install)\n  - [Use](#use)\n  - [Usage](#usage)',
    );
  });

  it('uses star bullets and four-space indent', async () => {
    expect(await toc('## A\n### B\n', { style: 'star', indent: '4' })).toBe(
      '* [A](#a)\n    * [B](#b)',
    );
  });

  it('numbers items and indents children under the text', async () => {
    const md = Array.from({ length: 10 }, (_, i) => `## S${i + 1}`).join('\n') + '\n### Child\n';
    const lines = (await toc(md, { style: 'numbered' })).split('\n');
    expect(lines[0]).toBe('1. [S1](#s1)');
    expect(lines[9]).toBe('10. [S10](#s10)');
    expect(lines[10]).toBe('    1. [Child](#child)');
  });

  it('restarts numbering in each sub-list', async () => {
    expect(await toc('## A\n### A1\n### A2\n## B\n### B1\n', { style: 'numbered' })).toBe(
      '1. [A](#a)\n   1. [A1](#a1)\n   2. [A2](#a2)\n2. [B](#b)\n   1. [B1](#b1)',
    );
  });

  it('writes plain text without links when asked', async () => {
    expect(await toc('## One\n### Two\n', { links: false })).toBe('- One\n  - Two');
  });

  it('gives repeated headings the numbered ids GitHub uses', async () => {
    expect(await toc('## Setup\n## Setup\n## Setup\n')).toBe(
      '- [Setup](#setup)\n- [Setup](#setup-1)\n- [Setup](#setup-2)',
    );
  });

  it('counts out-of-range headings when numbering ids', async () => {
    expect(await toc('# Notes\n## Notes\n', { from: '2', to: '2' })).toBe('- [Notes](#notes-1)');
  });

  it('does not nest a heading that comes before its parent level', async () => {
    expect(await toc('### Early\n## Main\n### Sub\n')).toBe(
      '- [Early](#early)\n- [Main](#main)\n  - [Sub](#sub)',
    );
  });

  it('escapes link text that would be read as Markdown', async () => {
    expect(await toc('## Use \\[brackets\\] and \\*stars\\* in snake_case\n')).toBe(
      '- [Use \\[brackets\\] and \\*stars\\* in snake_case](#use-brackets-and-stars-in-snake_case)',
    );
  });

  it('handles Unicode headings', async () => {
    expect(await toc('## Résumé 🎉\n## 日本語\n')).toBe(
      '- [Résumé 🎉](#résumé-)\n- [日本語](#日本語)',
    );
  });

  it('handles a large document', async () => {
    const md = Array.from({ length: 5000 }, (_, i) => `## Part ${i}\n\nText.\n`).join('\n');
    const result = await generateToc(md, base);
    expect(result.listed).toBe(5000);
    expect(result.output.split('\n')[4999]).toBe('- [Part 4999](#part-4999)');
  });

  it('refuses a document without headings', async () => {
    await expect(toc('Just a paragraph.\n')).rejects.toThrow(s.noHeadings);
    await expect(toc('')).rejects.toThrow(ToolError);
  });

  it('refuses a range with no headings in it, saying how many there are', async () => {
    const error = await generateToc('# Only\n', { ...base, from: '2', to: '3' }).catch((e) => e);
    expect(error).toBeInstanceOf(ToolError);
    expect(error.message).toBe(s.noneInRange(2, 3));
    expect(error.detail).toBe(s.foundElsewhere(1));
  });

  it('refuses reversed levels', () => {
    expect(() => buildToc([], { ...base, from: '4', to: '2' })).toThrow(s.levelsReversed);
  });
});

describe('escapeLinkText', () => {
  it('escapes markup characters and lone underscores only', () => {
    expect(escapeLinkText('a_b _c_ [d] `e` <f> \\')).toBe(
      'a_b \\_c\\_ \\[d\\] \\`e\\` \\<f\\> \\\\',
    );
  });
});
