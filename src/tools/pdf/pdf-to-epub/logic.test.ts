import { describe, expect, it } from 'vitest';
import type { TextLine } from '@/engines/pdf-text';
import { ToolError } from '@/lib/errors';
import {
  bookStructure,
  buildVocabulary,
  chapterBookmarks,
  cleanText,
  destinationTarget,
  dropFurniture,
  edgeKey,
  escapeXml,
  isPageNumber,
  joinBreak,
  joinLines,
  pageRanges,
  paragraphs,
  requireText,
  splitByBookmarks,
  splitByHeadings,
  splitByPages,
  splitLevel,
  type OutlineEntry,
  type PageLines,
  type Para,
  type Vocabulary,
} from './logic';
import meta from './meta';
import type { Options } from './options';
import { s } from './strings';

const line = (text: string, y: number, size = 11, x = 72): TextLine => ({ text, x, y, size });

/** A page of body lines 14 points apart from the top, with optional header and footer. */
function page(
  number: number,
  body: string[],
  extra: { header?: string; footer?: string; startY?: number; size?: number } = {},
): PageLines {
  const lines: TextLine[] = [];
  if (extra.header) lines.push(line(extra.header, 800, 9));
  let y = extra.startY ?? 760;
  for (const text of body) {
    lines.push(line(text, y, extra.size ?? 11));
    y -= 14;
  }
  if (extra.footer) lines.push(line(extra.footer, 40, 9));
  return { number, lines };
}

const para = (text: string, page: number, heading = 0, y = 700): Para => ({
  heading,
  text,
  page,
  y,
  size: heading ? 18 : 11,
});

/** A word for a number, so lines differ by more than their digits (which running-line keys ignore). */
const word = (n: number) => String(n).replace(/\d/g, (d) => 'abcdefghij'[Number(d)] ?? '');

const none: Vocabulary = { plain: new Set(), compound: new Set() };
const options = (extra: Partial<Options> = {}): Options => ({
  chapters: 'auto',
  pagesPerChapter: 10,
  dropRunning: true,
  ...extra,
});

describe('cleanText and escapeXml', () => {
  it('removes every character XML forbids and keeps the rest, astral ones included', () => {
    expect(cleanText('\u0000a\u0008b\u000bc\u001f d￾￿ e\ud800 f😀 \u0085g')).toBe('abc d e f😀 g');
  });

  it('turns tabs and line breaks into single spaces and trims', () => {
    expect(cleanText('  one\t\ttwo\r\nthree  ')).toBe('one two three');
  });

  it('keeps accents, non-Latin scripts and right-to-left text', () => {
    expect(cleanText('Ångström — 東京 — مرحبا')).toBe('Ångström — 東京 — مرحبا');
  });

  it('escapes the five XML specials', () => {
    expect(escapeXml(`<a href="x">&'`)).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&apos;');
    expect(escapeXml(']]>')).toBe(']]&gt;');
  });
});

describe('isPageNumber', () => {
  it.each(['12', '- 12 -', 'Page 12', 'p. 7', '12 of 40', '3 / 9', 'xiv', 'XII', '(3)', '— 5 —'])(
    'takes %s for a page number',
    (text) => expect(isPageNumber(text)).toBe(true),
  );

  it.each(['', 'dim', 'mix it', 'Chapter 1', '2024 Annual Report', '12.5', '123456', 'I am'])(
    'does not take %s for one',
    (text) => expect(isPageNumber(text)).toBe(false),
  );

  it('keys running lines by their words, numbers aside', () => {
    expect(edgeKey('Annual  Report 2024 — page 12')).toBe('annual report # — page #');
    expect(edgeKey('Annual Report 2025 — page 3')).toBe(edgeKey('Annual Report 2024 — page 12'));
  });
});

describe('dropFurniture', () => {
  it('drops repeated headers and page-number footers and keeps the body', () => {
    const pages = [1, 2, 3, 4, 5].map((n) =>
      page(n, [`Body line one of page ${word(n)}`, `Body line two ${word(n)}`], {
        header: 'Annual Report 2024',
        footer: `Page ${n}`,
      }),
    );
    const result = dropFurniture(pages);
    expect(result.dropped).toBe(10);
    expect(result.pages.map((p) => p.lines.map((l) => l.text))).toEqual(
      [1, 2, 3, 4, 5].map((n) => [`Body line one of page ${word(n)}`, `Body line two ${word(n)}`]),
    );
  });

  it('drops a bare page number even on a short document', () => {
    const result = dropFurniture([page(1, ['Only page body text here'], { footer: '1' })]);
    expect(result.dropped).toBe(1);
  });

  it('never drops text set larger than the body, such as a big chapter number', () => {
    const pages = [1, 2, 3, 4].map((n) => ({
      number: n,
      lines: [line(String(n), 800, 30), line(`Body text that is long enough ${word(n)}`, 760)],
    }));
    expect(dropFurniture(pages).dropped).toBe(0);
  });

  it('needs at least 3 pages and one page in five for a repeated line', () => {
    const make = (count: number, repeated: number) =>
      Array.from({ length: count }, (_, i) =>
        page(i + 1, [`Distinct body ${word(i)} with plenty of words in it`], {
          header: i < repeated ? 'Running Title' : undefined,
        }),
      );
    expect(dropFurniture(make(3, 2)).dropped).toBe(0);
    expect(dropFurniture(make(15, 3)).dropped).toBe(3);
    expect(dropFurniture(make(20, 3)).dropped).toBe(0);
    expect(dropFurniture(make(20, 4)).dropped).toBe(4);
  });

  it('walks in at most two lines from each edge', () => {
    const pages = [1, 2, 3].map((n) => ({
      number: n,
      lines: [
        line('Title', 810, 9),
        line('Section', 800, 9),
        line('Sub', 790, 9),
        line('Body', 700),
      ],
    }));
    const result = dropFurniture(pages);
    expect(result.pages[0]?.lines.map((l) => l.text)).toEqual(['Sub', 'Body']);
  });

  it('never takes every line of a page as a repeated running line', () => {
    // Pages that differ only in their numbers: tickets, labels, a short form.
    const pages = [1, 2, 3].map((n) => page(n, [`Ticket ${n}`, `Row ${n} seat ${n * 2}`]));
    const result = dropFurniture(pages);
    expect(result.dropped).toBe(0);
    expect(result.pages.map((p) => p.lines.map((l) => l.text))).toEqual(
      [1, 2, 3].map((n) => [`Ticket ${n}`, `Row ${n} seat ${n * 2}`]),
    );
    // A bare page number still goes.
    const numbered = [1, 2, 3].map((n) => page(n, [`Text of page ${n}.`], { footer: String(n) }));
    const kept = dropFurniture(numbered);
    expect(kept.dropped).toBe(3);
    expect(kept.pages.map((p) => p.lines.map((l) => l.text))).toEqual(
      [1, 2, 3].map((n) => [`Text of page ${n}.`]),
    );
    expect(() => bookStructure(numbered, [], options())).not.toThrow();
  });

  it('keeps pages without text as they are', () => {
    const result = dropFurniture([{ number: 1, lines: [] }, page(2, ['Text'])]);
    expect(result.pages[0]?.lines).toEqual([]);
  });
});

describe('joinBreak and joinLines', () => {
  const vocabulary = buildVocabulary([
    page(1, ['a well-known fact about international law', 'the self-made and inter-', 'national']),
  ]);

  it('learns plain words and hyphenated compounds, not the break being decided', () => {
    expect(vocabulary.compound.has('well-known')).toBe(true);
    expect(vocabulary.plain.has('international')).toBe(true);
    expect(vocabulary.plain.has('inter')).toBe(false);
  });

  it('closes up a word broken by a hyphen', () => {
    expect(joinLines(['an inter-', 'national treaty'], none)).toBe('an international treaty');
    expect(joinLines(['Straßen-', 'bahn'], none)).toBe('Straßenbahn');
    expect(joinLines(['при-', 'мер'], none)).toBe('пример');
  });

  it('keeps the hyphen of a compound the document spells with one', () => {
    expect(joinLines(['a well-', 'known fact'], vocabulary)).toBe('a well-known fact');
    expect(joinLines(['a well-', 'known fact'], none)).toBe('a well-known fact');
  });

  it('removes the hyphen when the document spells the word whole', () => {
    const v = buildVocabulary([page(1, ['the counterpart'])]);
    expect(joinLines(['its counter-', 'part'], v)).toBe('its counterpart');
  });

  it('keeps the hyphen after common prefixes when nothing says otherwise', () => {
    expect(joinLines(['self-', 'evident'], none)).toBe('self-evident');
  });

  it('keeps a hyphen that a word break cannot have made', () => {
    // Hyphenation never leaves a single letter before the break.
    expect(joinLines(['an x-', 'ray and a t-', 'shirt'], none)).toBe('an x-ray and a t-shirt');
    // A suspended hyphen: "pre- and post-war".
    expect(joinLines(['pre-', 'and post-war'], none)).toBe('pre- and post-war');
    expect(joinLines(['Haupt-', 'und Nebensatz'], none)).toBe('Haupt- und Nebensatz');
    expect(joinLines(['first-', 'or second-class'], none)).toBe('first- or second-class');
    // A word that only starts like one still closes up.
    expect(joinLines(['inter-', 'national', 'bro-', 'ken'], none)).toBe('international broken');
  });

  it('keeps the hyphen and adds no space before a capital or a digit', () => {
    expect(joinLines(['Jean-', 'Paul Sartre'], none)).toBe('Jean-Paul Sartre');
    expect(joinLines(['COVID-', '19 cases'], none)).toBe('COVID-19 cases');
  });

  it('always closes a soft hyphen', () => {
    expect(joinLines(['exam­', 'ple'], none)).toBe('example');
  });

  it('treats a dash after a space as punctuation and an em dash as joining', () => {
    expect(joinLines(['one item -', 'next'], none)).toBe('one item - next');
    expect(joinLines(['from 1 –', '5'], none)).toBe('from 1 – 5');
    expect(joinLines(['wait—', 'what'], none)).toBe('wait—what');
  });

  it('joins ordinary lines with a space and skips empty ones', () => {
    expect(joinLines(['one', '', 'two'], none)).toBe('one two');
    expect(joinBreak('end.', 'Next', none)).toEqual({ left: 'end.', space: true });
  });

  it('stays linear on a very long paragraph', () => {
    const lines = Array.from({ length: 20_000 }, (_, i) => `line ${i} of a long paragraph`);
    const started = performance.now();
    expect(joinLines(lines, none).length).toBeGreaterThan(500_000);
    expect(performance.now() - started).toBeLessThan(2000);
  });
});

describe('paragraphs', () => {
  it('groups lines into paragraphs and marks larger short text as headings', () => {
    const pages: PageLines[] = [
      {
        number: 1,
        lines: [
          line('The Title', 800, 24),
          line('First paragraph line one,', 760),
          line('and its second line.', 746),
          line('Second paragraph.', 700),
        ],
      },
    ];
    const result = paragraphs(pages, none);
    expect(result.map((p) => [p.heading, p.text])).toEqual([
      [1, 'The Title'],
      [0, 'First paragraph line one, and its second line.'],
      [0, 'Second paragraph.'],
    ]);
  });

  it('joins a paragraph cut by a page break, but not after a full stop', () => {
    const pages = [
      page(1, ['The sentence runs on and', 'on until the page ends with']),
      page(2, ['the rest of it.', '']),
      page(3, ['A new paragraph starts here.']),
    ];
    const result = paragraphs(pages, none);
    expect(result.map((p) => p.text)).toEqual([
      'The sentence runs on and on until the page ends with the rest of it.',
      'A new paragraph starts here.',
    ]);
    expect(result[0]?.page).toBe(1);
  });

  it('does not join a page break into a capitalised start', () => {
    const result = paragraphs([page(1, ['no full stop here']), page(2, ['Capital start'])], none);
    expect(result).toHaveLength(2);
  });
});

describe('chapterBookmarks', () => {
  const entry = (title: string, pageNumber: number, depth = 0, top: number | null = null) => ({
    title,
    page: pageNumber,
    top,
    depth,
  });

  it('uses the top level when it has at least two entries', () => {
    const chosen = chapterBookmarks([entry('One', 1), entry('One.a', 2, 1), entry('Two', 5)], 10);
    expect(chosen?.map((e) => e.title)).toEqual(['One', 'Two']);
  });

  it('goes a level deeper under a single book-title bookmark', () => {
    const chosen = chapterBookmarks(
      [entry('Book', 1), entry('Part 1', 2, 1), entry('Part 2', 6, 1), entry('x', 7, 2)],
      10,
    );
    expect(chosen?.map((e) => e.title)).toEqual(['Book', 'Part 1', 'Part 2']);
  });

  it('drops entries that point outside the document or have no name, and cleans names', () => {
    const chosen = chapterBookmarks(
      [
        entry('<b>One</b> & \u0000co', 1),
        entry('   ', 2),
        entry('Gone', 99),
        entry('NaN', Number.NaN),
        entry('Two', 3),
      ],
      5,
    );
    expect(chosen?.map((e) => e.title)).toEqual(['<b>One</b> & co', 'Two']);
  });

  it('shortens absurdly long names', () => {
    const chosen = chapterBookmarks([entry('x'.repeat(10_000), 1), entry('Two', 2)], 2);
    expect([...(chosen?.[0]?.title ?? '')].length).toBe(300);
  });

  it('is null with fewer than two', () => {
    expect(chapterBookmarks([entry('Only', 1)], 3)).toBeNull();
    expect(chapterBookmarks([], 3)).toBeNull();
  });

  it('orders by page, then from the top of the page down', () => {
    const chosen = chapterBookmarks(
      [entry('Later', 4), entry('Low', 2, 0, 200), entry('High', 2, 0, 700)],
      5,
    );
    expect(chosen?.map((e) => e.title)).toEqual(['High', 'Low', 'Later']);
  });
});

describe('splitByBookmarks', () => {
  const paras = [
    para('Preface text', 1),
    para('Chapter One', 2, 1, 760),
    para('Body one', 2, 0, 700),
    para('Chapter Two', 2, 1, 400),
    para('Body two', 2, 0, 350),
    para('More two', 3),
  ];

  it('starts each chapter where its bookmark points, down to the height', () => {
    const entries: OutlineEntry[] = [
      { title: 'Chapter One', page: 2, top: 780, depth: 0 },
      { title: 'Chapter Two', page: 2, top: 420, depth: 0 },
    ];
    const chapters = splitByBookmarks(paras, entries);
    expect(chapters.map((c) => [c.title, c.paras.map((p) => p.text), c.titled])).toEqual([
      [s.openingPages, ['Preface text'], false],
      ['Chapter One', ['Chapter One', 'Body one'], true],
      ['Chapter Two', ['Chapter Two', 'Body two', 'More two'], true],
    ]);
  });

  it('starts at the top of the page when the bookmark names no height', () => {
    const chapters = splitByBookmarks(paras, [
      { title: 'A', page: 1, top: null, depth: 0 },
      { title: 'B', page: 3, top: null, depth: 0 },
    ]);
    expect(chapters.map((c) => c.paras.length)).toEqual([5, 1]);
    expect(chapters[0]?.titled).toBe(false);
  });

  it('keeps an empty chapter for two bookmarks at the same place', () => {
    const chapters = splitByBookmarks(paras, [
      { title: 'A', page: 3, top: null, depth: 0 },
      { title: 'B', page: 3, top: null, depth: 0 },
    ]);
    expect(chapters.map((c) => [c.title, c.paras.length])).toEqual([
      [s.openingPages, 5],
      ['A', 0],
      ['B', 1],
    ]);
  });
});

describe('splitByHeadings and splitLevel', () => {
  it('splits at level 1 when there are two, else goes deeper', () => {
    expect(splitLevel([para('A', 1, 1), para('B', 2, 1)])).toBe(1);
    expect(splitLevel([para('Book', 1, 1), para('A', 1, 2), para('x', 1)])).toBe(2);
    expect(splitLevel([para('x', 1), para('y', 1)])).toBeNull();
  });

  it('makes an opening chapter for text before the first heading', () => {
    const chapters = splitByHeadings(
      [para('intro', 1), para('One', 1, 1), para('a', 1), para('Two', 2, 1), para('b', 2)],
      1,
    );
    expect(chapters.map((c) => [c.title, c.paras.length, c.titled])).toEqual([
      [s.openingPages, 1, false],
      ['One', 2, true],
      ['Two', 2, true],
    ]);
  });

  it('joins a heading-only chapter to the next one', () => {
    const chapters = splitByHeadings(
      [para('Chapter 1', 1, 1), para('The River', 1, 2), para('Water.', 1)],
      2,
    );
    expect(chapters.map((c) => [c.title, c.paras.length])).toEqual([['Chapter 1: The River', 3]]);
  });

  it('keeps deeper headings inside the chapter', () => {
    const chapters = splitByHeadings(
      [para('One', 1, 1), para('Sub', 1, 2), para('a', 1), para('Two', 2, 1), para('b', 2)],
      1,
    );
    expect(chapters.map((c) => c.paras.length)).toEqual([3, 2]);
  });
});

describe('splitByPages', () => {
  it('names chapters by the pages they cover, the last one short', () => {
    const paras = [1, 2, 3, 4, 5, 6, 7].map((n) => para(`p${n}`, n));
    expect(splitByPages(paras, 3, 7).map((c) => c.title)).toEqual([
      s.pageRange(1, 3),
      s.pageRange(4, 6),
      s.pageRange(7, 7),
    ]);
    expect(s.pageRange(7, 7)).toBe('Page 7');
    expect(s.pageRange(1, 3)).toBe('Pages 1–3');
  });

  it('skips ranges with no text', () => {
    const chapters = splitByPages([para('a', 1), para('b', 25)], 10, 30);
    expect(chapters.map((c) => c.title)).toEqual([s.pageRange(1, 10), s.pageRange(21, 30)]);
  });
});

describe('bookStructure', () => {
  const headed = [
    { number: 1, lines: [line('One', 800, 20), line('Text of one.', 760)] },
    { number: 2, lines: [line('Two', 800, 20), line('Text of two.', 760)] },
    { number: 3, lines: [] },
  ];

  it('prefers bookmarks, then headings, then pages', () => {
    const outline: OutlineEntry[] = [
      { title: 'B1', page: 1, top: null, depth: 0 },
      { title: 'B2', page: 2, top: null, depth: 0 },
    ];
    expect(bookStructure(headed, outline, options()).source).toBe('bookmarks');
    const fromHeadings = bookStructure(headed, [], options());
    expect(fromHeadings.source).toBe('headings');
    expect(fromHeadings.missing).toEqual([]);
    expect(fromHeadings.chapters.map((c) => c.title)).toEqual(['One', 'Two']);
    const plain = [page(1, ['Just text.']), page(2, ['More text.'])];
    const fromPages = bookStructure(plain, [], options());
    expect(fromPages.source).toBe('pages');
    expect(fromPages.missing).toEqual(['headings']);
  });

  it('says when the source asked for is missing', () => {
    const result = bookStructure(headed, [], options({ chapters: 'bookmarks' }));
    expect(result.source).toBe('headings');
    expect(result.missing).toEqual(['bookmarks']);
    expect(
      bookStructure(headed, [], options({ chapters: 'pages', pagesPerChapter: 1 })).chapters,
    ).toHaveLength(2);
  });

  it('lists pages with no text', () => {
    expect(bookStructure(headed, [], options()).emptyPages).toEqual([3]);
  });

  it('keeps page furniture when asked to', () => {
    const pages = [1, 2, 3].map((n) => page(n, [`Body text ${word(n)}.`], { footer: String(n) }));
    expect(bookStructure(pages, [], options()).dropped).toBe(3);
    const kept = bookStructure(pages, [], options({ dropRunning: false }));
    expect(kept.dropped).toBe(0);
    expect(kept.chapters.flatMap((c) => c.paras.map((p) => p.text))).toContain('1');
  });

  it('refuses a document without text, saying it is probably scanned', () => {
    const scanned = [
      { number: 1, lines: [] },
      { number: 2, lines: [] },
    ];
    expect(() => bookStructure(scanned, [], options())).toThrow(ToolError);
    try {
      requireText(scanned);
    } catch (error) {
      expect((error as ToolError).message).toBe(s.noText);
      expect((error as ToolError).detail).toBe(s.noTextHelp);
    }
    expect(() => requireText([])).toThrow(s.noPages);
  });
});

describe('pageRanges', () => {
  it('writes runs of pages as ranges', () => {
    expect(pageRanges([9, 1, 2, 3, 7, 10, 11, 12, 3])).toBe('1–3, 7, 9–12');
    expect(pageRanges([4])).toBe('4');
    expect(pageRanges([])).toBe('');
  });
});

describe('destinationTarget', () => {
  const ref = { num: 4, gen: 0 };

  it('reads the height an XYZ, FitH or FitR destination names', () => {
    expect(destinationTarget([ref, { name: 'XYZ' }, 72, 700, 0])).toEqual({ ref, top: 700 });
    expect(destinationTarget([ref, { name: 'FitH' }, 500])).toEqual({ ref, top: 500 });
    expect(destinationTarget([ref, { name: 'FitR' }, 0, 0, 100, 640])).toEqual({ ref, top: 640 });
    expect(destinationTarget([2, { name: 'Fit' }])).toEqual({ ref: 2, top: null });
  });

  it('gives no height for a null or missing one, and null for nonsense', () => {
    expect(destinationTarget([ref, { name: 'XYZ' }, null, null, null])).toEqual({ ref, top: null });
    expect(destinationTarget(null)).toBeNull();
    expect(destinationTarget('chapter1')).toBeNull();
    expect(destinationTarget([])).toBeNull();
  });
});

describe('scale', () => {
  it('structures 2,000 pages in bounded time', () => {
    const pages = Array.from({ length: 2000 }, (_, i) =>
      page(
        i + 1,
        Array.from(
          { length: 40 },
          (_, j) => `Line ${word(j)} on page ${word(i)} of a long book, with hyph-`,
        ),
        { header: 'A Long Book', footer: String(i + 1) },
      ),
    );
    const started = performance.now();
    const result = bookStructure(pages, [], options());
    expect(performance.now() - started).toBeLessThan(10_000);
    expect(result.dropped).toBe(4000);
    expect(result.chapters).toHaveLength(200);
  });
});

describe('copy', () => {
  it('names no particular e-reader, shop or app', () => {
    const copy = JSON.stringify(meta).toLowerCase();
    for (const name of ['kindle', 'kobo', 'nook', 'apple books', 'ibooks', 'google play']) {
      expect(copy).not.toContain(name);
    }
  });
});
