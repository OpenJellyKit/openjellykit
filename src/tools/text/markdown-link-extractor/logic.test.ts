import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  TABLE_ROWS,
  extractLinks,
  inspectLinks,
  linksToCsv,
  referenceLabel,
  selectLinks,
  type FoundLink,
} from './logic';
import type { Options } from './options';
import { s } from './strings';

const all: Options = { show: 'all', unique: false };
const brief = (links: FoundLink[]) => links.map((l) => [l.kind, l.text, l.target, l.title]);

describe('extractLinks', () => {
  it('finds inline links and images with titles', async () => {
    const { links } = await extractLinks(
      'See [the docs](https://x.test/docs "Docs") and ![a cat](cat.png \'Cat\').\n',
    );
    expect(brief(links)).toEqual([
      ['inline', 'the docs', 'https://x.test/docs', 'Docs'],
      ['image', 'a cat', 'cat.png', 'Cat'],
    ]);
  });

  it('resolves full, collapsed and shortcut references and counts definition uses', async () => {
    const md =
      '[One][Ref] [ref][] [REF] ![pic][img] [none][missing]\n\n[ref]: /r "R"\n[img]: /i.png\n[spare]: /s\n';
    const { links, definitions } = await extractLinks(md);
    expect(brief(links)).toEqual([
      ['reference', 'One', '/r', 'R'],
      ['reference', 'ref', '/r', 'R'],
      ['reference', 'REF', '/r', 'R'],
      ['reference-image', 'pic', '/i.png', ''],
    ]);
    expect(links.map((l) => l.label)).toEqual(['ref', 'ref', 'ref', 'img']);
    expect(definitions.map((d) => [d.label, d.target, d.uses])).toEqual([
      ['ref', '/r', 3],
      ['img', '/i.png', 1],
      ['spare', '/s', 0],
    ]);
  });

  it('counts a use whose label differs from the definition only by case folding', async () => {
    const { links, definitions } = await extractLinks(
      '[Straße] and [x][MASSE]\n\n[STRASSE]: /s\n[maße]: /m\n',
    );
    expect(links.map((l) => [l.target, l.label])).toEqual([
      ['/s', 'strasse'],
      ['/m', 'masse'],
    ]);
    expect(definitions.map((d) => [d.label, d.uses])).toEqual([
      ['strasse', 1],
      ['masse', 1],
    ]);
  });

  it('gives the first of two same-label definitions the uses', async () => {
    const { links, definitions } = await extractLinks('[a]\n\n[a]: /first\n[A]: /second\n');
    expect(links[0]?.target).toBe('/first');
    expect(definitions.map((d) => d.uses)).toEqual([1, 0]);
  });

  it('finds angle-bracket, bare and email autolinks', async () => {
    const { links } = await extractLinks(
      '<https://a.test> www.b.test https://c.test/x <mailto:me@d.test>\n',
    );
    expect(brief(links)).toEqual([
      ['autolink', 'https://a.test', 'https://a.test', ''],
      ['autolink', 'www.b.test', 'http://www.b.test', ''],
      ['autolink', 'https://c.test/x', 'https://c.test/x', ''],
      ['autolink', 'mailto:me@d.test', 'mailto:me@d.test', ''],
    ]);
  });

  it('finds links in lists, quotes, tables and headings, and images inside links', async () => {
    const md =
      '# [Home](/)\n\n- [a](/a)\n  - [b](/b)\n\n> [c](/c)\n\n| x | y |\n|---|---|\n| [d](/d) | ![e](/e.png) |\n\n[![badge](/b.svg)](/ci)\n';
    const { links } = await extractLinks(md);
    expect(links.map((l) => l.target)).toEqual([
      '/',
      '/a',
      '/b',
      '/c',
      '/d',
      '/e.png',
      '/ci',
      '/b.svg',
    ]);
    expect(links[6]?.text).toBe('badge');
  });

  it('removes markup from link text', async () => {
    const { links } = await extractLinks('[**bold** `code` _em_](/x)\n');
    expect(links[0]?.text).toBe('bold code em');
  });

  it('ignores links in code', async () => {
    const { links } = await extractLinks('`[a](/a)`\n\n```\n[b](/b)\n```\n\n    [c](/c)\n');
    expect(links).toEqual([]);
  });

  it('keeps Unicode text and targets', async () => {
    const { links } = await extractLinks('[Café 🎉](https://例え.jp/パス) ![日本](/画像.png)\n');
    expect(brief(links)).toEqual([
      ['inline', 'Café 🎉', 'https://例え.jp/パス', ''],
      ['image', '日本', '/画像.png', ''],
    ]);
  });

  it('keeps a reference labelled like an object property apart', async () => {
    const { links, definitions } = await extractLinks('[x][__proto__]\n\n[__proto__]: /p\n');
    expect(links[0]?.target).toBe('/p');
    expect(definitions[0]?.uses).toBe(1);
  });

  it('handles Windows line endings', async () => {
    const { links } = await extractLinks('[a][r]\r\n\r\n[r]: /r\r\n');
    expect(links[0]?.target).toBe('/r');
  });

  it('returns nothing for empty input', async () => {
    expect(await extractLinks('')).toEqual({ links: [], definitions: [] });
    expect(await extractLinks('  \n\n ')).toEqual({ links: [], definitions: [] });
  });

  it('copes with deep nesting', async () => {
    const md = `${'> '.repeat(3000)}[deep](/d)\n`;
    const result = await extractLinks(md).catch((error: unknown) => error);
    if (result instanceof ToolError) {
      expect(result.message).toBe(s.couldNotRead);
      expect(result.detail).toBe(s.tooDeep);
    } else {
      expect((result as { links: FoundLink[] }).links.map((l) => l.target)).toEqual(['/d']);
    }
  });
});

describe('referenceLabel', () => {
  it('reads each reference form', () => {
    expect(referenceLabel('[text][My  Label]')).toBe('my label');
    expect(referenceLabel('[Text][]')).toBe('text');
    expect(referenceLabel('[Text]')).toBe('text');
    expect(referenceLabel('[a \\] b][c]')).toBe('c');
  });
});

describe('selectLinks', () => {
  const links: FoundLink[] = [
    { kind: 'inline', text: 'a', target: '/x', title: '', label: '' },
    { kind: 'image', text: 'b', target: '/i', title: '', label: '' },
    { kind: 'reference', text: 'c', target: '/x', title: '', label: 'c' },
    { kind: 'reference-image', text: 'd', target: '/i', title: '', label: 'd' },
  ];

  it('filters by kind', () => {
    expect(selectLinks(links, { show: 'links', unique: false }).map((l) => l.text)).toEqual([
      'a',
      'c',
    ]);
    expect(selectLinks(links, { show: 'images', unique: false }).map((l) => l.text)).toEqual([
      'b',
      'd',
    ]);
    expect(selectLinks(links, all)).toHaveLength(4);
  });

  it('keeps the first use of each target', () => {
    expect(selectLinks(links, { show: 'all', unique: true }).map((l) => l.text)).toEqual([
      'a',
      'b',
    ]);
  });
});

describe('linksToCsv', () => {
  it('quotes fields and guards against spreadsheet formulas', async () => {
    const csv = await linksToCsv([
      { kind: 'inline', text: 'Hello, "world"', target: '/a', title: '', label: '' },
      { kind: 'image', text: '=SUM(A1)', target: '/b', title: 't', label: '' },
    ]);
    expect(csv.split(/\r?\n/)).toEqual([
      'Type,Text,Target,Title',
      'Link,"Hello, ""world""",/a,',
      "Image,'=SUM(A1),/b,t",
    ]);
  });

  it('writes only the header when there are no rows', async () => {
    expect(await linksToCsv([])).toBe('Type,Text,Target,Title');
  });
});

describe('inspectLinks', () => {
  it('summarises the sample', async () => {
    const readout = await inspectLinks(s.sample, all);
    expect(readout.summary).toEqual({ tone: 'ok', text: s.found(7, 2) });
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats.map((x) => x.value)).toEqual([
      '7',
      '2',
      '9',
      '4',
    ]);
    expect(stats?.kind === 'stats' && stats.stats[3]?.hint).toBe(s.unusedHint(1));
  });

  it('says so when there are no links', async () => {
    const readout = await inspectLinks('Just text.\n', all);
    expect(readout.summary).toEqual({ tone: 'info', text: s.noneFound });
  });

  it('explains an empty filter result', async () => {
    const readout = await inspectLinks('[a](/a)\n', { show: 'images', unique: false });
    expect(readout.sections).toContainEqual({ kind: 'note', tone: 'info', text: s.noneOfKind });
  });

  it('caps the table and keeps every row in the CSV', async () => {
    const md = Array.from({ length: 1200 }, (_, i) => `[l${i}](/p/${i})`).join('\n\n');
    const readout = await inspectLinks(md, all);
    const table = readout.sections.find((x) => x.kind === 'table');
    expect(table?.kind === 'table' && table.rows.length).toBe(TABLE_ROWS);
    expect(readout.sections).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: s.firstRows(TABLE_ROWS, 1200),
    });
    const csv = readout.sections.find((x) => x.kind === 'code');
    expect(csv?.kind === 'code' && csv.text.trim().split(/\r?\n/)).toHaveLength(1201);
  });
});
