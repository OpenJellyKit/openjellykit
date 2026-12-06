import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  breakLines,
  composePages,
  pickFace,
  placeLine,
  prepareInlines,
  type Face,
  type FontMetrics,
  type LaidOutPage,
  type PagedDocument,
} from './index';

const FONT_DIR = 'node_modules/pdfjs-dist/standard_fonts/';
const loadFont = async (name: string) => new Uint8Array(await readFile(`${FONT_DIR}${name}`));

const SETUP = { width: 400, height: 300, title: 'Pages' };

async function textOf(bytes: Uint8Array): Promise<string[]> {
  // eslint-disable-next-line no-restricted-syntax -- Node cannot start the vendor loader's browser worker.
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdf = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false }).promise;
  const pages: string[] = [];
  for (let number = 1; number <= pdf.numPages; number += 1) {
    const content = await (await pdf.getPage(number)).getTextContent();
    pages.push(content.items.map((item) => ('str' in item ? item.str : '')).join(''));
  }
  return pages;
}

/** A plan that writes one line of text per page, measuring with the metrics it is given. */
function linesPlan(texts: readonly string[]) {
  return (metrics: FontMetrics, progress: (fraction: number) => void): PagedDocument => {
    const missing: string[] = [];
    const note = (character: string) => {
      if (!missing.includes(character)) missing.push(character);
    };
    const pages = function* (): Generator<LaidOutPage> {
      for (const text of texts) {
        const page: LaidOutPage = { back: [], items: [] };
        const prepared = prepareInlines(
          [{ text }],
          { size: 12, lineHeight: 1.2, color: 'ink' },
          metrics,
          note,
        );
        for (const line of breakLines(prepared, 300, metrics)) placeLine(page, line, 40, 40);
        yield page;
      }
    };
    progress(1);
    return {
      pageCount: texts.length,
      pages: pages(),
      outline: [{ title: 'Start', level: 1, page: 0, y: 40 }],
      missing: () => missing,
    };
  };
}

describe('placeLine', () => {
  it('puts the baseline where the flow would, below the line top', () => {
    const covers = (_face: Face, character: string) => character !== '☃';
    const metrics: FontMetrics = {
      faceFor: (character, style) => pickFace(character, style, covers),
      widthOf: (text, _face, size) => [...text].length * size * 0.5,
    };
    const prepared = prepareInlines(
      [{ text: 'ab' }],
      { size: 10, lineHeight: 1.5, color: 'ink' },
      metrics,
    );
    const [line] = breakLines(prepared, 100, metrics);
    const page: LaidOutPage = { back: [], items: [] };
    placeLine(page, line as NonNullable<typeof line>, 5, 20);
    // Line box 15 tall, text 10: (15 - 10) / 2 + 10 × 0.8 = 10.5 below the top.
    expect(page.items).toEqual([
      { kind: 'text', x: 5, y: 30.5, text: 'ab', face: 'sans', size: 10, color: 'ink' },
    ]);
  });
});

describe('composePages', () => {
  it('draws every page the plan yields, with real text and the bookmarks', async () => {
    const fractions: number[] = [];
    const result = await composePages(linesPlan(['First page', 'Second page', 'Ελληνικά']), SETUP, {
      loadFont,
      onProgress: (fraction) => fractions.push(fraction),
    });
    expect(result.pages).toBe(3);
    expect(result.missing).toEqual([]);
    expect(await textOf(result.bytes)).toEqual(['First page', 'Second page', 'Ελληνικά']);
    const pdf = await PDFDocument.load(result.bytes);
    expect(pdf.getPageCount()).toBe(3);
    expect(pdf.getPage(0).getSize()).toEqual({ width: 400, height: 300 });
    expect(pdf.getTitle()).toBe('Pages');
    expect(fractions.at(-1)).toBe(1);
    expect(fractions).toEqual([...fractions].sort((a, b) => a - b));
  });

  it('refuses characters no font has unless told to leave them out', async () => {
    await expect(composePages(linesPlan(['snow ☃ and 日本']), SETUP, { loadFont })).rejects.toThrow(
      'The PDF cannot contain these characters with the fonts available: ☃ 日 本',
    );
    const result = await composePages(linesPlan(['snow ☃ and 日本']), SETUP, {
      loadFont,
      allowMissing: true,
    });
    expect(result.missing).toEqual(['☃', '日', '本']);
    expect(await textOf(result.bytes)).toEqual(['snow and']);
  });

  it('refuses a plan with more pages than allowed before drawing any', async () => {
    let started = false;
    const plan = (): PagedDocument => ({
      pageCount: 5,
      pages: (function* () {
        started = true;
        yield { back: [], items: [] };
      })(),
      missing: () => [],
    });
    await expect(composePages(plan, SETUP, { loadFont, maxPages: 4 })).rejects.toThrow(
      'The PDF would have more than 4 pages.',
    );
    expect(started).toBe(false);
  });

  it('draws at the size the plan chooses', async () => {
    const plan = linesPlan(['wide']);
    const result = await composePages(
      (metrics, progress) => ({ ...plan(metrics, progress), size: { width: 500, height: 250 } }),
      SETUP,
      { loadFont },
    );
    const pdf = await PDFDocument.load(result.bytes);
    expect(pdf.getPage(0).getSize()).toEqual({ width: 500, height: 250 });
  });

  it('loads only the faces asked for', async () => {
    const loads: string[] = [];
    await composePages(linesPlan(['x']), SETUP, {
      loadFont: (name) => {
        loads.push(name);
        return loadFont(name);
      },
      faces: ['sans', 'sans-bold'],
    });
    expect(loads).toEqual(['LiberationSans-Regular.ttf', 'LiberationSans-Bold.ttf']);
  });

  it('reports the pages the PDF really has when a plan yields none', async () => {
    const result = await composePages(
      () => ({ pageCount: 0, pages: [], missing: () => [] }),
      SETUP,
      { loadFont },
    );
    const pdf = await PDFDocument.load(result.bytes);
    expect(result.pages).toBe(pdf.getPageCount());
    expect(result.pages).toBe(1);
  });

  it('draws 2,000 pages, and stops a plan that yields more pages than it declared', async () => {
    const many = (declared: number, yielded: number) => (): PagedDocument => ({
      pageCount: declared,
      pages: (function* () {
        for (let index = 0; index < yielded; index += 1) {
          yield {
            back: [],
            items: [
              {
                kind: 'text',
                x: 10,
                y: 20,
                text: `p${index}`,
                face: 'sans',
                size: 10,
                color: 'ink',
              },
            ],
          };
        }
      })(),
      missing: () => [],
    });
    const result = await composePages(many(2000, 2000), SETUP, { loadFont, maxPages: 2000 });
    expect(result.pages).toBe(2000);
    expect((await PDFDocument.load(result.bytes)).getPageCount()).toBe(2000);
    await expect(composePages(many(1, 3), SETUP, { loadFont, maxPages: 2 })).rejects.toThrow(
      'The PDF would have more than 2 pages.',
    );
  }, 30_000);

  it('refuses a page with positions that are not numbers rather than write a broken PDF', async () => {
    const plan = (): PagedDocument => ({
      pageCount: 1,
      pages: [
        {
          back: [],
          items: [{ kind: 'text', x: NaN, y: 10, text: 'a', face: 'sans', size: 10, color: 'ink' }],
        },
      ],
      missing: () => [],
    });
    await expect(composePages(plan, SETUP, { loadFont })).rejects.toThrow();
  });
});
