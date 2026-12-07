import { describe, expect, it } from 'vitest';
import { categories, isCategoryId } from '@/content/categories';
import { notYetEntries, type NotYetEntry } from '@/content/not-yet';
import { popularToolIds } from '@/content/popular';
import { synonymGroups } from '@/content/synonyms';
import { createKindLookup, normalise } from '@/lib/search';
import { toolId } from '@/lib/tool';
import { allTools } from './registry';
import {
  createSearchContext,
  findNotYet,
  FIRST_ROWS,
  MAX_ROWS,
  namedCategory,
  readSearchIndex,
  searchView,
  type SearchIndexFile,
  type SearchRow,
} from './search-answer';
import { buildSearchIndex } from './search-index';

const index = buildSearchIndex();
const context = createSearchContext(index, {
  synonymGroups,
  popularity: popularToolIds,
  notYet: notYetEntries,
  categories,
});

const describeRow = (row: SearchRow) =>
  row.type === 'tool'
    ? `${row.closest ? 'closest' : 'tool'}:${row.id}`
    : row.type === 'not-yet'
      ? `not-yet:${row.entry.key}`
      : row.type === 'category'
        ? `category:${row.id}${row.pinned ? ':pinned' : ''}`
        : row.type === 'more'
          ? `more:${row.count}`
          : 'browse';

const rows = (query: string, expanded = false) =>
  searchView(context, query, expanded).rows.map(describeRow);

describe('the search index', () => {
  it('carries a row for every tool, with the kinds it takes and makes', () => {
    expect(index.v).toBe(2);
    expect(index.tools).toHaveLength(allTools.length);
    const { docs } = readSearchIndex(index);
    const extract = docs.find((doc) => doc.id === 'media/extract-audio-from-video');
    expect(extract?.accepts).toContain('video/mp4');
    expect(extract?.produces).toContain('audio/wav');
    expect(extract?.converts).toBe(true);
    expect(docs.find((doc) => doc.id === 'image/png-to-jpg')?.host).toBe('image/image-converter');
    expect(docs.find((doc) => doc.id === 'pdf/merge-pdf')?.host).toBeUndefined();
  });

  it('leaves "any file" out of a tool’s kinds', () => {
    const { docs } = readSearchIndex(index);
    expect(docs.find((doc) => doc.id === 'files/zip-maker')?.accepts).toEqual([]);
  });

  it('reads an index written before kinds were added', () => {
    const old = { v: 1, tools: [['pdf/merge-pdf', 'Merge PDF', 'Combine PDFs.', 'join']] };
    const { docs, kinds } = readSearchIndex(old as unknown as SearchIndexFile);
    expect(kinds).toEqual([]);
    expect(docs[0]).toMatchObject({ id: 'pdf/merge-pdf', keywords: ['join'], accepts: [] });
  });
});

describe('search rows', () => {
  it('pins the category a query names, then lists its most used tools', () => {
    const pdf = rows('pdf');
    expect(pdf[0]).toBe('category:pdf:pinned');
    expect(pdf.slice(1, 4)).toEqual([
      'tool:pdf/merge-pdf',
      'tool:pdf/split-pdf',
      'tool:pdf/compress-pdf',
    ]);
    expect(rows('images')[0]).toBe('category:image:pinned');
    expect(rows('developer tools')).toEqual(['category:code:pinned']);
  });

  it('shows eight tools, then how many more there are', () => {
    const view = searchView(context, 'pdf', false);
    const tools = view.rows.filter((row) => row.type === 'tool');
    expect(tools).toHaveLength(FIRST_ROWS);
    const more = view.rows.find((row) => row.type === 'more');
    const all = context.searcher.answer('pdf').hits.length;
    expect(more).toEqual({ type: 'more', count: Math.min(all, MAX_ROWS) - FIRST_ROWS });
  });

  it('shows the rest in place once expanded, keeping the first eight where they were', () => {
    const before = rows('pdf');
    const after = rows('pdf', true);
    expect(after.slice(0, 1 + FIRST_ROWS)).toEqual(before.slice(0, 1 + FIRST_ROWS));
    expect(after.some((row) => row.startsWith('more:'))).toBe(false);
    expect(after.filter((row) => row.startsWith('tool:')).length).toBeGreaterThan(FIRST_ROWS);
  });

  it('counts the tools in a category row', () => {
    const view = searchView(context, 'pdf', false);
    const row = view.rows[0];
    const count = allTools.filter((tool) => tool.category === 'pdf').length;
    expect(row).toEqual({ type: 'category', id: 'pdf', count, pinned: true });
  });

  it('ends a search that misses one word with closest matches and two ways out', () => {
    const view = searchView(context, 'merge pdf spreadsheetzz', false);
    expect(view.exact).toBe(false);
    const listed = view.rows.map(describeRow);
    expect(listed[0]).toBe('closest:pdf/merge-pdf');
    expect(listed.slice(-2)).toEqual(['category:pdf', 'browse']);
  });

  it('answers a PDF comparison with the tool that does it, first', () => {
    for (const query of ['compare pdf', 'compare pdfs', 'pdf diff', 'diff two pdfs']) {
      expect(rows(query)[0], query).toBe('tool:pdf/compare-pdfs');
    }
  });

  it('answers a request to edit a PDF with the editor, first', () => {
    for (const query of [
      'edit pdf',
      'pdf editor',
      'annotate pdf',
      'edit pdf file',
      'write on pdf',
    ]) {
      expect(rows(query)[0], query).toBe('tool:pdf/pdf-editor');
    }
  });

  it('still names a way out when nothing at all matches', () => {
    const view = searchView(context, 'qwxzv', false);
    expect(view.exact).toBe(false);
    expect(view.rows.map(describeRow)).toEqual(['browse']);
  });

  it('answers a request to trace a picture with the tracer, first', () => {
    for (const query of [
      'png to svg',
      'jpg to svg',
      'jpeg to svg',
      'vectorize image',
      'trace image to svg',
    ]) {
      const view = searchView(context, query, false);
      expect(view.rows[0], query).toMatchObject({
        type: 'tool',
        id: 'image/image-to-svg-tracer',
      });
      expect(
        view.rows.some((row) => row.type === 'not-yet'),
        query,
      ).toBe(false);
    }
  });

  it('puts one honest "not here yet" row first, opening the closest tool', () => {
    const view = searchView(context, 'speech to text', false);
    expect(view.rows[0]).toMatchObject({
      type: 'not-yet',
      entry: { key: 'speech-to-text' },
      closest: { tool: 'media/voice-recorder' },
    });
    expect(view.rows.filter((row) => row.type === 'not-yet')).toHaveLength(1);
    expect(searchView(context, 'remove background', false).rows[0]).toMatchObject({
      type: 'not-yet',
      entry: { key: 'ai-background' },
      closest: { tool: 'image/remove-solid-background' },
    });
  });

  it('answers joining videos with the tool that does it, now that it exists', () => {
    for (const query of [
      'merge videos',
      'join videos',
      'combine videos',
      'video merger',
      'merge video',
      'join mp4',
    ]) {
      const view = searchView(context, query, false);
      expect(view.rows[0], query).toMatchObject({ type: 'tool', id: 'media/video-merger' });
      expect(
        view.rows.some((row) => row.type === 'not-yet'),
        query,
      ).toBe(false);
    }
  });
});

describe('findNotYet', () => {
  const lookup = context.searcher.kinds;
  const find = (query: string) =>
    findNotYet(query, notYetEntries, context.searcher.answer(query), lookup)?.key;

  it('matches conversions by kind, whatever the extension', () => {
    // No entry of the live list asks by conversion any more, so the matching is shown on one
    // made for the purpose: "jpeg" is the kind "jpg" names, and a PNG is not asked for.
    const wanted: NotYetEntry = {
      key: 'photo-to-vector',
      title: 'Photo to vector',
      convert: [['jpg', 'svg']],
      closest: 'image',
    };
    const findIn = (query: string) =>
      findNotYet(query, [wanted], context.searcher.answer(query), lookup)?.key;
    expect(findIn('jpeg to svg')).toBe('photo-to-vector');
    expect(findIn('convert jpg 2 svg')).toBe('photo-to-vector');
    expect(findIn('png to svg')).toBeUndefined();
    expect(findIn('svg to jpg')).toBeUndefined();
    // Shipped: image-to-svg-tracer is a live tool, so tracing is no longer "not here yet".
    expect(find('jpeg to svg')).toBeUndefined();
    expect(find('png to svg')).toBeUndefined();
    expect(find('vectorize image')).toBeUndefined();
    expect(find('trace image')).toBeUndefined();
    // Shipped: video-to-mp3, audio-to-mp3, wav-to-mp3 and m4a-to-mp3 are live tools.
    expect(find('mp4 to mp3')).toBeUndefined();
    expect(find('mov 2 mp3')).toBeUndefined();
    expect(find('m4a to mp3')).toBeUndefined();
    expect(find('xlsx to pdf')).toBeUndefined();
    expect(find('pdf to docx')).toBeUndefined();
    expect(find('mp3 to wav')).toBeUndefined();
    expect(find('word to pdf')).toBeUndefined();
  });

  it('matches word sets with generic words around them, but nothing more specific', () => {
    expect(find('remove background from image')).toBe('ai-background');
    expect(find('remove white background')).toBeUndefined();
    expect(find('upscale image file')).toBe('image-upscaler');
    // Shipped: sign-pdf and redact-pdf are live tools.
    expect(find('sign pdf file')).toBeUndefined();
    expect(find('esign')).toBeUndefined();
    expect(find('redact pdf')).toBeUndefined();
    // Shipped since: an entry is deleted once its tool exists.
    expect(find('password protect pdf')).toBeUndefined();
    expect(find('crop photo')).toBeUndefined();
    expect(find('crop pdf')).toBeUndefined();
    expect(find('circle crop')).toBeUndefined();
    expect(find('compare pdf')).toBeUndefined();
    expect(find('pdf diff')).toBeUndefined();
    expect(find('edit pdf')).toBeUndefined();
    expect(find('pdf editor')).toBeUndefined();
    expect(find('annotate pdf file')).toBeUndefined();
  });

  it('matches phrases word for word and in order', () => {
    expect(find('speech to text')).toBe('speech-to-text');
    // Text to speech has shipped; the reversed phrase does not match speech to text.
    expect(find('text to speech')).toBeUndefined();
  });

  it('works without a kind table', () => {
    const empty = createKindLookup([]);
    const answer = { words: ['spell', 'check'], conversion: null };
    expect(findNotYet('spell check', notYetEntries, answer, empty)?.key).toBe('spell-checker');
  });
});

describe('namedCategory', () => {
  it('knows a category by id, short name, full name or one word of it', () => {
    expect(namedCategory('pdf', categories)?.id).toBe('pdf');
    expect(namedCategory('PDF & Documents', categories)?.id).toBe('pdf');
    expect(namedCategory('audio', categories)?.id).toBe('media');
    expect(namedCategory('calculators', categories)?.id).toBe('calc');
    expect(namedCategory('merge pdf', categories)).toBeUndefined();
    expect(namedCategory('', categories)).toBeUndefined();
  });
});

describe('the "not here yet" list', () => {
  const titles = new Set(allTools.map((tool) => normalise(tool.title)));
  const ids = new Set(allTools.map(toolId));

  it('has unique keys and something to match on in every entry', () => {
    const keys = notYetEntries.map((entry) => entry.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const entry of notYetEntries) {
      const triggers =
        (entry.convert?.length ?? 0) + (entry.phrases?.length ?? 0) + (entry.words?.length ?? 0);
      expect(triggers, entry.key).toBeGreaterThan(0);
    }
  });

  it.each(notYetEntries.map((entry) => [entry.key, entry] as [string, NotYetEntry]))(
    '%s names nothing that exists, and a way out that does',
    (_, entry) => {
      // Delete the entry once its tool ships.
      if (entry.planned) {
        expect(entry.planned).toMatch(/^[a-z]+\/[a-z0-9-]+$/);
        expect(ids.has(entry.planned), `${entry.planned} exists now`).toBe(false);
      }
      expect(titles.has(normalise(entry.title)), `a tool is titled "${entry.title}"`).toBe(false);
      if (entry.closest.includes('/')) expect(ids.has(entry.closest)).toBe(true);
      else expect(isCategoryId(entry.closest)).toBe(true);
    },
  );

  it('uses kind words that the file-kind table knows', () => {
    const lookup = context.searcher.kinds;
    for (const entry of notYetEntries) {
      for (const [from, to] of entry.convert ?? []) {
        expect(lookup(from), `${entry.key}: ${from}`).toBeDefined();
        expect(lookup(to), `${entry.key}: ${to}`).toBeDefined();
      }
    }
  });
});
