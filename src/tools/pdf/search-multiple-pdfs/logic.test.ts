import { describe, expect, it } from 'vitest';
import type { TextRun } from '@/engines/pdf-text';
import {
  buildMatcher,
  contextAround,
  escapeRegExp,
  hasNoText,
  hitsCsv,
  indexSize,
  isWholeWord,
  MAX_COUNT,
  MAX_HITS,
  MAX_SHOWN,
  pageText,
  searchPdfs,
  searchReadout,
  type IndexedPdf,
} from './logic';
import type { Options } from './options';

const options = (overrides: Partial<Options> = {}): Options => ({
  query: '',
  mode: 'text',
  matchCase: false,
  wholeWord: false,
  ...overrides,
});

const run = (text: string, y: number, eol = true): TextRun => ({
  text,
  x: 0,
  y,
  width: text.length * 5,
  size: 10,
  eol,
  rtl: false,
  horizontal: true,
});

const docs: IndexedPdf[] = [
  { name: 'contract.pdf', pages: ['The tenant pays rent monthly.', 'Rent is due on the 1st.'] },
  { name: 'invoice.pdf', pages: ['Invoice INV-2024-001 for rental equipment.'] },
  { name: 'scan.pdf', pages: ['', ''] },
];

describe('pageText', () => {
  it('joins lines with spaces and closes words hyphenated at a line end', () => {
    expect(pageText([run('The agree-', 700), run('ment was signed', 688)])).toBe(
      'The agreement was signed',
    );
    expect(pageText([run('  Mixed   spacing ', 700)])).toBe('Mixed spacing');
    expect(pageText([])).toBe('');
  });
});

describe('buildMatcher', () => {
  it('returns nothing for an empty search', () => {
    expect(buildMatcher(options())).toBeNull();
    expect(buildMatcher(options({ query: '   ' }))).toBeNull();
    expect(buildMatcher(options({ mode: 'regex' }))).toBeNull();
  });

  it('treats text literally and lets a space match any spacing', () => {
    const matcher = buildMatcher(options({ query: 'a.b (c)' }));
    expect(matcher?.source).toBe('a\\.b\\s+\\(c\\)');
    expect('A.B   (C)'.match(matcher as RegExp)).toEqual(['A.B   (C)']);
    expect('axb (c)'.match(matcher as RegExp)).toBeNull();
  });

  it('reports a malformed pattern in words', () => {
    expect(() => buildMatcher(options({ mode: 'regex', query: '(unclosed' }))).toThrow(
      'That pattern is not a valid regular expression.',
    );
  });

  it('accepts escapes that only unicode mode forbids', () => {
    expect(buildMatcher(options({ mode: 'regex', query: 'INV\\-\\d+' }))).not.toBeNull();
  });

  it('escapes every special character', () => {
    const special = '.*+?^${}()|[]\\/';
    expect(new RegExp(escapeRegExp(special), 'u').test(`x${special}y`)).toBe(true);
  });
});

describe('isWholeWord', () => {
  it('checks only the edges that are letters or digits', () => {
    expect(isWholeWord('cart art', 5, 8)).toBe(true);
    expect(isWholeWord('cart art', 1, 4)).toBe(false);
    expect(isWholeWord('use C++ now', 4, 7)).toBe(true);
    expect(isWholeWord('naïve café', 6, 10)).toBe(true);
    expect(isWholeWord('cafés', 0, 4)).toBe(false);
    expect(isWholeWord('日本語', 0, 2)).toBe(false);
    expect(isWholeWord('😀test😀', 2, 6)).toBe(true);
  });
});

describe('contextAround', () => {
  it('gives up to 60 characters each side, cut at a space, with ellipses', () => {
    const text = `${'word '.repeat(30)}TARGET${' more'.repeat(30)}`;
    const start = text.indexOf('TARGET');
    const { before, after } = contextAround(text, start, start + 6);
    expect(before.startsWith('…')).toBe(true);
    expect(before.length).toBeLessThanOrEqual(61);
    expect(before.slice(1).startsWith('word')).toBe(true);
    expect(after.endsWith('…')).toBe(true);
    expect(after.length).toBeLessThanOrEqual(61);
  });

  it('adds no ellipsis at the edges of the page', () => {
    expect(contextAround('a match here', 2, 7)).toEqual({ before: 'a ', after: ' here' });
  });

  it('never splits an emoji', () => {
    const text = `${'😀'.repeat(40)}X${'😀'.repeat(40)}`;
    const start = text.indexOf('X');
    const { before, after } = contextAround(text, start, start + 1);
    expect(before.slice(1)).toMatch(/^(?:😀)+$/u);
    expect(after.slice(0, -1)).toMatch(/^(?:😀)+$/u);
  });
});

describe('searchPdfs', () => {
  it('finds every match in every file, ignoring case by default', () => {
    const result = searchPdfs(docs, options({ query: 'rent' }));
    expect(result.total).toBe(3);
    expect(result.perFile).toEqual([2, 1, 0]);
    expect(result.hits.map((hit) => [hit.file, hit.page, hit.match])).toEqual([
      [0, 1, 'rent'],
      [0, 2, 'Rent'],
      [1, 1, 'rent'],
    ]);
    expect(result.hits[0]).toMatchObject({ before: 'The tenant pays ', after: ' monthly.' });
  });

  it('matches case and whole words when asked', () => {
    expect(searchPdfs(docs, options({ query: 'Rent', matchCase: true })).total).toBe(1);
    expect(searchPdfs(docs, options({ query: 'rent', wholeWord: true })).total).toBe(2);
  });

  it('finds a whole word after a partial match of it', () => {
    const result = searchPdfs(
      [{ name: 'a', pages: ['cart art'] }],
      options({ query: 'art', wholeWord: true }),
    );
    expect(result.hits.map((hit) => hit.before)).toEqual(['cart ']);
  });

  it('runs regular expressions, ignoring the whole-word option', () => {
    const result = searchPdfs(
      docs,
      options({ mode: 'regex', query: 'INV-\\d{4}-\\d+', wholeWord: true }),
    );
    expect(result.hits.map((hit) => hit.match)).toEqual(['INV-2024-001']);
  });

  it('skips empty matches instead of looping', () => {
    expect(searchPdfs(docs, options({ mode: 'regex', query: 'x*' })).total).toBe(0);
    expect(searchPdfs(docs, options({ mode: 'regex', query: '(?:)' })).total).toBe(0);
  });

  it('searches Unicode text', () => {
    const pages: IndexedPdf[] = [{ name: 'ü.pdf', pages: ['Größe und GRÖSSE, 東京 😀 東京'] }];
    expect(searchPdfs(pages, options({ query: 'größe' })).total).toBe(1);
    expect(searchPdfs(pages, options({ query: '東京' })).total).toBe(2);
    expect(searchPdfs(pages, options({ query: '😀' })).total).toBe(1);
  });

  it('applies whole words to accented letters and finds matches next to empty ones', () => {
    const pages: IndexedPdf[] = [{ name: 'f.pdf', pages: ['cafés café CAFÉ décafé'] }];
    expect(searchPdfs(pages, options({ query: 'café', wholeWord: true })).total).toBe(2);
    const mixed = searchPdfs(
      [{ name: 'm.pdf', pages: ['baaa 😀 aa'] }],
      options({ mode: 'regex', query: 'a*' }),
    );
    expect(mixed.hits.map((hit) => hit.match)).toEqual(['aaa', 'aa']);
  });

  it('finds a match at the very end of a large page without a slowdown', () => {
    const page = `${'lorem ipsum '.repeat(400_000)}needle`;
    const started = Date.now();
    const result = searchPdfs([{ name: 'big.pdf', pages: [page] }], options({ query: 'needle' }));
    expect(result.total).toBe(1);
    expect(result.hits[0]?.after).toBe('');
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it('returns nothing for an empty query or no files', () => {
    expect(searchPdfs(docs, options()).total).toBe(0);
    expect(searchPdfs([], options({ query: 'x' }))).toEqual({
      hits: [],
      total: 0,
      perFile: [],
      capped: false,
    });
  });

  it('keeps the first matches and stops counting at the cap', () => {
    const big: IndexedPdf[] = [{ name: 'big.pdf', pages: ['a '.repeat(MAX_COUNT + 10)] }];
    const result = searchPdfs(big, options({ query: 'a' }));
    expect(result.hits).toHaveLength(MAX_HITS);
    expect(result.total).toBe(MAX_COUNT);
    expect(result.capped).toBe(true);
  });
});

describe('searchReadout', () => {
  it('summarises, shows each file with its matches, and flags scanned files', () => {
    const readout = searchReadout(docs, searchPdfs(docs, options({ query: 'rent' })));
    expect(readout.summary).toEqual({ tone: 'ok', text: '3 matches in 2 of 3 PDFs' });
    const titles = readout.sections.map((section) => ('title' in section ? section.title : null));
    expect(titles).toContain('contract.pdf: 2 matches');
    expect(titles).toContain('invoice.pdf: 1 match');
    const first = readout.sections[0];
    expect(first?.kind === 'segments' && first.segments[0]?.text).toBe('Page 1: The tenant pays ');
    expect(first?.kind === 'segments' && first.segments[1]).toEqual({ text: 'rent', tone: 'hit' });
    expect(readout.sections).toContainEqual({
      kind: 'note',
      tone: 'warn',
      text: 'One PDF has no text layer (it is probably scanned), so it cannot be searched.',
    });
  });

  it('says so when nothing matches', () => {
    const readout = searchReadout(docs, searchPdfs(docs, options({ query: 'zebra' })));
    expect(readout.summary).toEqual({ tone: 'neutral', text: 'No matches in 3 PDFs' });
  });

  it('shows only the first matches and says how many there are', () => {
    const many: IndexedPdf[] = [{ name: 'm.pdf', pages: ['x '.repeat(MAX_SHOWN + 20)] }];
    const readout = searchReadout(many, searchPdfs(many, options({ query: 'x' })));
    const shown = readout.sections[0];
    expect(shown?.kind === 'segments' && shown.segments.length).toBe(MAX_SHOWN * 3);
    expect(readout.sections).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: 'Showing the first 500 of 520 matches. The CSV lists all of them.',
    });
  });

  it('lists the files that had no match', () => {
    const readout = searchReadout(docs, searchPdfs(docs, options({ query: 'invoice' })));
    expect(readout.sections).toContainEqual({
      kind: 'rows',
      title: 'No matches in',
      rows: [{ label: 'File', value: 'contract.pdf' }],
    });
  });
});

describe('hitsCsv', () => {
  it('writes every kept match with quoting and formula protection', () => {
    const tricky: IndexedPdf[] = [{ name: 'a,b.pdf', pages: ['=cmd "quoted" text'] }];
    const csv = hitsCsv(tricky, searchPdfs(tricky, options({ query: '=cmd' })));
    expect(csv).toBe('﻿File,Page,Before,Match,After\r\n"a,b.pdf",1,,\'=cmd," ""quoted"" text"\r\n');
  });
});

describe('index helpers', () => {
  it('measures text and spots files with none', () => {
    expect(indexSize(docs)).toBe(29 + 23 + 42);
    expect(hasNoText(docs[2] as IndexedPdf)).toBe(true);
    expect(hasNoText(docs[0] as IndexedPdf)).toBe(false);
  });
});
