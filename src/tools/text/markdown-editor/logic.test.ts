// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { applyFormat, exportHtml, fileStem, type Edit, type FormatAction } from './logic';

const words = { linkText: 'link text', cell: 'Cell' };

/** Writes an edit with « and » around the selection, for readable expectations. */
function show({ text, start, end }: Edit): string {
  return `${text.slice(0, start)}«${text.slice(start, end)}»${text.slice(end)}`;
}

/** Parses "a «b» c" into an edit with "b" selected. */
function parse(marked: string): Edit {
  const start = marked.indexOf('«');
  const end = marked.indexOf('»') - 1;
  return { text: marked.replace('«', '').replace('»', ''), start, end };
}

const run = (marked: string, action: FormatAction) =>
  show(applyFormat(parse(marked), action, words));

describe('applyFormat: inline marks', () => {
  it('wraps the selection and keeps it selected', () => {
    expect(run('say «hello» now', 'bold')).toBe('say **«hello»** now');
    expect(run('say «hello» now', 'italic')).toBe('say *«hello»* now');
    expect(run('say «hello» now', 'strike')).toBe('say ~~«hello»~~ now');
    expect(run('run «npm i» now', 'code')).toBe('run `«npm i»` now');
  });

  it('puts the cursor between new markers when nothing is selected', () => {
    expect(run('a «» b', 'bold')).toBe('a **«»** b');
  });

  it('removes markers that are already around the selection', () => {
    expect(run('say **«hello»** now', 'bold')).toBe('say «hello» now');
    expect(run('say *«hello»* now', 'italic')).toBe('say «hello» now');
    expect(run('say «**hello**» now', 'bold')).toBe('say «hello» now');
  });

  it('does not mistake bold for italic', () => {
    expect(run('**«x»**', 'italic')).toBe('***«x»***');
    expect(run('***«x»***', 'italic')).toBe('**«x»**');
    expect(run('***«x»***', 'bold')).toBe('*«x»*');
  });

  it('works at the very start and end of the text, and with emoji', () => {
    expect(run('«😀 café»', 'bold')).toBe('**«😀 café»**');
    expect(run('**«😀»**', 'bold')).toBe('«😀»');
  });
});

describe('applyFormat: links', () => {
  it('turns a selection into a link and selects the address', () => {
    expect(run('see «the docs» here', 'link')).toBe('see [the docs](«https://») here');
  });
  it('inserts a placeholder label and selects it', () => {
    expect(run('see «» here', 'link')).toBe('see [«link text»](https://) here');
  });
});

describe('applyFormat: line prefixes', () => {
  it('cycles heading levels on the selected lines', () => {
    expect(run('«Title»', 'heading')).toBe('«# Title»');
    expect(run('# «Title»', 'heading')).toBe('«## Title»');
    expect(run('### «Title»', 'heading')).toBe('«Title»');
  });

  it('makes and unmakes bulleted, numbered and task lists', () => {
    expect(run('«one\ntwo»', 'bullets')).toBe('«- one\n- two»');
    expect(run('«- one\n- two»', 'bullets')).toBe('«one\ntwo»');
    expect(run('«one\n\ntwo»', 'numbers')).toBe('«1. one\n\n2. two»');
    expect(run('«1. one\n2. two»', 'numbers')).toBe('«one\ntwo»');
    expect(run('«one»', 'tasks')).toBe('«- [ ] one»');
    expect(run('«- [x] one»', 'tasks')).toBe('«one»');
  });

  it('swaps one list marker for another', () => {
    expect(run('«- one\n- two»', 'numbers')).toBe('«1. one\n2. two»');
    expect(run('«- [ ] one»', 'bullets')).toBe('«- one»');
  });

  it('quotes and unquotes lines', () => {
    expect(run('a\n«b\nc»\nd', 'quote')).toBe('a\n«> b\n> c»\nd');
    expect(run('«> b\n> c»', 'quote')).toBe('«b\nc»');
  });

  it('works on the line holding the cursor, and not on a line the selection only touches', () => {
    expect(run('first\nsec«»ond', 'bullets')).toBe('first\n«- second»');
    expect(run('«one\n»two', 'bullets')).toBe('«- one»\ntwo');
  });

  it('works on empty text', () => {
    expect(run('«»', 'bullets')).toBe('«»');
    expect(run('«»', 'heading')).toBe('«»');
  });
});

describe('applyFormat: blocks', () => {
  it('fences a code block on lines of its own and selects the code', () => {
    expect(run('Intro «x = 1» outro', 'codeBlock')).toBe('Intro \n\n```\n«x = 1»\n```\n\n outro');
    expect(run('«»', 'codeBlock')).toBe('```\n«»\n```\n');
  });

  it('inserts a table and selects its first cell', () => {
    expect(run('Para\n«»', 'table')).toBe(
      'Para\n\n| «Cell» | Cell |\n| --- | --- |\n| Cell | Cell |\n',
    );
  });
});

describe('exportHtml', () => {
  it('makes a cleaned page titled after the first heading', async () => {
    const page = await exportHtml(
      '# Notes\n\nHi <script>x()</script>',
      { gfm: true, breaks: false },
      'Untitled',
    );
    expect(page).toContain('<title>Notes</title>');
    expect(page).toContain('<h1>Notes</h1>');
    expect(page).not.toContain('<script>');
  });
  it('uses the fallback title without a heading', async () => {
    expect(await exportHtml('text', { gfm: true, breaks: false }, 'Untitled')).toContain(
      '<title>Untitled</title>',
    );
  });
});

describe('fileStem', () => {
  it('slugs the first heading', () => {
    expect(fileStem('# Release notes 2.4!\n\ntext', 'document')).toBe('release-notes-2-4');
    expect(fileStem('## Crème brûlée', 'document')).toBe('creme-brulee');
  });
  it('falls back when there is no usable heading', () => {
    expect(fileStem('no heading', 'document')).toBe('document');
    expect(fileStem('# 東京', 'document')).toBe('document');
  });
  it('keeps names short', () => {
    expect(fileStem(`# ${'word '.repeat(40)}`, 'd').length).toBeLessThanOrEqual(60);
  });
});
