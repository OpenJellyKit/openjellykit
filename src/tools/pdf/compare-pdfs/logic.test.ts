import { describe, expect, it } from 'vitest';
import { diffPixels } from '@/engines/image-diff';
import { ToolError } from '@/lib/errors';
import {
  buildReport,
  capRows,
  changedPixels,
  comparableText,
  comparePlan,
  compareTexts,
  COMPARE_SCALE,
  deltaHistogram,
  diffImageName,
  dividerText,
  documentRows,
  foldRows,
  headline,
  listedPages,
  MAX_SHEET_PIXELS,
  nextChangedPage,
  padToWhite,
  pageRows,
  pageVerdicts,
  reportName,
  rowsIdentical,
  shareText,
  sizeText,
  stepPage,
  summarize,
  textTotals,
  TOLERANCE,
  verdictLabel,
  type PageScan,
  type ReportInput,
  type TextComparison,
  type ViewRow,
} from './logic';

const LETTER = { width: 612, height: 792 };
const A4 = { width: 595.28, height: 841.89 };

/** An RGBA picture of one colour. */
function solid(width: number, height: number, rgba: [number, number, number, number]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set(rgba, i);
  return data;
}

const WHITE: [number, number, number, number] = [255, 255, 255, 255];
const BLACK: [number, number, number, number] = [0, 0, 0, 255];
const EXACT = { ignoreCase: false, ignoreWhitespace: false };

describe('comparePlan', () => {
  it('draws two pages of one size at 144 DPI on a sheet of that size', () => {
    const plan = comparePlan(LETTER, LETTER);
    expect(plan).toEqual({
      scale: COMPARE_SCALE,
      width: 1224,
      height: 1584,
      a: { width: 1224, height: 1584 },
      b: { width: 1224, height: 1584 },
      mismatch: false,
    });
  });

  it('lays pages of different sizes on one sheet as wide and as tall as the larger of each', () => {
    const plan = comparePlan(LETTER, A4);
    expect(plan.mismatch).toBe(true);
    expect(plan.a).toEqual({ width: 1224, height: 1584 });
    expect(plan.b).toEqual({ width: 1191, height: 1684 });
    expect([plan.width, plan.height]).toEqual([1224, 1684]);
  });

  it('does not call a rounding difference under half a point a mismatch', () => {
    expect(comparePlan(LETTER, { width: 612.4, height: 791.6 }).mismatch).toBe(false);
    expect(comparePlan(LETTER, { width: 612.6, height: 792 }).mismatch).toBe(true);
  });

  it('plans a page only one PDF has', () => {
    const plan = comparePlan(null, LETTER);
    expect(plan.a).toBeNull();
    expect(plan.b).toEqual({ width: 1224, height: 1584 });
    expect(plan.mismatch).toBe(false);
  });

  it('draws a poster smaller, within the pixel ceiling, both pages at one scale', () => {
    const poster = { width: 2384, height: 3370 };
    const plan = comparePlan(poster, LETTER);
    expect(plan.scale).toBeLessThan(COMPARE_SCALE);
    expect(plan.width * plan.height).toBeLessThanOrEqual(MAX_SHEET_PIXELS * 1.001);
    expect(plan.b!.width / plan.a!.width).toBeCloseTo(612 / 2384, 2);
  });

  it('refuses a page with no usable size, and a pair of nothing', () => {
    for (const bad of [
      { width: 0, height: 792 },
      { width: 612, height: -1 },
      { width: Number.NaN, height: 792 },
      { width: Number.POSITIVE_INFINITY, height: 792 },
    ]) {
      expect(() => comparePlan(bad, LETTER)).toThrow(
        'A page of this PDF has no usable size, so it cannot be drawn.',
      );
    }
    expect(() => comparePlan(null, null)).toThrow(ToolError);
  });
});

describe('padToWhite', () => {
  it('hands back a picture already the size of the sheet', () => {
    const data = solid(3, 2, BLACK);
    expect(padToWhite(data, { width: 3, height: 2 }, { width: 3, height: 2 })).toBe(data);
  });

  it('lays a smaller picture at the top left of a white sheet', () => {
    const out = padToWhite(solid(2, 1, BLACK), { width: 2, height: 1 }, { width: 3, height: 2 });
    expect([...out]).toEqual([...BLACK, ...BLACK, ...WHITE, ...WHITE, ...WHITE, ...WHITE]);
  });

  it('refuses pixels that are not the size they claim, or larger than the sheet', () => {
    const message = 'The pages could not be compared: their pixels did not arrive whole.';
    expect(() =>
      padToWhite(solid(2, 2, BLACK), { width: 3, height: 2 }, { width: 4, height: 4 }),
    ).toThrow(message);
    expect(() =>
      padToWhite(solid(4, 1, BLACK), { width: 4, height: 1 }, { width: 3, height: 3 }),
    ).toThrow(message);
  });
});

describe('deltaHistogram and changedPixels', () => {
  it('counts every pixel as unchanged for two identical pictures', () => {
    const bins = deltaHistogram(solid(4, 3, BLACK), solid(4, 3, BLACK), 4, 3);
    expect(bins).toHaveLength(256);
    expect(bins[0]).toBe(12);
    expect(changedPixels(bins, 0)).toBe(0);
  });

  it('files each pixel under its difference', () => {
    const a = solid(2, 2, WHITE);
    const b = solid(2, 2, WHITE);
    b.set([245, 255, 255, 255], 0); // 10 levels on one channel
    b.set([255, 215, 255, 255], 4); // 40
    b.set(BLACK, 8); // 255
    const bins = deltaHistogram(a, b, 2, 2);
    expect([bins[0], bins[10], bins[40], bins[255]]).toEqual([1, 1, 1, 1]);
    expect(changedPixels(bins, TOLERANCE.exact)).toBe(3);
    expect(changedPixels(bins, TOLERANCE.normal)).toBe(2);
    expect(changedPixels(bins, TOLERANCE.relaxed)).toBe(1);
    expect(changedPixels(bins, 255)).toBe(0);
  });

  it('agrees with the image-diff engine at every tolerance', () => {
    // A deterministic scatter of colours and transparencies.
    const width = 16;
    const height = 9;
    const a = new Uint8ClampedArray(width * height * 4);
    const b = new Uint8ClampedArray(width * height * 4);
    let seed = 7;
    const next = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % 256;
    for (let i = 0; i < a.length; i++) {
      a[i] = next();
      b[i] = i % 3 === 0 ? a[i]! : next();
    }
    const bins = deltaHistogram(a, b, width, height);
    expect(bins.reduce((sum, count) => sum + count, 0)).toBe(width * height);
    for (const tolerance of [0, 1, 16, 48, 128, 254, 255]) {
      expect(changedPixels(bins, tolerance), `tolerance ${tolerance}`).toBe(
        diffPixels(a, b, width, height, { tolerance }).changed,
      );
    }
  });

  it('treats two fully transparent pixels of different colours as the same', () => {
    const bins = deltaHistogram(solid(1, 1, [255, 0, 0, 0]), solid(1, 1, [0, 0, 255, 0]), 1, 1);
    expect(bins[0]).toBe(1);
  });

  it('refuses pictures that are not the size given', () => {
    const message = 'The pages could not be compared: their pixels did not arrive whole.';
    expect(() => deltaHistogram(solid(2, 2, BLACK), solid(2, 1, BLACK), 2, 2)).toThrow(message);
    expect(() => deltaHistogram(solid(2, 2, BLACK), solid(2, 2, BLACK), 0, 2)).toThrow(message);
    expect(() => deltaHistogram(solid(2, 2, BLACK), solid(2, 2, BLACK), 1.5, 2)).toThrow(message);
  });

  it('counts with a fractional or negative tolerance as its floor, never below zero', () => {
    const bins = new Array<number>(256).fill(0);
    bins[0] = 5;
    bins[1] = 2;
    bins[17] = 3;
    expect(changedPixels(bins, -4)).toBe(5);
    expect(changedPixels(bins, 16.9)).toBe(3);
    expect(changedPixels([], 0)).toBe(0);
  });
});

describe('shareText and sizeText', () => {
  it('words a share of the page', () => {
    expect(shareText(0, 1000)).toBe('0%');
    expect(shareText(5, 0)).toBe('0%');
    expect(shareText(125, 1000)).toBe('12.5%');
    expect(shareText(1, 1_000_000)).toBe('under 0.01%');
    expect(shareText(1000, 1000)).toBe('100%');
  });

  it('gives a page size to a tenth of a point', () => {
    expect(sizeText(LETTER)).toBe('612 × 792 pt');
    expect(sizeText(A4)).toBe('595.3 × 841.9 pt');
  });
});

const scan = (changed: number, mismatch = false): PageScan => {
  const histogram = new Array<number>(256).fill(0);
  histogram[0] = 1000 - changed;
  histogram[200] = changed;
  return { total: 1000, histogram, mismatch };
};
const NONE = { added: 0, removed: 0, changed: 0 };

describe('pageVerdicts and summarize', () => {
  it('marks what differs by pixel, by text, by both, and what is the same', () => {
    const verdicts = pageVerdicts(
      4,
      4,
      [scan(0), scan(40), scan(0), scan(7)],
      [NONE, NONE, { added: 1, removed: 0, changed: 0 }, { added: 0, removed: 0, changed: 2 }],
      TOLERANCE.normal,
    );
    expect(verdicts.map((v) => [v.visual, v.text, v.differs])).toEqual([
      ['same', 'same', false],
      ['changed', 'same', true],
      ['same', 'changed', true],
      ['changed', 'changed', true],
    ]);
    expect(verdicts[1]).toMatchObject({ changedPixels: 40, totalPixels: 1000, where: 'both' });
    expect(verdicts.map(verdictLabel)).toEqual([
      'Page 1: no differences',
      'Page 2: looks different',
      'Page 3: text differs',
      'Page 4: looks different and text differs',
    ]);
    expect(summarize(verdicts)).toEqual({
      pages: 4,
      pagesA: 4,
      pagesB: 4,
      differing: 3,
      visual: 2,
      text: 2,
      onlyA: 0,
      onlyB: 0,
      visualPending: 0,
      textPending: false,
    });
  });

  it('follows the tolerance without a new scan', () => {
    const faint = new Array<number>(256).fill(0);
    faint[0] = 990;
    faint[9] = 10;
    const scans = [{ total: 1000, histogram: faint, mismatch: false }];
    expect(pageVerdicts(1, 1, scans, [NONE], TOLERANCE.exact)[0]?.visual).toBe('changed');
    expect(pageVerdicts(1, 1, scans, [NONE], TOLERANCE.normal)[0]?.visual).toBe('same');
  });

  it('counts pages of different sizes as looking different even when no ink differs', () => {
    const [verdict] = pageVerdicts(1, 1, [scan(0, true)], [NONE], TOLERANCE.normal);
    expect(verdict).toMatchObject({ visual: 'changed', mismatch: true, changedPixels: 0 });
  });

  it('counts a page only one PDF has as different, and says which', () => {
    const more = pageVerdicts(
      3,
      2,
      [scan(0), scan(0)],
      [NONE, NONE, { added: 0, removed: 4, changed: 0 }],
      0,
    );
    expect(more[2]).toMatchObject({
      where: 'a',
      visual: 'changed',
      text: 'changed',
      differs: true,
    });
    expect(verdictLabel(more[2]!)).toBe('Page 3: only in the original PDF (A)');
    expect(summarize(more)).toMatchObject({
      pagesA: 3,
      pagesB: 2,
      onlyA: 1,
      onlyB: 0,
      differing: 1,
    });

    const fewer = pageVerdicts(1, 2, [scan(0)], [NONE, NONE], 0);
    // A blank extra page has no text to differ, and is still an extra page.
    expect(fewer[1]).toMatchObject({ where: 'b', visual: 'changed', text: 'same', differs: true });
    expect(verdictLabel(fewer[1]!)).toBe('Page 2: only in the revised PDF (B)');
    expect(summarize(fewer)).toMatchObject({ pagesA: 1, pagesB: 2, onlyB: 1 });
  });

  it('leaves a page that is not compared yet as pending, not as different', () => {
    const verdicts = pageVerdicts(2, 2, [scan(3)], null, 0);
    expect(verdicts.map((v) => [v.visual, v.text, v.differs])).toEqual([
      ['changed', 'pending', true],
      ['pending', 'pending', false],
    ]);
    expect(verdictLabel(verdicts[1]!)).toBe('Page 2: not compared yet');
    expect(summarize(verdicts)).toMatchObject({ visualPending: 1, textPending: true });
  });

  it('describes two empty PDFs as nothing', () => {
    expect(pageVerdicts(0, 0, [], [], 0)).toEqual([]);
    expect(summarize([])).toMatchObject({ pages: 0, differing: 0, textPending: false });
  });
});

describe('headline', () => {
  const all = (scans: PageScan[]) =>
    summarize(
      pageVerdicts(
        scans.length,
        scans.length,
        scans,
        scans.map(() => NONE),
        0,
      ),
    );

  it('says only that it is working until every page is compared', () => {
    expect(headline(all([scan(3)]), 'working')).toEqual({ tone: 'info', text: 'Comparing…' });
    const noText = summarize(pageVerdicts(1, 1, [scan(0)], null, 0));
    expect(headline(noText, 'done').text).toBe('Comparing…');
  });

  it('gives the verdict when done', () => {
    expect(headline(all([scan(0)]), 'done')).toEqual({
      tone: 'ok',
      text: 'The page matches: the same pixels at this sensitivity and the same text.',
    });
    expect(headline(all([scan(0), scan(0)]), 'done').text).toBe(
      'All 2 pages match: the same pixels at this sensitivity and the same text.',
    );
    expect(headline(all([scan(0), scan(4), scan(0)]), 'done')).toEqual({
      tone: 'warn',
      text: '1 of 3 pages differs.',
    });
    expect(headline(all([scan(1), scan(4)]), 'done').text).toBe('2 of 2 pages differ.');
  });

  it('says how far a stopped comparison got', () => {
    const partial = summarize(pageVerdicts(4, 4, [scan(2), scan(0)], [NONE, NONE, NONE, NONE], 0));
    expect(headline(partial, 'stopped')).toEqual({
      tone: 'info',
      text: '1 page differs so far.',
    });
    const none = summarize(pageVerdicts(2, 2, [scan(0)], [NONE, NONE], 0));
    expect(headline(none, 'stopped').text).toBe('No page compared so far differs.');
    const two = summarize(pageVerdicts(3, 3, [scan(1), scan(1)], [NONE, NONE, NONE], 0));
    expect(headline(two, 'stopped').text).toBe('2 pages differ so far.');
  });
});

describe('moving between pages', () => {
  const verdicts = pageVerdicts(
    6,
    6,
    [scan(0), scan(5), scan(0), scan(0), scan(9), scan(0)],
    [NONE, NONE, NONE, NONE, NONE, NONE],
    0,
  );

  it('lists every page, or only those that differ', () => {
    expect(listedPages(verdicts, false)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(listedPages(verdicts, true)).toEqual([2, 5]);
  });

  it('steps along a list and stops at its ends', () => {
    expect(stepPage([1, 2, 3], 2, 1)).toBe(3);
    expect(stepPage([1, 2, 3], 3, 1)).toBeNull();
    expect(stepPage([1, 2, 3], 1, -1)).toBeNull();
    // From a page the filter hides, to the nearest one it shows.
    expect(stepPage([2, 5], 3, 1)).toBe(5);
    expect(stepPage([2, 5], 3, -1)).toBe(2);
    expect(stepPage([], 1, 1)).toBeNull();
  });

  it('finds the next changed page, going round to the first', () => {
    expect(nextChangedPage(verdicts, 1)).toBe(2);
    expect(nextChangedPage(verdicts, 2)).toBe(5);
    expect(nextChangedPage(verdicts, 5)).toBe(2);
    expect(nextChangedPage(verdicts, 6)).toBe(2);
  });

  it('has no next changed page when none differs, or only the one on show', () => {
    const same = pageVerdicts(2, 2, [scan(0), scan(0)], [NONE, NONE], 0);
    expect(nextChangedPage(same, 1)).toBeNull();
    const one = pageVerdicts(2, 2, [scan(0), scan(1)], [NONE, NONE], 0);
    expect(nextChangedPage(one, 2)).toBeNull();
    expect(nextChangedPage(one, 1)).toBe(2);
  });
});

describe('comparableText', () => {
  it('drops blank lines and trailing spaces, whatever the line endings', () => {
    expect(comparableText('Title  \n\n  indented\r\n \t \r\nlast\n')).toBe(
      'Title\n  indented\nlast',
    );
    expect(comparableText('')).toBe('');
    expect(comparableText('\n \n')).toBe('');
  });
});

describe('compareTexts', () => {
  it('compares each page with the page of the same number', async () => {
    const result = await compareTexts(
      ['Title\nalpha\nbeta', 'same page\nsecond line'],
      ['Title\nalpha!\nbeta\ngamma', 'same page\nsecond line'],
      EXACT,
    );
    expect(result.pages.map(({ added, removed, changed }) => [added, removed, changed])).toEqual([
      [1, 0, 1],
      [0, 0, 0],
    ]);
    expect(result.linesA).toEqual([3, 2]);
    expect(result.linesB).toEqual([4, 2]);
    const change = result.pages[0]!.rows.find((row) => row.kind === 'change');
    expect(change).toMatchObject({
      left: 2,
      right: 2,
      after: [
        { text: 'alpha', changed: false },
        { text: '!', changed: true },
      ],
    });
    expect(textTotals(result)).toEqual({ added: 1, removed: 0, changed: 1 });
  });

  it('honours ignore case and ignore whitespace', async () => {
    const a = ['Total   Due\nNET 30'];
    const b = ['total due\nnet 30'];
    expect(textTotals(await compareTexts(a, b, EXACT))).toEqual({
      added: 0,
      removed: 0,
      changed: 2,
    });
    expect(
      textTotals(await compareTexts(a, b, { ignoreCase: true, ignoreWhitespace: false })),
    ).toEqual({ added: 0, removed: 0, changed: 1 });
    expect(
      textTotals(await compareTexts(a, b, { ignoreCase: true, ignoreWhitespace: true })),
    ).toEqual({ added: 0, removed: 0, changed: 0 });
  });

  it('makes a page only one PDF has all added or all removed', async () => {
    const longer = await compareTexts(['one'], ['one', 'two\nthree'], EXACT);
    expect(longer.pages[1]).toMatchObject({ added: 2, removed: 0, changed: 0 });
    const shorter = await compareTexts(['one', 'two\nthree'], ['one'], EXACT);
    expect(shorter.pages[1]).toMatchObject({ added: 0, removed: 2, changed: 0 });
    expect(shorter.linesB).toEqual([1]);
  });

  it('lines up text that moved to another page when the documents are compared whole', async () => {
    // A paragraph is added on page 1, pushing a line over to page 2.
    const a = ['intro\nfirst clause\nsecond clause', 'third clause\nsignature'];
    const b = ['intro\nNEW CLAUSE\nfirst clause', 'second clause\nthird clause\nsignature'];
    const result = await compareTexts(a, b, EXACT);
    // Page by page, the shifted line looks removed here and added there.
    expect(result.pages.map((page) => page.added + page.removed + page.changed)).toEqual([2, 1]);
    // As one document, only the new clause is a difference.
    expect(textTotals(result)).toEqual({ added: 1, removed: 0, changed: 0 });
  });

  it('handles pages without text, and no pages at all', async () => {
    const blank = await compareTexts(['', ''], ['', ''], EXACT);
    expect(blank.pages.every((page) => page.rows.length === 0)).toBe(true);
    expect(textTotals(blank)).toEqual({ added: 0, removed: 0, changed: 0 });
    const none = await compareTexts([], [], EXACT);
    expect(none).toMatchObject({ pages: [], linesA: [], linesB: [] });
  });

  it('keeps emoji, accents and astral characters whole in the highlights', async () => {
    const result = await compareTexts(['Prix: 10 € 👨‍👩‍👧 café 𝒳'], ['Prix: 12 € 👨‍👩‍👦 café 𝒴'], EXACT);
    const row = result.pages[0]!.rows[0]!;
    expect(row.kind).toBe('change');
    if (row.kind !== 'change') return;
    const changed = row.after.filter((part) => part.changed).map((part) => part.text);
    expect(changed).toContain('👨‍👩‍👦');
    expect(changed).toContain('𝒴');
    expect(row.after.map((part) => part.text).join('')).toBe('Prix: 12 € 👨‍👩‍👦 café 𝒴');
  });

  it('falls back to everything removed and added when the texts cannot be lined up in time', async () => {
    // Shuffled long texts, and no time at all to search.
    const a = Array.from({ length: 4000 }, (_, i) => `line ${(i * 7919) % 4000}`).join('\n');
    const b = Array.from({ length: 4000 }, (_, i) => `line ${(i * 104729) % 4000} x`).join('\n');
    const result = await compareTexts([a], [b], EXACT, { pageMs: 0, documentMs: 0 });
    expect(result.document).toBeNull();
    expect(result.pages[0]).toMatchObject({ added: 4000, removed: 4000, changed: 0 });
    expect(result.pages[0]!.rows[0]).toEqual({ kind: 'remove', left: 1, text: 'line 0' });
    expect(textTotals(result)).toEqual({ added: 4000, removed: 4000, changed: 0 });
  });

  it('treats text that looks like object keys as text', async () => {
    const result = await compareTexts(['__proto__\nconstructor'], ['__proto__\ntoString'], EXACT);
    expect(textTotals(result)).toEqual({ added: 0, removed: 0, changed: 1 });
  });
});

describe('rows on show', () => {
  const body = Array.from({ length: 12 }, (_, i) => `line ${i + 1}`);
  const edited = body.map((line, index) => (index === 5 ? 'line six' : line));

  it('folds unchanged lines away, keeping two next to each change', async () => {
    const result = await compareTexts([body.join('\n')], [edited.join('\n')], EXACT);
    expect(pageRows(result, 1, false)).toHaveLength(12);
    const folded = pageRows(result, 1, true);
    expect(folded.map((row) => row.kind)).toEqual([
      'skip',
      'same',
      'same',
      'change',
      'same',
      'same',
      'skip',
    ]);
    expect(folded[0]).toEqual({ kind: 'skip', count: 3 });
    expect(folded.at(-1)).toEqual({ kind: 'skip', count: 4 });
  });

  it('shows nothing for a page without changes when only changes are asked for', async () => {
    const result = await compareTexts(['a\nb'], ['a\nb'], EXACT);
    expect(pageRows(result, 1, true)).toEqual([]);
    expect(pageRows(result, 1, false)).toHaveLength(2);
    expect(pageRows(result, 9, false)).toEqual([]);
    expect(foldRows([])).toEqual([]);
  });

  it('puts a divider at every page of the whole document, with line numbers from each page’s top', async () => {
    const result = await compareTexts(
      ['p1 a\np1 b', 'p2 a\np2 b'],
      ['p1 a\np1 b', 'p2 a\np2 changed'],
      EXACT,
    );
    const rows = documentRows(result, false);
    expect(rows.map((row) => row.kind)).toEqual(['page', 'same', 'same', 'page', 'same', 'change']);
    expect(rows[0]).toEqual({ kind: 'page', a: 1, b: 1 });
    expect(rows[3]).toEqual({ kind: 'page', a: 2, b: 2 });
    expect(rows[5]).toMatchObject({ kind: 'change', left: 2, right: 2 });
    expect(rowsIdentical(rows)).toBe(false);
  });

  it('names both pages in a divider when the text sits on different pages', async () => {
    const result = await compareTexts(
      ['intro\nfirst', 'second\nend'],
      ['intro\nNEW\nfirst\nsecond', 'end'],
      EXACT,
    );
    const dividers = documentRows(result, false)
      .filter((row) => row.kind === 'page')
      .map(dividerText);
    expect(dividers).toEqual(['Page 1', 'Original page 2 · Revised page 1', 'Page 2']);
  });

  it('folds each page of the document by itself, and leaves out a page without changes', async () => {
    const page = (label: string, changed = false) =>
      [
        ...Array.from({ length: 6 }, (_, i) => `${label} line ${i + 1}`),
        changed ? 'new end' : 'end',
      ].join('\n');
    const result = await compareTexts(
      [page('p1'), page('p2'), page('p3')],
      [page('p1', true), page('p2'), page('p3', true)],
      EXACT,
    );
    const rows = documentRows(result, true);
    expect(rows.filter((row) => row.kind === 'page').map(dividerText)).toEqual([
      'Page 1',
      'Page 3',
    ]);
    expect(rows.map((row) => row.kind)).toEqual([
      'page',
      'skip',
      'same',
      'same',
      'change',
      'page',
      'skip',
      'same',
      'same',
      'change',
    ]);
    expect(rows[1]).toEqual({ kind: 'skip', count: 4 });
    expect(rows[9]).toMatchObject({ kind: 'change', left: 7, right: 7 });
  });

  it('words a divider for a page only one PDF has', () => {
    expect(dividerText({ kind: 'page', a: 3, b: null })).toBe('Original page 3');
    expect(dividerText({ kind: 'page', a: null, b: 4 })).toBe('Revised page 4');
  });

  it('goes page by page when the documents could not be compared whole', async () => {
    const result = await compareTexts(['same', 'old'], ['same', 'new', 'extra'], EXACT);
    const paged: TextComparison = { ...result, document: null };
    expect(documentRows(paged, false).map((row) => row.kind)).toEqual([
      'page',
      'same',
      'page',
      'change',
      'page',
      'add',
    ]);
    expect(documentRows(paged, false)[4]).toEqual({ kind: 'page', a: null, b: 3 });
    // Only pages with changes get a divider when unchanged text is folded away.
    expect(documentRows(paged, true).map((row) => row.kind)).toEqual([
      'page',
      'change',
      'page',
      'add',
    ]);
    expect(textTotals(paged)).toEqual({ added: 1, removed: 0, changed: 1 });
  });

  it('knows identical rows from changed ones, and caps a long list', () => {
    const same: ViewRow[] = [
      { kind: 'page', a: 1, b: 1 },
      { kind: 'same', left: 1, right: 1, leftText: 'x', rightText: 'x' },
      { kind: 'skip', count: 4 },
    ];
    expect(rowsIdentical(same)).toBe(true);
    expect(rowsIdentical([])).toBe(true);
    expect(rowsIdentical([...same, { kind: 'add', right: 2, text: 'y' }])).toBe(false);
    const many: ViewRow[] = Array.from({ length: 30 }, (_, i) => ({
      kind: 'add',
      right: i + 1,
      text: 'x',
    }));
    expect(capRows(many, 10)).toMatchObject({ total: 30 });
    expect(capRows(many, 10).rows).toHaveLength(10);
    expect(capRows(many).rows).toHaveLength(30);
  });
});

describe('buildReport', () => {
  async function input(format: 'md' | 'txt'): Promise<[ReportInput, TextComparison]> {
    const text = await compareTexts(
      ['Agreement\nFee: 48,000\nTerm: 12 months', 'Signatures'],
      ['Agreement\nFee: 52,500\nTerm: 12 months\nHosting included', 'Signatures'],
      EXACT,
    );
    const verdicts = pageVerdicts(2, 2, [scan(25), scan(0)], text.pages, TOLERANCE.normal);
    const rows = documentRows(text, false);
    return [
      {
        format,
        nameA: 'contract-v1.pdf',
        nameB: 'contract-v2.pdf',
        verdicts,
        totals: textTotals(text),
        sensitivity: 'normal',
        options: EXACT,
        scope: 'all',
        rows,
        totalRows: rows.length,
      },
      text,
    ];
  }

  it('writes a Markdown report with a page table and a diff block a page', async () => {
    const [report, text] = await input('md');
    expect(buildReport(report, text.pages)).toBe(
      [
        '# PDF comparison',
        '',
        '- Original (A): contract-v1.pdf (2 pages)',
        '- Revised (B): contract-v2.pdf (2 pages)',
        '- Pages that differ: 1 of 2',
        '- Pages that look different: 1 (sensitivity: Normal)',
        '- Pages whose text differs: 1',
        '- Lines of text: 1 added, 0 removed, 1 changed',
        '',
        '## Pages',
        '',
        '| Page | Visual | Text |',
        '| ---: | --- | --- |',
        '| 1 | 2.5% of pixels changed | +1 −0 ~1 |',
        '| 2 | same | same |',
        '',
        '## Text differences: all pages',
        '',
        '### Page 1',
        '',
        '```diff',
        '  Agreement',
        '- Fee: 48,000',
        '+ Fee: 52,500',
        '  Term: 12 months',
        '+ Hosting included',
        '```',
        '',
        '### Page 2',
        '',
        '```diff',
        '  Signatures',
        '```',
        '',
      ].join('\n'),
    );
  });

  it('writes the same as plain text', async () => {
    const [report, text] = await input('txt');
    const out = buildReport(report, text.pages);
    expect(out.startsWith('PDF comparison\n==============\n')).toBe(true);
    expect(out).toContain('Page 1: visual 2.5% of pixels changed; text +1 −0 ~1');
    expect(out).toContain('--- Page 1 ---\n\n  Agreement\n- Fee: 48,000\n+ Fee: 52,500');
    expect(out).not.toContain('```');
    expect(out).not.toContain('|');
  });

  it('says so when the text does not differ, and what was ignored', async () => {
    const text = await compareTexts(['Same'], ['same'], {
      ignoreCase: true,
      ignoreWhitespace: true,
    });
    const out = buildReport(
      {
        format: 'md',
        nameA: 'a.pdf',
        nameB: 'b.pdf',
        verdicts: pageVerdicts(1, 1, [scan(0)], text.pages, 0),
        totals: textTotals(text),
        sensitivity: 'exact',
        options: { ignoreCase: true, ignoreWhitespace: true },
        scope: 1,
        rows: pageRows(text, 1, false),
        totalRows: 1,
      },
      text.pages,
    );
    expect(out).toContain('- Ignoring: case, whitespace');
    expect(out).toContain('- Pages that look different: 0 (sensitivity: Exact)');
    expect(out).toContain('## Text differences: page 1\n\nNo differences in the text.\n');
  });

  it('reports pages not compared yet, extra pages, folded lines and a cut list honestly', async () => {
    const body = Array.from({ length: 9 }, (_, i) => `line ${i + 1}`);
    const text = await compareTexts(
      [body.join('\n'), 'only in the original'],
      [[...body.slice(0, 8), 'last line'].join('\n')],
      EXACT,
    );
    const rows = documentRows(text, true);
    const out = buildReport(
      {
        format: 'txt',
        nameA: 'a.pdf',
        nameB: 'b.pdf',
        verdicts: pageVerdicts(2, 1, [], text.pages, 0),
        totals: null,
        sensitivity: 'relaxed',
        options: EXACT,
        scope: 'all',
        rows: rows.slice(0, 3),
        totalRows: rows.length,
      },
      text.pages,
    );
    expect(out).toContain('Pages that look different: 1 of the 1 compared by pixel, out of 2');
    expect(out).toContain('Page 1: visual not compared; text +0 −0 ~1');
    expect(out).toContain('Page 2: visual only in A; text +0 −1 ~0');
    expect(out).toContain('@@ 6 unchanged lines hidden @@');
    expect(out).toContain(`Only the first 3 of ${rows.length} rows are listed.`);
    expect(out).not.toContain('Lines of text:');
  });

  it('cannot be broken out of by the text or the file names', async () => {
    const text = await compareTexts(['```\n# not a heading'], ['````\n| not | a | table |'], EXACT);
    const rows = pageRows(text, 1, false);
    const out = buildReport(
      {
        format: 'md',
        nameA: 'evil\n# Injected heading.pdf',
        nameB: `b${String.fromCodePoint(0x2028)}.pdf`,
        verdicts: pageVerdicts(1, 1, [scan(0)], text.pages, 0),
        totals: textTotals(text),
        sensitivity: 'normal',
        options: EXACT,
        scope: 1,
        rows,
        totalRows: rows.length,
      },
      text.pages,
    );
    expect(out).toContain('- Original (A): evil # Injected heading.pdf (1 page)');
    expect(out).toContain('- Revised (B): b .pdf (1 page)');
    // The fence is longer than the longest run of backticks inside it.
    expect(out).toContain('`````diff\n');
    expect(out.trimEnd().endsWith('`````')).toBe(true);
    expect(out.split('\n').filter((line) => line.startsWith('# '))).toEqual(['# PDF comparison']);
  });

  it('describes pages that differ only in size', () => {
    const out = buildReport(
      {
        format: 'txt',
        nameA: 'a.pdf',
        nameB: 'b.pdf',
        verdicts: pageVerdicts(1, 1, [scan(0, true)], [NONE], 0),
        totals: NONE,
        sensitivity: 'normal',
        options: EXACT,
        scope: 'all',
        rows: [],
        totalRows: 0,
      },
      [NONE],
    );
    expect(out).toContain('Page 1: visual page sizes differ; text same');
  });
});

describe('file names', () => {
  it('names the page diff after both files and the page', () => {
    expect(diffImageName('contract v1.pdf', 'contract v2.PDF', 3)).toBe(
      'contract v1-vs-contract v2-page-3-diff.png',
    );
  });

  it('names the report after both files and its format', () => {
    expect(reportName('a.pdf', 'b.pdf', 'md')).toBe('a-vs-b-comparison.md');
    expect(reportName('a.pdf', 'b.pdf', 'txt')).toBe('a-vs-b-comparison.txt');
  });

  it('falls back for names with nothing usable, and keeps awkward ones safe and short', () => {
    expect(reportName('.pdf', '', 'md')).toBe('original-vs-revised-comparison.md');
    expect(diffImageName('a/b:c*.pdf', 'x\ny.pdf', 1)).toBe('a-b-c--vs-x y-page-1-diff.png');
    const long = `${'é'.repeat(60)}.pdf`;
    expect(reportName(long, '👨‍👩‍👧.pdf', 'txt')).toBe(`${'é'.repeat(40)}-vs-👨‍👩‍👧-comparison.txt`);
  });
});
