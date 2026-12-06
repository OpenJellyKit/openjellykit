import { deflateSync } from 'node:zlib';
import {
  decodePDFRawStream,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  PDFString,
  StandardFonts,
} from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import type { PlacedRun } from '@/engines/pdf-text';
import { ToolError } from '@/lib/errors';
import {
  buildRedacted,
  checkBoxes,
  chosenDpi,
  cleanLabel,
  fillColors,
  findMarks,
  labelSize,
  linesOf,
  MOST_BOXES,
  MOST_QUERY,
  newMarks,
  pagesToFlatten,
  redactedName,
  redactionRects,
  searchFor,
  summarize,
  uniformMeasure,
  unverifiablePages,
  type PageImage,
} from './logic';
import { contentNames, plainName, Unverifiable } from './prune';

// The page engine asks the reader about encrypted files only; nothing here is encrypted.
vi.mock('@/lib/vendor/pdfjs', () => ({ openPdf: vi.fn() }));

const encode = (text: string) => new TextEncoder().encode(text);

/** The markers pdf-lib reads from a JPEG: enough to embed, never decoded. */
function tinyJpeg(width: number, height: number): Uint8Array {
  return new Uint8Array([
    0xff,
    0xd8,
    0xff,
    0xc0,
    0x00,
    0x11,
    0x08,
    height >> 8,
    height & 255,
    width >> 8,
    width & 255,
    0x03,
    0x01,
    0x22,
    0x00,
    0x02,
    0x11,
    0x01,
    0x03,
    0x11,
    0x01,
    0xff,
    0xd9,
  ]);
}

const picture = (page: number, width = 600, height = 800): PageImage => ({
  page,
  width,
  height,
  jpeg: tinyJpeg(1667, 2222),
});

/** A run of horizontal text, 10 points a character, as the text engine places one. */
function run(
  text: string,
  x0: number,
  baseline: number,
  extra: Partial<PlacedRun> = {},
): PlacedRun {
  const size = extra.size ?? 10;
  return {
    text,
    x0,
    x1: x0 + [...text].length * size,
    top: baseline - 0.8 * size,
    bottom: baseline + 0.2 * size,
    baseline,
    size,
    horizontal: true,
    rtl: false,
    ...extra,
  };
}

const PAGE = { width: 1000, height: 1000 };

/* ------------------------------------------------------------------------ */

describe('boxes', () => {
  it('counts boxes and the pages they are on', () => {
    expect(summarize([])).toEqual({ boxes: 0, pages: 0 });
    expect(summarize([{ page: 1 }, { page: 1 }, { page: 7 }])).toEqual({ boxes: 3, pages: 2 });
  });

  it('leaves out a match that already has a box on that page', () => {
    const mark = { x: 0.1, y: 0.2, width: 0.3, height: 0.02 };
    const other = { x: 0.5, y: 0.2, width: 0.3, height: 0.02 };
    expect(newMarks([mark, other], 2, [{ page: 2, mark }])).toEqual([other]);
    // The same rectangle on another page is not the same box.
    expect(newMarks([mark], 3, [{ page: 2, mark }])).toEqual([mark]);
    // And a search that finds one spot twice marks it once.
    expect(newMarks([mark, { ...mark, x: 0.1004 }], 1, [])).toEqual([mark]);
  });

  it('refuses boxes on pages the document lacks, and too many of them', () => {
    expect(() => checkBoxes([{ page: 1 }, { page: 3 }], 3)).not.toThrow();
    expect(() => checkBoxes([{ page: 4 }], 3)).toThrow(
      'There is no page 4: the document has 3 pages.',
    );
    expect(() => checkBoxes([{ page: 0 }], 1)).toThrow(
      'There is no page 0: the document has 1 page.',
    );
    const many = Array.from({ length: MOST_BOXES + 1 }, () => ({ page: 1 }));
    expect(() => checkBoxes(many, 1)).toThrow('A document can hold up to 2,000 redaction boxes.');
  });
});

describe('searchFor', () => {
  const hits = (kind: Parameters<typeof searchFor>[0], query: string, text: string) => {
    const { pattern, accept } = searchFor(kind, query);
    return [...text.matchAll(pattern)]
      .filter((match) => !accept || accept(text, match.index, match.index + match[0].length))
      .map((match) => match[0]);
  };

  it('matches typed text literally, whatever its case', () => {
    expect(hits('text', 'jane roe', 'To Jane Roe and JANE ROE.')).toEqual(['Jane Roe', 'JANE ROE']);
  });

  it('matches case only when asked', () => {
    const { pattern } = searchFor('text', 'Roe', { matchCase: true });
    expect([...'Roe roe ROE'.matchAll(pattern)].map((match) => match[0])).toEqual(['Roe']);
  });

  it('treats what a person typed as text, not as a pattern', () => {
    expect(hits('text', 'a.b*(c)', 'axb a.b*(c) a.b')).toEqual(['a.b*(c)']);
    expect(hits('text', '$1,000.00 [net]', 'pay $1,000.00 [net] now')).toEqual(['$1,000.00 [net]']);
    // A pattern chosen to be slow is only ever its own characters.
    expect(hits('text', '(a+)+$', `${'a'.repeat(40)}!`)).toEqual([]);
  });

  it('lets any run of spaces stand for the spaces typed', () => {
    expect(hits('text', 'Jane  Roe', 'Jane Roe, Jane  Roe, JaneRoe')).toEqual([
      'Jane Roe',
      'Jane  Roe',
    ]);
  });

  it('finds accented text, other scripts and emoji', () => {
    expect(hits('text', 'zoë', 'ZOË and Zoë')).toEqual(['ZOË', 'Zoë']);
    expect(hits('text', '山田', '氏名: 山田 太郎')).toEqual(['山田']);
    expect(hits('text', '🔑', 'key 🔑 here')).toEqual(['🔑']);
    // A letter typed as a base and a combining mark is found where the file holds one letter.
    expect(hits('text', 'Zoë', 'Zoë')).toEqual(['Zoë']);
  });

  it('refuses an empty search and one that is too long', () => {
    expect(() => searchFor('text', '')).toThrow('Type the text to find first.');
    expect(() => searchFor('text', '  \n ')).toThrow('Type the text to find first.');
    expect(() => searchFor('text', 'x'.repeat(MOST_QUERY + 1))).toThrow(
      'The text to find can be up to 200 characters long.',
    );
    expect(() => searchFor('text', 'x'.repeat(MOST_QUERY))).not.toThrow();
  });

  it('finds email addresses', () => {
    expect(
      hits('email', '', 'Write to jane.roe+tax@mail.example.co.uk or bob@example.org, not @home.'),
    ).toEqual(['jane.roe+tax@mail.example.co.uk', 'bob@example.org']);
  });

  it('finds Social Security numbers written with hyphens, dashes or spaces', () => {
    expect(hits('ssn', '', 'SSN 123-45-6789, 123 45 6789 and 123–45–6789.')).toEqual([
      '123-45-6789',
      '123 45 6789',
      '123–45–6789',
    ]);
  });

  it('does not take the middle of a longer number for one', () => {
    expect(hits('ssn', '', 'ref 9123-45-67890 and 1-123-45-6789-2')).toEqual([]);
    expect(hits('ssn', '', '123-45-6789')).toEqual(['123-45-6789']);
  });

  it('finds long numbers however they are grouped, and leaves short ones', () => {
    expect(
      hits(
        'number',
        '',
        'Card 4111 1111 1111 1111, tel +44 (20) 7946-0958, zip 90210, id 12345678',
      ),
    ).toEqual(['4111 1111 1111 1111', '+44 (20) 7946-0958', '12345678']);
  });
});

describe('linesOf', () => {
  it('joins the words of a line, left to right, with a space where there is a gap', () => {
    const lines = linesOf([run('Roe', 160, 100), run('Jane', 100, 100), run('Next', 100, 130)]);
    expect(lines.map((line) => line.text)).toEqual(['Jane Roe', 'Next']);
    expect(lines[0]?.spans.map((span) => [span.start, span.end])).toEqual([
      [0, 4],
      [5, 8],
    ]);
  });

  it('does not add a space between runs that touch, or where one is already there', () => {
    expect(linesOf([run('123-', 100, 50), run('45', 140, 50)])[0]?.text).toBe('123-45');
    expect(linesOf([run('Jane ', 100, 50), run('Roe', 170, 50)])[0]?.text).toBe('Jane Roe');
  });

  it('keeps a superscript on its line and leaves turned text out', () => {
    const lines = linesOf([
      run('Total', 100, 100),
      run('2', 150.5, 97, { size: 6 }),
      run('Sideways', 500, 100, { horizontal: false }),
      run('', 300, 100),
    ]);
    expect(lines.map((line) => line.text)).toEqual(['Total2']);
  });
});

describe('findMarks', () => {
  const find = (runs: PlacedRun[], query: string, measure = uniformMeasure) =>
    findMarks(runs, searchFor('text', query), PAGE, measure);

  it('places a mark over a match inside a run, padded a little', () => {
    // "SSN 123-45-6789 on file": the number is characters 4 to 15, so 140 to 250 points.
    const [mark, ...rest] = find([run('SSN 123-45-6789 on file', 100, 200)], '123-45-6789');
    expect(rest).toEqual([]);
    // 18% of the 10-point size on each side, 8% above and below.
    expect(mark?.x).toBeCloseTo((140 - 1.8) / 1000, 9);
    expect(mark?.width).toBeCloseTo((110 + 3.6) / 1000, 9);
    expect(mark?.y).toBeCloseTo((192 - 0.8) / 1000, 9);
    expect(mark?.height).toBeCloseTo((10 + 1.6) / 1000, 9);
  });

  it('always covers the whole match', () => {
    const text = 'Dear Jane Roe, your account';
    const [mark] = find([run(text, 50, 300)], 'jane roe');
    expect(mark!.x * 1000).toBeLessThanOrEqual(50 + 5 * 10);
    expect((mark!.x + mark!.width) * 1000).toBeGreaterThanOrEqual(50 + 13 * 10);
    expect(mark!.y * 1000).toBeLessThanOrEqual(292);
    expect((mark!.y + mark!.height) * 1000).toBeGreaterThanOrEqual(302);
  });

  it('marks every match on a page', () => {
    const marks = find([run('Roe and Roe', 100, 100), run('Mr Roe', 100, 140)], 'roe');
    expect(marks).toHaveLength(3);
  });

  it('finds a phrase split across runs and covers it with one mark', () => {
    const marks = find(
      [run('Jane', 100, 100), run('Roe', 150, 100), run('agrees', 190, 100)],
      'jane roe',
    );
    expect(marks).toHaveLength(1);
    expect(marks[0]!.x * 1000).toBeLessThanOrEqual(100);
    expect((marks[0]!.x + marks[0]!.width) * 1000).toBeGreaterThanOrEqual(180);
  });

  it('finds a number split in the middle by the file', () => {
    const marks = findMarks(
      [run('123-45', 100, 100), run('-6789', 160, 100)],
      searchFor('ssn', ''),
      PAGE,
    );
    expect(marks).toHaveLength(1);
    expect((marks[0]!.x + marks[0]!.width) * 1000).toBeGreaterThanOrEqual(210);
  });

  it('does not join a phrase across two lines', () => {
    expect(find([run('Jane', 100, 100), run('Roe', 100, 130)], 'jane roe')).toEqual([]);
  });

  it('uses the measure it is given to place a match in proportional type', () => {
    // Every "i" is a quarter as wide as any other letter.
    const narrow = (text: string) =>
      [...text].reduce((sum, char) => sum + (char === 'i' ? 0.25 : 1), 0);
    const text = 'iiiiSECRET';
    const [uniform] = find([run(text, 0, 100)], 'secret');
    const [measured] = find([run(text, 0, 100)], 'secret', narrow);
    // Four narrow letters take one unit of seven, not four of ten.
    expect(uniform!.x * 1000).toBeCloseTo(40 - 1.8, 6);
    expect(measured!.x * 1000).toBeCloseTo(100 / 7 - 1.8, 6);
    expect((measured!.x + measured!.width) * 1000).toBeCloseTo(100 + 1.8, 6);
  });

  it('measures right-to-left text from the run’s right edge', () => {
    const [mark] = find([run('אבגד SECRET', 100, 100, { rtl: true })], 'secret');
    // The match is the last six of eleven characters, so it lies at the left of the run.
    expect(mark!.x * 1000).toBeCloseTo(100 - 1.8, 6);
    expect((mark!.x + mark!.width) * 1000).toBeCloseTo(160 + 1.8, 6);
  });

  it('marks the whole of a turned run that holds a match', () => {
    const turned = run('Confidential Jane Roe', 700, 400, { horizontal: false });
    const marks = find([turned], 'jane roe');
    expect(marks).toHaveLength(1);
    expect(marks[0]!.x * 1000).toBeLessThanOrEqual(turned.x0);
    expect((marks[0]!.x + marks[0]!.width) * 1000).toBeGreaterThanOrEqual(turned.x1);
    expect(find([turned], 'nobody')).toEqual([]);
  });

  it('cuts a mark at the edge of the page and drops one that is off it', () => {
    const marks = find([run('Roe', -15, 100), run('Roe', 5000, 100)], 'roe');
    expect(marks).toHaveLength(1);
    expect(marks[0]!.x).toBe(0);
  });

  it('stops at the limit it is given', () => {
    const runs = Array.from({ length: 30 }, (_unused, index) => run('Roe', 100, 20 + index * 30));
    expect(findMarks(runs, searchFor('text', 'roe'), PAGE, uniformMeasure, 7)).toHaveLength(7);
  });

  it('finds every match with a pattern that is not global', () => {
    expect(findMarks([run('a b a', 0, 100)], { pattern: /a/ }, PAGE)).toHaveLength(2);
  });

  it('finds nothing on a page with no text, or in a run with no width', () => {
    expect(find([], 'roe')).toEqual([]);
    expect(find([run('Roe', 100, 100, { x1: 100 })], 'roe')).toEqual([]);
  });

  it('finds NFC queries against NFD-decomposed PDF text in horizontal and turned runs', () => {
    const nfd = 'Zoe\u0308';
    expect(find([run(`Dear ${nfd}`, 100, 200)], 'Zoë')).toHaveLength(1);
    expect(find([run(`Stamp ${nfd}`, 400, 300, { horizontal: false })], 'Zoë')).toHaveLength(1);
  });
});

describe('flattening', () => {
  it('reads the resolution chosen and refuses any other', () => {
    expect(chosenDpi({ dpi: '150' })).toBe(150);
    expect(chosenDpi({ dpi: '300' })).toBe(300);
    expect(() => chosenDpi({ dpi: '9999' as '300' })).toThrow(
      'Choose a resolution of 150, 200 or 300 DPI.',
    );
  });

  it('flattens the pages with a box, in order, each once', () => {
    expect(pagesToFlatten([{ page: 5 }, { page: 2 }, { page: 5 }], 6, false)).toEqual([2, 5]);
    expect(pagesToFlatten([], 6, false)).toEqual([]);
  });

  it('flattens every page when asked, boxes or not', () => {
    expect(pagesToFlatten([], 3, true)).toEqual([1, 2, 3]);
    expect(pagesToFlatten([{ page: 2 }], 3, true)).toEqual([1, 2, 3]);
  });

  it('adds pages that must be flattened for another reason, and ignores ones that do not exist', () => {
    expect(pagesToFlatten([{ page: 2 }], 4, false, [4, 2, 9, 0])).toEqual([2, 4]);
  });

  it('turns marks into whole pixels, every edge moved outwards', () => {
    const rects = redactionRects([{ x: 0.1011, y: 0.2011, width: 0.1984, height: 0.0484 }], {
      width: 1000,
      height: 1000,
    });
    // 101.1 to 299.5 across, 201.1 to 249.5 down.
    expect(rects).toEqual([{ x: 101, y: 201, width: 199, height: 49 }]);
  });

  it('holds a mark that hangs over the page to the page', () => {
    expect(
      redactionRects([{ x: 0.9, y: 0.95, width: 0.5, height: 0.5 }], { width: 200, height: 100 }),
    ).toEqual([{ x: 100, y: 50, width: 100, height: 50 }]);
  });

  it('refuses a mark that is not numbers rather than painting nothing', () => {
    expect(() =>
      redactionRects([{ x: Number.NaN, y: 0, width: 1, height: 1 }], { width: 10, height: 10 }),
    ).toThrow('A box on the page has no usable position or size.');
  });

  it('pairs each fill with a text colour that shows on it', () => {
    expect(fillColors('black')).toEqual({ fill: '#000000', text: '#ffffff' });
    expect(fillColors('white')).toEqual({ fill: '#ffffff', text: '#000000' });
  });

  it('tidies the label to one short line', () => {
    expect(cleanLabel('  REDACTED\n')).toBe('REDACTED');
    expect(cleanLabel('a\tb')).toBe('a b');
    expect(cleanLabel('')).toBe('');
    expect([...cleanLabel('🔒'.repeat(40))]).toHaveLength(24);
  });

  it('sizes a label to fit its box and leaves it out of a box too small to read it in', () => {
    // At 200 DPI: at most 14 points (38.9 px), at least 5 points (13.9 px).
    const wide = { x: 0, y: 0, width: 2000, height: 400 };
    expect(labelSize(wide, 5, 200)).toBeCloseTo((14 * 200) / 72, 6);
    const low = { x: 0, y: 0, width: 2000, height: 30 };
    expect(labelSize(low, 5, 200)).toBeCloseTo(18, 6);
    const narrow = { x: 0, y: 0, width: 100, height: 400 };
    expect(labelSize(narrow, 5, 200)).toBeCloseTo(18, 6);
    expect(labelSize({ x: 0, y: 0, width: 40, height: 400 }, 5, 200)).toBeNull();
    expect(labelSize({ x: 0, y: 0, width: 2000, height: 12 }, 5, 200)).toBeNull();
    expect(labelSize(wide, 0, 200)).toBeNull();
  });

  it('names the redacted copy after the original', () => {
    expect(redactedName('Statement.PDF')).toBe('Statement-redacted.pdf');
    expect(redactedName('')).toBe('document-redacted.pdf');
  });
});

describe('contentNames', () => {
  const names = (text: string) => [...contentNames(encode(text))].sort();

  it('reads every name the instructions use', () => {
    expect(names('q /GS0 gs /Im1 Do Q BT /F1 12 Tf (Hi) Tj ET /Fm2 Do')).toEqual([
      'F1',
      'Fm2',
      'GS0',
      'Im1',
    ]);
  });

  it('does not take a slash inside text for a name', () => {
    expect(names('(see /Im9 and \\) /Im8) Tj /Im1 Do')).toEqual(['Im1']);
    expect(names('((nested (/Im7) text)) Tj /Im2 Do')).toEqual(['Im2']);
    expect(names('<2f496d39> Tj /Im3 Do')).toEqual(['Im3']);
    expect(names('% /Im6 Do\n/Im4 Do\r% /Im5')).toEqual(['Im4']);
  });

  it('reads names inside dictionaries and arrays, and ones that touch a delimiter', () => {
    expect(names('/Span <</MCID 0 /Lang (en)>> BDC [/A /B] /C(x)Tj')).toEqual([
      'A',
      'B',
      'C',
      'Lang',
      'MCID',
      'Span',
    ]);
  });

  it('undoes escapes, so a name written two ways is one name', () => {
    expect(names('/Im#201 Do /A#42 Do')).toEqual(['AB', 'Im 1']);
    expect(plainName('Im#201')).toBe('Im 1');
    // A stray # that is not an escape stays as it is.
    expect(plainName('a#zz')).toBe('a#zz');
  });

  it('copes with a string that never ends and with no instructions at all', () => {
    expect(names('/Im1 Do (never closed /Im2 Do')).toEqual(['Im1']);
    expect(names('')).toEqual([]);
    expect(names('\0\t\n\f\r ')).toEqual([]);
  });

  it('will not vouch for a stream with an inline image', () => {
    expect(() => contentNames(encode('q BI /W 1 /H 1 ID ÿ EI Q /Im1 Do'))).toThrow(Unverifiable);
    // A word that merely starts with BI is an ordinary word.
    expect(names('BIx /Im1 Do')).toEqual(['Im1']);
  });

  it('gets through a megabyte of instructions', () => {
    const big = '/Im1 Do (text) Tj '.repeat(60_000);
    expect(names(big)).toEqual(['Im1']);
  });
});

/* ------------------------------------------------------------------------ */
/* The redaction itself                                                      */
/* ------------------------------------------------------------------------ */

const SECRET = 'TOPSECRET 123-45-6789';
const HIDDEN = 'HIDDEN-IN-A-FORM';
const PHOTO = 'PHOTOGRAPH-OF-A-PASSPORT';

/**
 * Three pages that share one resources dictionary, as many writers save them.
 * Page 2 is the sensitive one: its text is SECRET, and it alone draws a form
 * (whose own text is HIDDEN) and a picture (whose bytes hold PHOTO). Pages 1
 * and 3 list that form and picture too, without drawing them. Page 1 links to
 * page 2, and the document's title repeats the secret.
 */
async function sharedResources(options: { compress?: boolean } = {}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const { context } = pdf;
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const stream = (text: string, dict: Parameters<typeof context.stream>[1] = {}) =>
    options.compress ? context.flateStream(text, dict) : context.stream(text, dict);

  const logo = context.register(
    context.stream(encode('LOGO-ON-EVERY-PAGE'), {
      Type: 'XObject',
      Subtype: 'Image',
      Width: 1,
      Height: 1,
      ColorSpace: 'DeviceGray',
      BitsPerComponent: 8,
    }),
  );
  const photo = context.register(
    context.stream(encode(PHOTO), {
      Type: 'XObject',
      Subtype: 'Image',
      Width: 1,
      Height: 1,
      ColorSpace: 'DeviceGray',
      BitsPerComponent: 8,
    }),
  );
  const form = context.register(
    stream(`BT /F1 10 Tf 10 10 Td (${HIDDEN}) Tj ET`, {
      Type: 'XObject',
      Subtype: 'Form',
      BBox: [0, 0, 200, 50],
      Resources: { Font: { F1: font.ref } },
    }),
  );
  const resources = context.register(
    context.obj({
      Font: { F1: font.ref },
      XObject: { Logo: logo, Photo: photo, Fm1: form },
    }),
  );
  const text = (line: string) =>
    `BT /F1 18 Tf 60 700 Td (${line}) Tj ET q 20 0 0 20 60 40 cm /Logo Do Q`;
  const bodies = [
    text('Public page one'),
    `${text(SECRET)} /Fm1 Do q 100 0 0 100 60 300 cm /Photo Do Q`,
    text('Public page three'),
  ];
  const pages = bodies.map((body) => {
    const page = pdf.addPage([600, 800]);
    page.node.set(PDFName.of('Contents'), context.register(stream(body)));
    page.node.set(PDFName.of('Resources'), resources);
    return page;
  });
  // A link from page 1 to the sensitive page, and a page-level note of the program that made it.
  const link = context.register(
    context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: [60, 600, 200, 620],
      Dest: [pages[1]!.ref, 'Fit'],
    }),
  );
  pages[0]!.node.set(PDFName.of('Annots'), context.obj([link]));
  pages[0]!.node.set(
    PDFName.of('PieceInfo'),
    context.obj({ App: { Private: PDFString.of(`draft of ${SECRET}`) } }),
  );
  pdf.setTitle(`Report on ${SECRET}`);
  pdf.setAuthor('Jane Roe');
  return pdf.save({ useObjectStreams: false });
}

/** Every stream of a saved PDF, decoded, and every string in it: where text could hide. */
async function everythingIn(bytes: Uint8Array): Promise<string> {
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  let found = Buffer.from(bytes).toString('latin1');
  const visit = (object: unknown): void => {
    if (object instanceof PDFRawStream) {
      try {
        found += `\n${Buffer.from(decodePDFRawStream(object).decode()).toString('latin1')}`;
      } catch {
        found += `\n${Buffer.from(object.contents).toString('latin1')}`;
      }
      visit(object.dict);
    } else if (object instanceof PDFDict) {
      for (const [, value] of object.entries()) visit(value);
    } else if (object instanceof PDFString) {
      found += `\n${object.decodeText()}`;
    }
  };
  for (const [, object] of pdf.context.enumerateIndirectObjects()) visit(object);
  return found;
}

async function textOf(bytes: Uint8Array): Promise<string[]> {
  // eslint-disable-next-line no-restricted-syntax -- the test reads the saved file in Node, with the reader's Node build.
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdf = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false }).promise;
  const pages: string[] = [];
  for (let number = 1; number <= pdf.numPages; number += 1) {
    const content = await (await pdf.getPage(number)).getTextContent();
    pages.push(content.items.map((item) => ('str' in item ? item.str : '')).join(' '));
  }
  await pdf.loadingTask.destroy();
  return pages;
}

describe('buildRedacted', () => {
  it('starts from a file whose text really is there to be found', async () => {
    const source = await sharedResources();
    expect((await textOf(source))[1]).toContain(SECRET);
    const all = await everythingIn(source);
    for (const word of [SECRET, HIDDEN, PHOTO]) expect(all).toContain(word);
  });

  it.each([{ compress: false }, { compress: true }])(
    'leaves no text to extract from a redacted page (compressed: $compress)',
    async (options) => {
      const source = await sharedResources(options);
      const result = await buildRedacted(source, 3, [picture(2)], { stripMetadata: true });
      expect(result).toMatchObject({ pageCount: 3, flattened: 1, kept: 2 });
      const pages = await textOf(result.bytes);
      expect(pages).toEqual(['Public page one', '', 'Public page three']);
      expect(pages.join(' ')).not.toContain('TOPSECRET');
      expect(pages.join(' ')).not.toContain('123-45-6789');
    },
  );

  it.each([{ compress: false }, { compress: true }])(
    'carries nothing of the redacted page into the file at all (compressed: $compress)',
    async (options) => {
      const source = await sharedResources(options);
      const result = await buildRedacted(source, 3, [picture(2)], { stripMetadata: true });
      const all = await everythingIn(result.bytes);
      // Not its text, not the form only it drew, not the picture only it drew, though the
      // pages that were kept listed both in the resources they shared with it.
      expect(all).not.toContain('TOPSECRET');
      expect(all).not.toContain('123-45-6789');
      expect(all).not.toContain(HIDDEN);
      expect(all).not.toContain(PHOTO);
      // What the kept pages do draw is still there.
      expect(all).toContain('Public page one');
      expect(all).toContain('LOGO-ON-EVERY-PAGE');
    },
  );

  it('puts one picture in the place of the redacted page, the size the page was shown at', async () => {
    const result = await buildRedacted(await sharedResources(), 3, [picture(2, 612, 792)], {
      stripMetadata: true,
    });
    const pdf = await PDFDocument.load(result.bytes);
    const page = pdf.getPage(1);
    expect(page.getSize()).toEqual({ width: 612, height: 792 });
    expect(page.getRotation().angle).toBe(0);
    const resources = page.node.Resources();
    const objects = resources?.lookup(PDFName.of('XObject'), PDFDict);
    expect(objects?.entries()).toHaveLength(1);
    expect(resources?.lookupMaybe(PDFName.of('Font'), PDFDict)?.entries() ?? []).toEqual([]);
    // The pages around it are the originals, still their own size.
    expect(pdf.getPage(0).getSize()).toEqual({ width: 600, height: 800 });
    expect(pdf.getPage(2).getSize()).toEqual({ width: 600, height: 800 });
  });

  it('cuts the kept pages’ resources down to what they draw, and breaks nothing they use', async () => {
    const result = await buildRedacted(await sharedResources(), 3, [picture(2)], {
      stripMetadata: true,
    });
    const pdf = await PDFDocument.load(result.bytes);
    for (const index of [0, 2]) {
      const resources = pdf.getPage(index).node.Resources();
      const objects = resources?.lookup(PDFName.of('XObject'), PDFDict);
      expect(objects?.keys().map((key) => key.decodeText())).toEqual(['Logo']);
      expect(resources?.lookup(PDFName.of('Font'), PDFDict).keys()).toHaveLength(1);
    }
  });

  it('drops the link that pointed at the redacted page', async () => {
    const result = await buildRedacted(await sharedResources(), 3, [picture(2)], {
      stripMetadata: true,
    });
    const pdf = await PDFDocument.load(result.bytes);
    expect(pdf.getPage(0).node.Annots()?.size() ?? 0).toBe(0);
  });

  it('strips the document properties and the pages’ private data by default', async () => {
    const result = await buildRedacted(await sharedResources(), 3, [picture(2)], {
      stripMetadata: true,
    });
    const pdf = await PDFDocument.load(result.bytes, { updateMetadata: false });
    expect(pdf.getTitle()).toBeUndefined();
    expect(pdf.getAuthor()).toBeUndefined();
    expect(pdf.getProducer()).toBeUndefined();
    expect(pdf.getPage(0).node.has(PDFName.of('PieceInfo'))).toBe(false);
    expect(await everythingIn(result.bytes)).not.toContain('Jane Roe');
  });

  it('keeps the document properties when asked to, and says so in the options, not by accident', async () => {
    const result = await buildRedacted(await sharedResources(), 3, [picture(2)], {
      stripMetadata: false,
    });
    const pdf = await PDFDocument.load(result.bytes, { updateMetadata: false });
    expect(pdf.getTitle()).toBe(`Report on ${SECRET}`);
    expect(pdf.getAuthor()).toBe('Jane Roe');
    // The page itself is redacted all the same.
    expect((await textOf(result.bytes))[1]).toBe('');
  });

  it('with every page flattened holds pictures and nothing else, and never opens the original', async () => {
    const images = [picture(1), picture(2), picture(3)];
    const result = await buildRedacted(null, 3, images, { stripMetadata: false });
    expect(result).toMatchObject({ pageCount: 3, flattened: 3, kept: 0 });
    expect(await textOf(result.bytes)).toEqual(['', '', '']);
    const all = await everythingIn(result.bytes);
    for (const word of ['Public', 'TOPSECRET', HIDDEN, PHOTO, 'Jane Roe', 'LOGO']) {
      expect(all).not.toContain(word);
    }
    const pdf = await PDFDocument.load(result.bytes, { updateMetadata: false });
    expect(pdf.getTitle()).toBeUndefined();
  });

  it('keeps the pages in their order whichever are flattened', async () => {
    const source = await sharedResources();
    const first = await buildRedacted(source.slice(), 3, [picture(1, 300, 400)], {
      stripMetadata: true,
    });
    // A page that is kept is kept whole: its own text, and the form it draws.
    const whole = `${SECRET} ${HIDDEN}`;
    expect(await textOf(first.bytes)).toEqual(['', whole, 'Public page three']);
    const ends = await buildRedacted(
      source.slice(),
      3,
      [picture(3, 300, 400), picture(1, 300, 400)],
      { stripMetadata: true },
    );
    expect(await textOf(ends.bytes)).toEqual(['', whole, '']);
    const sizes = (await PDFDocument.load(ends.bytes)).getPages().map((page) => page.getWidth());
    expect(sizes).toEqual([300, 600, 300]);
  });

  it('a form that borrows its page’s resources keeps what it draws', async () => {
    const pdf = await PDFDocument.create();
    const { context } = pdf;
    const stamp = context.register(
      context.stream(encode('STAMP-PIXELS'), {
        Type: 'XObject',
        Subtype: 'Image',
        Width: 1,
        Height: 1,
      }),
    );
    const unused = context.register(
      context.stream(encode('NOT-DRAWN-ANYWHERE'), {
        Type: 'XObject',
        Subtype: 'Image',
        Width: 1,
        Height: 1,
      }),
    );
    // A form with no resources of its own, as PDF 1.1 files have: it names /Stamp from the page.
    const form = context.register(
      context.stream('q /Stamp Do Q', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 9, 9] }),
    );
    const kept = pdf.addPage([600, 800]);
    kept.node.set(PDFName.of('Contents'), context.register(context.stream('/Outer Do')));
    kept.node.set(
      PDFName.of('Resources'),
      context.obj({ XObject: { Outer: form, Stamp: stamp, Spare: unused } }),
    );
    pdf.addPage([600, 800]);
    const result = await buildRedacted(await pdf.save(), 2, [picture(2)], { stripMetadata: true });
    const all = await everythingIn(result.bytes);
    expect(all).toContain('STAMP-PIXELS');
    expect(all).not.toContain('NOT-DRAWN-ANYWHERE');
  });

  it('cuts a form’s own resources down too, however pages share it', async () => {
    const pdf = await PDFDocument.create();
    const { context } = pdf;
    const image = (text: string) =>
      context.register(
        context.stream(encode(text), { Type: 'XObject', Subtype: 'Image', Width: 1, Height: 1 }),
      );
    const form = context.register(
      context.stream('/Used Do', {
        Type: 'XObject',
        Subtype: 'Form',
        BBox: [0, 0, 9, 9],
        Resources: {
          XObject: { Used: image('DRAWN-BY-THE-FORM'), Idle: image('LISTED-BY-THE-FORM') },
        },
      }),
    );
    for (let index = 0; index < 3; index += 1) {
      const page = pdf.addPage([600, 800]);
      page.node.set(PDFName.of('Contents'), context.register(context.stream('/Fm Do')));
      page.node.set(PDFName.of('Resources'), context.obj({ XObject: { Fm: form } }));
    }
    const result = await buildRedacted(await pdf.save(), 3, [picture(2)], { stripMetadata: true });
    const all = await everythingIn(result.bytes);
    expect(all).toContain('DRAWN-BY-THE-FORM');
    expect(all).not.toContain('LISTED-BY-THE-FORM');
  });

  it('refuses to keep a page it cannot check, and names it', async () => {
    const pdf = await PDFDocument.create();
    const { context } = pdf;
    const odd = pdf.addPage([600, 800]);
    odd.node.set(
      PDFName.of('Contents'),
      context.register(context.stream('q BI /W 1 /H 1 /BPC 8 /CS /G ID x EI Q')),
    );
    pdf.addPage([600, 800]);
    const source = await pdf.save();
    expect(await unverifiablePages(source.slice(), [1])).toEqual([1]);
    let thrown: unknown;
    try {
      await buildRedacted(source.slice(), 2, [picture(2)], { stripMetadata: true });
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(ToolError);
    expect((thrown as ToolError).message).toBe(
      'Page 1 could not be checked for parts of the redacted pages.',
    );
    expect((thrown as ToolError).detail).toBe('Turn on “Flatten all pages” and save again.');
    // Flattened as well, it goes through.
    const both = await buildRedacted(null, 2, [picture(1), picture(2)], { stripMetadata: true });
    expect(both.flattened).toBe(2);
  });

  it('cannot check a page whose instructions are packed in a way it cannot unpack', async () => {
    const pdf = await PDFDocument.create();
    const { context } = pdf;
    const page = pdf.addPage([600, 800]);
    page.node.set(
      PDFName.of('Contents'),
      context.register(context.stream(encode('garbage'), { Filter: 'JBIG2Decode' })),
    );
    pdf.addPage([600, 800]);
    expect(await unverifiablePages(await pdf.save(), [1, 2])).toEqual([1]);
  });

  it('finds every ordinary page checkable, compressed or not, and ignores pages that do not exist', async () => {
    expect(await unverifiablePages(await sharedResources(), [1, 3, 99])).toEqual([]);
    expect(await unverifiablePages(await sharedResources({ compress: true }), [1, 2, 3])).toEqual(
      [],
    );
    const made = await PDFDocument.create();
    made.addPage().drawText('Hello');
    made.addPage();
    expect(await unverifiablePages(await made.save(), [1, 2])).toEqual([]);
  });

  it('refuses a picture for a page that is not there, an empty picture and nothing to do', async () => {
    const source = await sharedResources();
    await expect(
      buildRedacted(source.slice(), 3, [picture(4)], { stripMetadata: true }),
    ).rejects.toThrow('There is no page 4: the document has 3 pages.');
    await expect(
      buildRedacted(source.slice(), 3, [{ ...picture(2), jpeg: new Uint8Array(0) }], {
        stripMetadata: true,
      }),
    ).rejects.toThrow('The picture of page 2 has no usable size.');
    await expect(
      buildRedacted(source.slice(), 3, [picture(2, Number.NaN, 800)], { stripMetadata: true }),
    ).rejects.toThrow('The picture of page 2 has no usable size.');
    await expect(buildRedacted(source.slice(), 3, [], { stripMetadata: true })).rejects.toThrow(
      'Draw a box over what must go first.',
    );
  });

  it('refuses when pages are to be kept and the original was not handed over', async () => {
    await expect(buildRedacted(null, 3, [picture(2)], { stripMetadata: true })).rejects.toThrow(
      'Page 1 was to be flattened but its picture is missing.',
    );
  });

  it('refuses a page count that is not the file’s, and a file that is not a PDF', async () => {
    await expect(
      buildRedacted(await sharedResources(), 5, [picture(5)], { stripMetadata: true }),
    ).rejects.toBeInstanceOf(ToolError);
    await expect(
      buildRedacted(encode('not a pdf'), 2, [picture(1)], { stripMetadata: true }),
    ).rejects.toBeInstanceOf(ToolError);
  });

  it('stops when cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      buildRedacted(await sharedResources(), 3, [picture(2)], { stripMetadata: true }, controller),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('is searched by a check that reads compressed streams, not only the bytes of the file', async () => {
    // Without this the "nothing is carried over" tests could pass on a file that only hid
    // its text by compressing it.
    const source = await sharedResources({ compress: true });
    expect(deflateSync(Buffer.from(HIDDEN)).toString('latin1')).not.toContain(HIDDEN);
    expect(Buffer.from(source).toString('latin1')).not.toContain(HIDDEN);
    expect(await everythingIn(source)).toContain(HIDDEN);
  });

  it('prunes unused ExtGState soft-mask forms and prunes kept soft-mask forms’ own resources', async () => {
    const pdf = await PDFDocument.create();
    const { context } = pdf;
    const img = (label: string) =>
      context.register(
        context.stream(encode(label), { Type: 'XObject', Subtype: 'Image', Width: 1, Height: 1 }),
      );
    const leakedMaskForm = context.register(
      context.stream('BT (SMASK-LEAK-PAGE-2) Tj ET', {
        Type: 'XObject',
        Subtype: 'Form',
        BBox: [0, 0, 10, 10],
      }),
    );
    const keptMaskForm = context.register(
      context.stream('/KeepMask Do', {
        Type: 'XObject',
        Subtype: 'Form',
        BBox: [0, 0, 10, 10],
        Resources: {
          XObject: { KeepMask: img('KEPT-SMASK-PIXELS'), IdleMask: img('IDLE-SMASK-LEAK') },
        },
      }),
    );
    const gsUsed = context.register(
      context.obj({ Type: 'ExtGState', SMask: { Type: 'Mask', S: 'Alpha', G: keptMaskForm } }),
    );
    const gsSecret = context.register(
      context.obj({ Type: 'ExtGState', SMask: { Type: 'Mask', S: 'Alpha', G: leakedMaskForm } }),
    );
    const shared = context.register(
      context.obj({ ExtGState: { GS1: gsUsed, GSSecret: gsSecret } }),
    );

    const p1 = pdf.addPage([600, 800]);
    p1.node.set(PDFName.of('Contents'), context.register(context.stream('q /GS1 gs Q')));
    p1.node.set(PDFName.of('Resources'), shared);

    const p2 = pdf.addPage([600, 800]);
    p2.node.set(PDFName.of('Contents'), context.register(context.stream('q /GSSecret gs Q')));
    p2.node.set(PDFName.of('Resources'), shared);

    const result = await buildRedacted(await pdf.save(), 2, [picture(2)], { stripMetadata: true });
    const all = await everythingIn(result.bytes);
    expect(all).toContain('KEPT-SMASK-PIXELS');
    expect(all).not.toContain('SMASK-LEAK-PAGE-2');
    expect(all).not.toContain('IDLE-SMASK-LEAK');
  });

  it('prunes annotation appearance streams so shared resources do not leak redacted XObjects', async () => {
    const pdf = await PDFDocument.create();
    const { context } = pdf;
    const img = (label: string) =>
      context.register(
        context.stream(encode(label), { Type: 'XObject', Subtype: 'Image', Width: 1, Height: 1 }),
      );
    const shared = context.register(
      context.obj({
        XObject: { StampIcon: img('ANNOT-ICON-KEPT'), SecretScan: img('SECRET-PAGE2-SCAN') },
      }),
    );
    const apStream = context.register(
      context.stream('q /StampIcon Do Q', {
        Type: 'XObject',
        Subtype: 'Form',
        BBox: [0, 0, 20, 20],
        Resources: shared,
      }),
    );
    const annot = context.register(
      context.obj({
        Type: 'Annot',
        Subtype: 'Stamp',
        Rect: [10, 10, 30, 30],
        AP: { N: apStream },
      }),
    );
    const p1 = pdf.addPage([600, 800]);
    p1.node.set(PDFName.of('Contents'), context.register(context.stream('')));
    p1.node.set(PDFName.of('Annots'), context.obj([annot]));

    const p2 = pdf.addPage([600, 800]);
    p2.node.set(PDFName.of('Contents'), context.register(context.stream('q /SecretScan Do Q')));
    p2.node.set(PDFName.of('Resources'), shared);

    const result = await buildRedacted(await pdf.save(), 2, [picture(2)], { stripMetadata: true });
    const all = await everythingIn(result.bytes);
    expect(all).toContain('ANNOT-ICON-KEPT');
    expect(all).not.toContain('SECRET-PAGE2-SCAN');
  });

  it('prunes unused fonts (including Type 3) from shared resources while preserving used ones', async () => {
    const pdf = await PDFDocument.create();
    const { context } = pdf;
    const img = (label: string) =>
      context.register(
        context.stream(encode(label), { Type: 'XObject', Subtype: 'Image', Width: 1, Height: 1 }),
      );
    const usedCharProc = context.register(context.stream('q /GlyphImg Do Q'));
    const unusedCharProc = context.register(context.stream('BT (TYPE3-SECRET-GLYPH) Tj ET'));
    const usedType3 = context.register(
      context.obj({
        Type: 'Font',
        Subtype: 'Type3',
        FontBBox: [0, 0, 100, 100],
        FontMatrix: [0.001, 0, 0, 0.001, 0, 0],
        CharProcs: { a: usedCharProc },
        Encoding: { Type: 'Encoding', Differences: [97, 'a'] },
        FirstChar: 97,
        LastChar: 97,
        Widths: [500],
        Resources: {
          XObject: { GlyphImg: img('TYPE3-USED-GLYPH'), UnusedImg: img('TYPE3-UNUSED-IMAGE') },
        },
      }),
    );
    const secretType3 = context.register(
      context.obj({
        Type: 'Font',
        Subtype: 'Type3',
        FontBBox: [0, 0, 100, 100],
        FontMatrix: [0.001, 0, 0, 0.001, 0, 0],
        CharProcs: { s: unusedCharProc },
        Encoding: { Type: 'Encoding', Differences: [115, 's'] },
        FirstChar: 115,
        LastChar: 115,
        Widths: [500],
      }),
    );
    const shared = context.register(
      context.obj({ Font: { FUsed: usedType3, FSecret: secretType3 } }),
    );

    const p1 = pdf.addPage([600, 800]);
    p1.node.set(
      PDFName.of('Contents'),
      context.register(context.stream('BT /FUsed 12 Tf (a) Tj ET')),
    );
    p1.node.set(PDFName.of('Resources'), shared);

    const p2 = pdf.addPage([600, 800]);
    p2.node.set(
      PDFName.of('Contents'),
      context.register(context.stream('BT /FSecret 12 Tf (s) Tj ET')),
    );
    p2.node.set(PDFName.of('Resources'), shared);

    const result = await buildRedacted(await pdf.save(), 2, [picture(2)], { stripMetadata: true });
    const all = await everythingIn(result.bytes);
    expect(all).toContain('TYPE3-USED-GLYPH');
    expect(all).not.toContain('TYPE3-SECRET-GLYPH');
    expect(all).not.toContain('TYPE3-UNUSED-IMAGE');
  });

  it('flags predictor-encoded and external content streams as unverifiable', async () => {
    const pdf = await PDFDocument.create();
    const { context } = pdf;
    const p1 = pdf.addPage([600, 800]);
    p1.node.set(
      PDFName.of('Contents'),
      context.register(context.flateStream('q Q', { DecodeParms: { Predictor: 12, Columns: 1 } })),
    );
    const p2 = pdf.addPage([600, 800]);
    p2.node.set(
      PDFName.of('Contents'),
      context.register(context.stream('', { F: PDFString.of('external.dat') })),
    );
    const p3 = pdf.addPage([600, 800]);
    p3.node.set(PDFName.of('Contents'), context.register(context.stream('q Q')));

    expect(await unverifiablePages(await pdf.save(), [1, 2, 3])).toEqual([1, 2]);
  });

  it('strips XObject metadata streams and custom Info keys when stripMetadata is enabled', async () => {
    const pdf = await PDFDocument.create();
    const { context } = pdf;
    const xmp = context.register(
      context.stream('<x:xmpmeta>CAMERA-GPS-SECRET</x:xmpmeta>', {
        Type: 'Metadata',
        Subtype: 'XML',
      }),
    );
    const logo = context.register(
      context.stream(encode('LOGO-BYTES'), {
        Type: 'XObject',
        Subtype: 'Image',
        Width: 1,
        Height: 1,
        Metadata: xmp,
      }),
    );
    const p1 = pdf.addPage([600, 800]);
    p1.node.set(PDFName.of('Contents'), context.register(context.stream('q /Logo Do Q')));
    p1.node.set(PDFName.of('Resources'), context.obj({ XObject: { Logo: logo } }));
    pdf.addPage([600, 800]);
    const infoDict = pdf.context.lookupMaybe(pdf.context.trailerInfo.Info, PDFDict);
    infoDict?.set(PDFName.of('CustomCaseId'), PDFString.of('CASE-999-PRIVATE'));

    const result = await buildRedacted(await pdf.save(), 2, [picture(2)], { stripMetadata: true });
    const all = await everythingIn(result.bytes);
    expect(all).toContain('LOGO-BYTES');
    expect(all).not.toContain('CAMERA-GPS-SECRET');
    expect(all).not.toContain('CASE-999-PRIVATE');
  });

  it('prunes widget annotation /MK icon forms (/I, /RI, /IX) so they cannot leak redacted XObjects', async () => {
    const pdf = await PDFDocument.create();
    const { context } = pdf;
    const img = (label: string) =>
      context.register(
        context.stream(encode(label), { Type: 'XObject', Subtype: 'Image', Width: 1, Height: 1 }),
      );
    const shared = context.register(
      context.obj({
        XObject: {
          NormalIcon: img('MK-NORMAL-ICON-KEPT'),
          RollIcon: img('MK-ROLLOVER-ICON-KEPT'),
          DownIcon: img('MK-ALTERNATE-ICON-KEPT'),
          LeakedScan: img('MK-LEAKED-PAGE2-SECRET'),
        },
      }),
    );
    const makeIconForm = (xobjName: string) =>
      context.register(
        context.stream(`q /${xobjName} Do Q`, {
          Type: 'XObject',
          Subtype: 'Form',
          BBox: [0, 0, 20, 20],
          Resources: shared,
        }),
      );
    // Widget annotation with /MK icons and NO /AP dictionary.
    const widget = context.register(
      context.obj({
        Type: 'Annot',
        Subtype: 'Widget',
        FT: 'Btn',
        Rect: [10, 10, 30, 30],
        MK: {
          I: makeIconForm('NormalIcon'),
          RI: makeIconForm('RollIcon'),
          IX: makeIconForm('DownIcon'),
        },
      }),
    );
    const p1 = pdf.addPage([600, 800]);
    p1.node.set(PDFName.of('Contents'), context.register(context.stream('')));
    p1.node.set(PDFName.of('Annots'), context.obj([widget]));

    const p2 = pdf.addPage([600, 800]);
    p2.node.set(PDFName.of('Contents'), context.register(context.stream('q /LeakedScan Do Q')));
    p2.node.set(PDFName.of('Resources'), shared);

    const result = await buildRedacted(await pdf.save(), 2, [picture(2)], { stripMetadata: true });
    const all = await everythingIn(result.bytes);
    expect(all).toContain('MK-NORMAL-ICON-KEPT');
    expect(all).toContain('MK-ROLLOVER-ICON-KEPT');
    expect(all).toContain('MK-ALTERNATE-ICON-KEPT');
    expect(all).not.toContain('MK-LEAKED-PAGE2-SECRET');
  });
});
