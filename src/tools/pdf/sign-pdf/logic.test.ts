import { crc32, deflateSync } from 'node:zlib';
import {
  decodePDFRawStream,
  degrees,
  PDFArray,
  PDFDocument,
  PDFName,
  PDFRawStream,
  StandardFonts,
  type PDFPage,
} from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  checkImageFile,
  checkPlacements,
  cleanName,
  dateMark,
  formatDate,
  inkBox,
  INKS,
  liftPaper,
  MOST_IMAGE_BYTES,
  MOST_NAME_CHARACTERS,
  MOST_PLACEMENTS,
  PAD,
  padPoint,
  penStyle,
  pictureSize,
  signatureMark,
  signedName,
  signPdf,
  summarize,
  TYPED_STYLES,
  typedFont,
  workingSize,
  type PlacedImage,
} from './logic';

// The page engine asks the reader about encrypted files only; nothing here is encrypted.
vi.mock('@/lib/vendor/pdfjs', () => ({ openPdf: vi.fn() }));

/** A real PNG of one colour with an alpha channel, so pdf-lib can embed it. */
function png(width: number, height: number, rgba = [0, 0, 0, 255]): Uint8Array {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array(width).fill(rgba).flat())]);
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(Buffer.concat(Array<Buffer>(height).fill(row)))),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  );
}

async function document(
  pages: { size?: [number, number]; rotate?: number; crop?: [number, number, number, number] }[],
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (const [index, spec] of pages.entries()) {
    const page = pdf.addPage(spec.size ?? [600, 800]);
    page.drawText(`Clause ${index + 1} of the agreement`, { x: 60, y: 700, size: 18, font });
    if (spec.rotate) page.setRotation(degrees(spec.rotate));
    if (spec.crop) page.setCropBox(...spec.crop);
  }
  return pdf.save();
}

/** The content streams a page lists, in order. */
function contentParts(page: PDFPage) {
  const contents = page.node.Contents();
  return contents instanceof PDFArray ? contents.asArray() : [];
}

/** Every picture drawn on a page, as pdf-lib writes one: a move, a turn, then a size. */
function pictureDraws(page: PDFPage) {
  const parts = contentParts(page);
  let text = '';
  for (const part of parts) {
    const stream = page.doc.context.lookup(part);
    if (stream instanceof PDFRawStream) {
      text += `${Buffer.from(decodePDFRawStream(stream).decode()).toString('latin1')}\n`;
    }
  }
  const draw =
    /1 0 0 1 (\S+) (\S+) cm\s+(\S+) (\S+) (\S+) (\S+) 0 0 cm\s+(\S+) 0 0 (\S+) 0 0 cm[^Q]*?\/(\S+) Do/g;
  return [...text.matchAll(draw)].map((match) => ({
    x: Number(match[1]),
    y: Number(match[2]),
    cos: Number(match[3]),
    sin: Number(match[4]),
    width: Number(match[7]),
    height: Number(match[8]),
    name: match[9],
  }));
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

const place = (page: number, mark: PlacedImage['mark'], image = 0): PlacedImage => ({
  page,
  mark,
  image,
});

describe('the pen and the pad', () => {
  it('has three inks, each a full hex colour', () => {
    expect(Object.keys(INKS)).toEqual(['black', 'navy', 'grey']);
    for (const ink of Object.values(INKS)) expect(ink).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('makes a wider pen for a higher thickness, within 1 to 8', () => {
    expect(penStyle(1).size).toBe(2.5);
    expect(penStyle(8).size).toBe(13);
    expect(penStyle(3).size).toBeLessThan(penStyle(4).size);
    expect(penStyle(99).size).toBe(13);
    expect(penStyle(-5).size).toBe(2.5);
    expect(penStyle(Number.NaN).size).toBe(penStyle(3).size);
  });

  it('turns a screen position into a point of the pad', () => {
    const rect = { left: 100, top: 50, width: 500, height: 200 };
    expect(padPoint(350, 150, rect, 12)).toEqual({ x: 500, y: 200, time: 12 });
    expect(padPoint(100, 50, rect, 0, 0.5)).toEqual({ x: 0, y: 0, time: 0, pressure: 0.5 });
  });

  it('holds a point that left the pad to its edge', () => {
    const rect = { left: 0, top: 0, width: 100, height: 40 };
    expect(padPoint(-30, 999, rect, 1)).toEqual({ x: 0, y: PAD.height, time: 1 });
    expect(padPoint(500, -9, rect, 1)).toEqual({ x: PAD.width, y: 0, time: 1 });
  });

  it('gives nothing for a pad with no size or a position that is not a number', () => {
    expect(padPoint(1, 1, { left: 0, top: 0, width: 0, height: 10 }, 1)).toBeNull();
    expect(padPoint(Number.NaN, 1, { left: 0, top: 0, width: 10, height: 10 }, 1)).toBeNull();
    expect(
      padPoint(1, 1, { left: 0, top: 0, width: 10, height: 10 }, Number.POSITIVE_INFINITY),
    ).toBeNull();
  });

  it('leaves out a pressure that is not a number', () => {
    const rect = { left: 0, top: 0, width: 10, height: 10 };
    expect(padPoint(5, 5, rect, 1, Number.NaN)).not.toHaveProperty('pressure');
  });

  it('sizes a picture by height, and by width when it is very long', () => {
    expect(pictureSize({ width: 400, height: 100 }, 320, 2400)).toEqual({
      width: 1280,
      height: 320,
      scale: 3.2,
    });
    const long = pictureSize({ width: 1000, height: 10 }, 320, 2400);
    expect(long.width).toBe(2400);
    expect(long.height).toBe(24);
    expect(pictureSize({ width: 0.001, height: 100 }, 320, 2400).width).toBe(1);
  });
});

describe('a typed signature', () => {
  it('offers four styles, every one from fonts of the device with a generic last', () => {
    expect(Object.keys(TYPED_STYLES)).toEqual(['script', 'hand', 'serif', 'clean']);
    for (const style of Object.values(TYPED_STYLES)) {
      expect(style.family).toMatch(/, (cursive|serif|sans-serif)$/);
      // Nothing that would be fetched: no address, no @font-face name of the site's own.
      expect(style.family).not.toMatch(/url\(|https?:|\/\//);
    }
  });

  it('writes the canvas font for a style and a size', () => {
    expect(typedFont('serif', 40)).toMatch(/^italic 500 40px "Baskerville"/);
    expect(typedFont('script', 12)).toMatch(/^400 12px "Snell Roundhand"/);
  });

  it('tidies a name to one line', () => {
    expect(cleanName('  Ada \n  Lovelace\t')).toBe('Ada Lovelace');
    expect(cleanName('Zoë  Müller')).toBe('Zoë Müller');
  });

  it('keeps accents, other scripts and emoji as they are', () => {
    expect(cleanName('Łukasz Żółć')).toBe('Łukasz Żółć');
    expect(cleanName('山田 太郎')).toBe('山田 太郎');
    expect(cleanName('Zoe 🖋️')).toBe('Zoe 🖋️');
    // A letter typed as a base and a combining mark is one letter.
    expect(cleanName('Zoë')).toBe('Zoë');
  });

  it('refuses an empty name', () => {
    expect(() => cleanName('')).toThrow('Type your name first.');
    expect(() => cleanName(' \n\t ')).toThrow('Type your name first.');
  });

  it('refuses a name over the limit, counted as people count characters', () => {
    expect(cleanName('🖋'.repeat(MOST_NAME_CHARACTERS))).toHaveLength(MOST_NAME_CHARACTERS * 2);
    expect(() => cleanName('a'.repeat(MOST_NAME_CHARACTERS + 1))).toThrow(
      'A typed signature can be up to 80 characters long.',
    );
  });
});

describe('formatDate', () => {
  const day = new Date(2026, 11, 6, 23, 59);

  it('writes each format', () => {
    expect(formatDate(day, 'long')).toBe('6 December 2026');
    expect(formatDate(day, 'iso')).toBe('2026-12-06');
    expect(formatDate(day, 'dayFirst')).toBe('06/12/2026');
    expect(formatDate(day, 'monthFirst')).toBe('12/06/2026');
  });

  it('uses the day where the person is, at both ends of it', () => {
    expect(formatDate(new Date(2027, 0, 1, 0, 0), 'iso')).toBe('2027-01-01');
    expect(formatDate(new Date(2026, 1, 28, 23, 59, 59), 'long')).toBe('28 February 2026');
  });
});

describe('an uploaded picture', () => {
  it('refuses a file over 25 MB before it is read, by name', () => {
    expect(() => checkImageFile('scan.png', MOST_IMAGE_BYTES)).not.toThrow();
    let thrown: unknown;
    try {
      checkImageFile('scan.png', MOST_IMAGE_BYTES + 1);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(ToolError);
    expect((thrown as ToolError).message).toBe('scan.png is too large for a signature image.');
    expect((thrown as ToolError).detail).toBe('Choose a picture of 25 MB or less.');
  });

  it('works on a large picture at 1,600 pixels a side and never enlarges a small one', () => {
    expect(workingSize(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(workingSize(3000, 6000)).toEqual({ width: 800, height: 1600 });
    expect(workingSize(300, 100)).toEqual({ width: 300, height: 100 });
    expect(workingSize(1, 99999)).toEqual({ width: 1, height: 1600 });
  });

  /** A 6 × 4 picture of `paper` with a 2 × 2 block of `ink` in the middle. */
  function scan(paper: number[], ink: number[]) {
    const data = new Uint8ClampedArray(6 * 4 * 4);
    for (let y = 0; y < 4; y += 1) {
      for (let x = 0; x < 6; x += 1) {
        const inked = x >= 2 && x <= 3 && y >= 1 && y <= 2;
        data.set(inked ? ink : paper, (y * 6 + x) * 4);
      }
    }
    return data;
  }
  const alphaAt = (data: Uint8ClampedArray, x: number, y: number) => data[(y * 6 + x) * 4 + 3];

  it('makes light paper transparent and leaves dark ink solid', () => {
    const data = scan([246, 244, 238, 255], [20, 24, 90, 255]);
    expect(liftPaper(data, 6, 4)).toBe(true);
    expect(alphaAt(data, 0, 0)).toBe(0);
    expect(alphaAt(data, 5, 3)).toBe(0);
    expect(alphaAt(data, 2, 1)).toBe(255);
    expect(alphaAt(data, 3, 2)).toBe(255);
  });

  it('takes paper that is not quite even with it', () => {
    const data = scan([240, 240, 240, 255], [0, 0, 0, 255]);
    // A slightly darker patch of paper, as a shadow or grain leaves.
    data.set([222, 220, 214, 255], 0);
    expect(liftPaper(data, 6, 4)).toBe(true);
    expect(alphaAt(data, 0, 0)).toBe(0);
  });

  it('leaves a dark background alone: there is no light paper to remove', () => {
    const data = scan([20, 20, 20, 255], [250, 250, 250, 255]);
    const before = [...data];
    expect(liftPaper(data, 6, 4)).toBe(false);
    expect([...data]).toEqual(before);
  });

  it('leaves a picture whose border is already transparent alone', () => {
    const data = scan([0, 0, 0, 0], [10, 10, 10, 255]);
    const before = [...data];
    expect(liftPaper(data, 6, 4)).toBe(false);
    expect([...data]).toEqual(before);
  });

  it('finds the box of the ink, with a margin cut to the picture', () => {
    const data = scan([0, 0, 0, 0], [10, 10, 10, 255]);
    expect(inkBox(data, 6, 4)).toEqual({ x: 2, y: 1, width: 2, height: 2 });
    expect(inkBox(data, 6, 4, 1)).toEqual({ x: 1, y: 0, width: 4, height: 4 });
    expect(inkBox(data, 6, 4, 50)).toEqual({ x: 0, y: 0, width: 6, height: 4 });
  });

  it('does not count a nearly transparent haze as ink', () => {
    const data = scan([0, 0, 0, 6], [10, 10, 10, 255]);
    expect(inkBox(data, 6, 4)).toEqual({ x: 2, y: 1, width: 2, height: 2 });
  });

  it('finds no box in an empty picture, or one whose size does not match its pixels', () => {
    expect(inkBox(new Uint8ClampedArray(6 * 4 * 4), 6, 4)).toBeNull();
    expect(inkBox(scan([0, 0, 0, 0], [1, 1, 1, 255]), 7, 4)).toBeNull();
  });
});

describe('where a signature goes', () => {
  const a4 = { width: 595, height: 842 };

  it('starts at 30% of the page wide, in its own proportions, low on the page', () => {
    const picture = { width: 900, height: 300 };
    const { mark, ratio } = signatureMark(a4, picture);
    expect(mark.width).toBeCloseTo(0.3, 9);
    // In points it is still three times as wide as high.
    expect((mark.width * a4.width) / (mark.height * a4.height)).toBeCloseTo(3, 9);
    expect(mark.width / mark.height).toBeCloseTo(ratio, 9);
    expect(mark.x + mark.width / 2).toBeCloseTo(0.68, 9);
    expect(mark.y + mark.height / 2).toBeCloseTo(0.82, 9);
  });

  it('is centred on the point that was clicked', () => {
    const { mark } = signatureMark(a4, { width: 600, height: 200 }, { x: 0.4, y: 0.3 });
    expect(mark.x + mark.width / 2).toBeCloseTo(0.4, 9);
    expect(mark.y + mark.height / 2).toBeCloseTo(0.3, 9);
  });

  it('is pushed back inside the page when clicked at an edge', () => {
    const { mark } = signatureMark(a4, { width: 600, height: 200 }, { x: 1, y: 1 });
    expect(mark.x + mark.width).toBeCloseTo(1, 9);
    expect(mark.y + mark.height).toBeCloseTo(1, 9);
    const corner = signatureMark(a4, { width: 600, height: 200 }, { x: 0, y: 0 }).mark;
    expect(corner.x).toBe(0);
    expect(corner.y).toBe(0);
  });

  it('is made smaller when its shape would make it too tall', () => {
    const { mark, ratio } = signatureMark(a4, { width: 200, height: 400 });
    expect(mark.height).toBeCloseTo(0.12, 9);
    expect(mark.width / mark.height).toBeCloseTo(ratio, 9);
    expect(mark.width).toBeLessThan(0.3);
  });

  it('never comes out wider than the page, however long the picture', () => {
    const { mark } = signatureMark({ width: 100, height: 2000 }, { width: 5000, height: 10 });
    expect(mark.width).toBeLessThanOrEqual(1);
    expect(mark.x).toBeGreaterThanOrEqual(0);
  });

  it('puts the date under the signature, at its left edge', () => {
    const signature = { x: 0.5, y: 0.7, width: 0.3, height: 0.08 };
    const { mark } = dateMark(signature, a4, { width: 800, height: 100 });
    expect(mark.x).toBeCloseTo(0.5, 9);
    expect(mark.y).toBeGreaterThan(signature.y + signature.height);
    expect(mark.height).toBeCloseTo(0.013, 9);
    expect((mark.width * a4.width) / (mark.height * a4.height)).toBeCloseTo(8, 9);
  });

  it('puts the date above a signature that sits at the foot of the page', () => {
    const signature = { x: 0.1, y: 0.93, width: 0.3, height: 0.07 };
    const { mark } = dateMark(signature, a4, { width: 800, height: 100 });
    expect(mark.y + mark.height).toBeLessThan(signature.y);
  });

  it('keeps a date that would run off the right edge on the page', () => {
    const signature = { x: 0.9, y: 0.5, width: 0.1, height: 0.05 };
    const { mark } = dateMark(signature, a4, { width: 2000, height: 100 });
    expect(mark.x + mark.width).toBeLessThanOrEqual(1 + 1e-12);
  });

  it('counts what is placed', () => {
    expect(summarize([])).toEqual({ signatures: 0, dates: 0, pages: 0 });
    expect(
      summarize([
        { kind: 'signature', page: 1 },
        { kind: 'date', page: 1 },
        { kind: 'signature', page: 4 },
      ]),
    ).toEqual({ signatures: 2, dates: 1, pages: 2 });
  });

  it('names the signed copy after the original', () => {
    expect(signedName('Lease.PDF')).toBe('Lease-signed.pdf');
    expect(signedName('lease')).toBe('lease-signed.pdf');
    expect(signedName('')).toBe('document-signed.pdf');
  });
});

describe('checkPlacements', () => {
  const mark = { x: 0.1, y: 0.1, width: 0.2, height: 0.1 };

  it('accepts placements on pages the document has', () => {
    expect(() => checkPlacements([place(1, mark), place(3, mark)], 3, 1)).not.toThrow();
  });

  it('refuses an empty set', () => {
    expect(() => checkPlacements([], 3, 1)).toThrow('Place your signature on a page first.');
  });

  it('refuses a page the document does not have, with its page count', () => {
    expect(() => checkPlacements([place(4, mark)], 3, 1)).toThrow(
      'There is no page 4: the document has 3 pages.',
    );
    expect(() => checkPlacements([place(0, mark)], 1, 1)).toThrow(
      'There is no page 0: the document has 1 page.',
    );
    expect(() => checkPlacements([place(1.5, mark)], 3, 1)).toThrow('There is no page 1.5');
  });

  it('refuses a placement whose picture was not handed over', () => {
    const message = 'A placed signature has lost its picture. Remove it and place it again.';
    expect(() => checkPlacements([place(1, mark, 1)], 3, 1)).toThrow(message);
    expect(() => checkPlacements([place(1, mark, -1)], 3, 1)).toThrow(message);
  });

  it('refuses more than 500', () => {
    const many = Array.from({ length: MOST_PLACEMENTS + 1 }, () => place(1, mark));
    expect(() => checkPlacements(many, 1, 1)).toThrow(
      'A document can hold up to 500 placed items.',
    );
    expect(() => checkPlacements(many.slice(1), 1, 1)).not.toThrow();
  });
});

describe('signPdf', () => {
  const picture = png(30, 10);
  const mark = { x: 0.5, y: 0.75, width: 0.3, height: 0.1 };

  it('draws the picture where its mark says, measured from the top left of the page', async () => {
    const result = await signPdf(await document([{}]), [picture], [place(1, mark)]);
    expect(result).toMatchObject({ placed: 1, pages: 1, hadDigitalSignature: false });
    const page = (await PDFDocument.load(result.bytes)).getPage(0);
    const [draw] = pictureDraws(page);
    // 600 × 800 points: 300 from the left, and its bottom edge 15% above the bottom.
    expect(draw?.x).toBeCloseTo(300, 4);
    expect(draw?.y).toBeCloseTo(800 * (1 - 0.75 - 0.1), 4);
    expect(draw?.width).toBeCloseTo(180, 4);
    expect(draw?.height).toBeCloseTo(80, 4);
    expect(draw?.cos).toBeCloseTo(1, 9);
    expect(draw?.sin).toBeCloseTo(0, 9);
  });

  it('keeps the text of every page selectable, and the page count and sizes', async () => {
    const source = await document([{}, { size: [700, 900] }, {}]);
    const result = await signPdf(source, [picture], [place(2, mark)]);
    const signed = await PDFDocument.load(result.bytes);
    expect(signed.getPageCount()).toBe(3);
    expect(signed.getPage(1).getSize()).toEqual({ width: 700, height: 900 });
    expect(await textOf(result.bytes)).toEqual([
      'Clause 1 of the agreement',
      'Clause 2 of the agreement',
      'Clause 3 of the agreement',
    ]);
  });

  it('leaves pages that were not signed exactly as they were', async () => {
    const source = await document([{}, {}, {}]);
    const result = await signPdf(source, [picture], [place(2, mark)]);
    const before = await PDFDocument.load(source);
    const after = await PDFDocument.load(result.bytes);
    for (const index of [0, 2]) {
      expect(pictureDraws(after.getPage(index))).toEqual([]);
      expect(contentParts(after.getPage(index))).toHaveLength(
        contentParts(before.getPage(index)).length,
      );
    }
    expect(pictureDraws(after.getPage(1))).toHaveLength(1);
  });

  it('measures from the crop box, not the sheet', async () => {
    const source = await document([{ crop: [50, 100, 400, 600] }]);
    const result = await signPdf(
      source,
      [picture],
      [place(1, { x: 0, y: 0, width: 1, height: 1 })],
    );
    const [draw] = pictureDraws((await PDFDocument.load(result.bytes)).getPage(0));
    expect(draw).toMatchObject({ x: 50, y: 100, width: 400, height: 600 });
  });

  it.each([
    // Shown 800 × 600 when turned a quarter: the mark is 400 across and 90 up from the bottom
    // left of the screen, 240 wide and 60 high. Each row is where that lands in the page's own
    // space, and the turn that makes the picture read upright there.
    [90, { x: 600 - 90, y: 400, width: 240, height: 60 }, { cos: 0, sin: 1 }],
    // Shown 600 × 800 upside down: 300 across and 120 up, 180 wide and 80 high.
    [180, { x: 600 - 300, y: 800 - 120, width: 180, height: 80 }, { cos: -1, sin: 0 }],
    [270, { x: 90, y: 800 - 400, width: 240, height: 60 }, { cos: 0, sin: -1 }],
  ])('signs upright on a page the file turns by %i degrees', async (rotate, placed, turn) => {
    const result = await signPdf(await document([{ rotate }]), [picture], [place(1, mark)]);
    const [draw] = pictureDraws((await PDFDocument.load(result.bytes)).getPage(0));
    expect(draw?.cos).toBeCloseTo(turn.cos, 9);
    expect(draw?.sin).toBeCloseTo(turn.sin, 9);
    expect(draw?.x).toBeCloseTo(placed.x, 4);
    expect(draw?.y).toBeCloseTo(placed.y, 4);
    expect(draw?.width).toBeCloseTo(placed.width, 4);
    expect(draw?.height).toBeCloseTo(placed.height, 4);
  });

  it('stores a picture once however many times it is placed', async () => {
    const source = await document([{}, {}]);
    const result = await signPdf(
      source,
      [picture, png(8, 8, [20, 30, 90, 255])],
      [
        place(1, mark),
        place(1, { ...mark, y: 0.2 }),
        place(2, mark),
        place(2, { x: 0, y: 0, width: 0.1, height: 0.1 }, 1),
      ],
    );
    expect(result).toMatchObject({ placed: 4, pages: 2 });
    const signed = await PDFDocument.load(result.bytes);
    const images = signed.context.enumerateIndirectObjects().filter(
      ([, object]) =>
        object instanceof PDFRawStream &&
        object.dict.get(PDFName.of('Subtype')) === PDFName.of('Image') &&
        // The picture itself, not the gray transparency mask pdf-lib may store beside it.
        object.dict.get(PDFName.of('ColorSpace')) === PDFName.of('DeviceRGB'),
    );
    expect(images).toHaveLength(2);
    expect(pictureDraws(signed.getPage(0))).toHaveLength(2);
    expect(pictureDraws(signed.getPage(1))).toHaveLength(2);
  });

  it('does not sign a second page that shares its contents with the signed one', async () => {
    const pdf = await PDFDocument.create();
    const first = pdf.addPage([600, 800]);
    first.drawText('Shared', { x: 60, y: 700, size: 18 });
    const second = pdf.addPage([600, 800]);
    // One contents array, by reference, on both pages: as some writers save repeated pages.
    const shared = pdf.context.register(pdf.context.obj([contentParts(first)[0]!]));
    first.node.set(PDFName.of('Contents'), shared);
    second.node.set(PDFName.of('Contents'), shared);
    const result = await signPdf(await pdf.save(), [picture], [place(1, mark)]);
    const signed = await PDFDocument.load(result.bytes);
    expect(pictureDraws(signed.getPage(0))).toHaveLength(1);
    expect(pictureDraws(signed.getPage(1))).toEqual([]);
  });

  it('says when the file carried a digital signature', async () => {
    const pdf = await PDFDocument.load(await document([{}]));
    pdf.catalog.set(PDFName.of('AcroForm'), pdf.context.obj({ Fields: [], SigFlags: 3 }));
    const result = await signPdf(await pdf.save(), [picture], [place(1, mark)]);
    expect(result.hadDigitalSignature).toBe(true);
  });

  it('holds a mark that hangs over the page to the page', async () => {
    const result = await signPdf(
      await document([{}]),
      [picture],
      [place(1, { x: 0.9, y: 0.95, width: 0.3, height: 0.1 })],
    );
    const [draw] = pictureDraws((await PDFDocument.load(result.bytes)).getPage(0));
    expect(draw!.x + draw!.width).toBeCloseTo(600, 4);
    expect(draw!.y).toBeCloseTo(0, 4);
  });

  it('refuses nothing placed, a page that is not there and a missing picture', async () => {
    const source = await document([{}]);
    await expect(signPdf(source.slice(), [picture], [])).rejects.toThrow(
      'Place your signature on a page first.',
    );
    await expect(signPdf(source.slice(), [picture], [place(2, mark)])).rejects.toThrow(
      'There is no page 2: the document has 1 page.',
    );
    await expect(signPdf(source.slice(), [], [place(1, mark)])).rejects.toThrow(
      'A placed signature has lost its picture.',
    );
  });

  it('refuses a mark that is not numbers, and a file that is not a PDF', async () => {
    await expect(
      signPdf(
        await document([{}]),
        [picture],
        [place(1, { x: Number.NaN, y: 0, width: 0.1, height: 0.1 })],
      ),
    ).rejects.toThrow('A box on the page has no usable position or size.');
    await expect(
      signPdf(new TextEncoder().encode('not a pdf'), [picture], [place(1, mark)]),
    ).rejects.toBeInstanceOf(ToolError);
  });

  it('isolates an unclosed page transform with a single q/Q pair before drawing the signature', async () => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([600, 800]);
    // Leave an unbalanced scale/flip transform open at the end of the page stream.
    page.node.set(
      PDFName.of('Contents'),
      pdf.context.register(pdf.context.stream('0.5 0 0 -0.5 0 800 cm')),
    );
    const result = await signPdf(await pdf.save(), [picture], [place(1, mark)]);
    const signed = (await PDFDocument.load(result.bytes)).getPage(0);
    const streams = contentParts(signed).map((part) => {
      const obj = signed.doc.context.lookup(part);
      return obj instanceof PDFRawStream
        ? Buffer.from(decodePDFRawStream(obj).decode()).toString('latin1').trim()
        : '';
    });
    expect(streams).toHaveLength(4);
    expect(streams[0]).toBe('q');
    expect(streams[1]).toContain('0.5 0 0 -0.5 0 800 cm');
    expect(streams[2]).toBe('Q');
    expect(streams[3]).toContain('Do');
  });

  it('does not add redundant q/Q streams when signing blank pages with no Contents', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage([600, 800]);
    pdf.addPage([600, 800]);
    pdf.addPage([600, 800]);
    const result = await signPdf(
      await pdf.save(),
      [picture],
      [place(1, mark), place(2, mark), place(3, mark)],
    );
    const signed = await PDFDocument.load(result.bytes);
    for (let i = 0; i < 3; i += 1) {
      expect(contentParts(signed.getPage(i))).toHaveLength(1);
    }
    // pdf-lib caches at most one shared q and one shared Q stream per document during normalize();
    // signPdf must not register any additional unreferenced q/Q streams per page.
    const stateStreams = signed.context.enumerateIndirectObjects().filter(([, obj]) => {
      if (!(obj instanceof PDFRawStream)) return false;
      if (obj.dict.get(PDFName.of('Subtype')) !== undefined) return false;
      const text = Buffer.from(decodePDFRawStream(obj).decode()).toString('latin1').trim();
      return text === 'q' || text === 'Q';
    });
    expect(stateStreams.length).toBeLessThanOrEqual(2);
  });

  it('stops when cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      signPdf(await document([{}]), [picture], [place(1, mark)], { signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
});
