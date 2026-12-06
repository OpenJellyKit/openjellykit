import { crc32, deflateSync } from 'node:zlib';
import { XMLValidator } from 'fast-xml-parser';
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { openPptx } from '@/engines/pptx-slides';
import {
  checkOutputBytes,
  checkPageSize,
  choosePages,
  deckFileName,
  dpiOf,
  EMU_PER_POINT,
  MAX_OUTPUT_BYTES,
  MAX_PAGES,
  MAX_SLIDE_EMU,
  MIN_SLIDE_EMU,
  pageList,
  picturePixels,
  placePicture,
  slideSize,
} from './logic';
import { deckParts, openDeck, writeDeck, xmlText, type DeckSlide } from './package';
import { s } from './strings';

/** A real PNG of the given size, one grey row repeated: enough for any reader to sniff. */
function png(width: number, height: number): Uint8Array {
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 0;
  const rows = Buffer.alloc((width + 1) * height, 0x80);
  for (let row = 0; row < height; row += 1) rows[row * (width + 1)] = 0;
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(rows)),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  );
}

const LETTER = { width: 612, height: 792 };
const A4_LANDSCAPE = { width: 841.89, height: 595.28 };

function slideOf(page: { width: number; height: number }, index: number, deck = LETTER): DeckSlide {
  const slide = slideSize(deck);
  return {
    picture: png(4, 5),
    format: 'png',
    placement: placePicture(page, slide),
    alt: s.altText(index + 1, 'report.pdf'),
    name: s.pictureName(index + 1),
  };
}

const CREATED = new Date(Date.UTC(2026, 11, 5, 9, 30, 15));

describe('choosePages', () => {
  it('takes every page for an empty or blank selection', () => {
    expect(choosePages('', 3)).toEqual([0, 1, 2]);
    expect(choosePages('   ', 2)).toEqual([0, 1]);
  });

  it('reads the shared page-range grammar, in the order written', () => {
    expect(choosePages('1-3, 5', 6)).toEqual([0, 1, 2, 4]);
    expect(choosePages('even', 5)).toEqual([1, 3]);
    expect(choosePages('3-last', 4)).toEqual([2, 3]);
    expect(choosePages('4-2', 4)).toEqual([3, 2, 1]);
    expect(choosePages('２', 3)).toEqual([1]);
  });

  it('refuses pages past the end, quoting the group', () => {
    expect(() => choosePages('9', 3)).toThrow(/9/);
  });

  it('refuses a document with no pages, or a count that is not a count', () => {
    for (const count of [0, -1, Number.NaN, 2.5, Number.POSITIVE_INFINITY]) {
      expect(() => choosePages('', count)).toThrow(s.noPages);
    }
  });

  it('allows MAX_PAGES slides and refuses one more, with a way out', () => {
    expect(choosePages('', MAX_PAGES)).toHaveLength(MAX_PAGES);
    expect(() => choosePages('', MAX_PAGES + 1)).toThrow(s.tooManyPages(MAX_PAGES + 1, MAX_PAGES));
    expect(() => choosePages('all', 10_000)).toThrow(s.tooManyPages(10_000, MAX_PAGES));
    expect(choosePages('1-500', 10_000)).toHaveLength(500);
  });
});

describe('checkPageSize', () => {
  it('passes a real size through', () => {
    expect(checkPageSize(LETTER, 1)).toEqual(LETTER);
  });

  it('refuses zero, negative and non-numeric sizes, naming the page', () => {
    for (const bad of [
      { width: 0, height: 792 },
      { width: 612, height: -1 },
      { width: Number.NaN, height: 792 },
      { width: 612, height: Number.POSITIVE_INFINITY },
    ]) {
      expect(() => checkPageSize(bad, 7)).toThrow(s.pageHasNoSize(7));
    }
  });
});

describe('slideSize', () => {
  it('keeps a page’s own size: US Letter is 8.5 × 11 in', () => {
    expect(slideSize(LETTER)).toEqual({ cx: 7_772_400, cy: 10_058_400, clamped: false });
  });

  it('keeps a 16:9 slide-sized page exactly (720 × 405 pt is 10 × 5.625 in)', () => {
    expect(slideSize({ width: 720, height: 405 })).toEqual({
      cx: 9_144_000,
      cy: 5_143_500,
      clamped: false,
    });
  });

  it('scales a page over 56 inches down, proportions kept', () => {
    // 100 × 50 in.
    const size = slideSize({ width: 7200, height: 3600 });
    expect(size).toEqual({ cx: MAX_SLIDE_EMU, cy: MAX_SLIDE_EMU / 2, clamped: true });
  });

  it('scales a page under 1 inch up, proportions kept', () => {
    // 0.5 × 0.25 in becomes 2 × 1 in.
    expect(slideSize({ width: 36, height: 18 })).toEqual({
      cx: 2 * MIN_SLIDE_EMU,
      cy: MIN_SLIDE_EMU,
      clamped: true,
    });
  });

  it('holds a strip thinner than 56 to 1 within both limits', () => {
    // 200 × 1 in: long side to 56 in, short side raised to 1 in.
    const size = slideSize({ width: 14_400, height: 72 });
    expect(size).toEqual({ cx: MAX_SLIDE_EMU, cy: MIN_SLIDE_EMU, clamped: true });
  });

  it('refuses a first page with no size', () => {
    expect(() => slideSize({ width: 0, height: 0 })).toThrow(s.pageHasNoSize(1));
  });
});

describe('placePicture', () => {
  it('fills the slide for a page of the slide’s own size', () => {
    const slide = slideSize(LETTER);
    expect(placePicture(LETTER, slide)).toEqual({
      x: 0,
      y: 0,
      cx: slide.cx,
      cy: slide.cy,
      fitted: false,
    });
  });

  it('fits a landscape page on a portrait slide, centred top to bottom', () => {
    const slide = slideSize(LETTER);
    const placed = placePicture(A4_LANDSCAPE, slide);
    expect(placed.cx).toBe(slide.cx);
    expect(placed.cy).toBe(Math.round(595.28 * (slide.cx / 841.89)));
    expect(placed.x).toBe(0);
    expect(placed.y).toBe(Math.floor((slide.cy - placed.cy) / 2));
    expect(placed.fitted).toBe(true);
  });

  it('fits a tall page on a wide slide, centred left to right', () => {
    const slide = slideSize({ width: 720, height: 405 });
    const placed = placePicture(LETTER, slide);
    expect(placed.cy).toBe(slide.cy);
    expect(placed.x).toBe(Math.floor((slide.cx - placed.cx) / 2));
    expect(placed.x + placed.cx).toBeLessThanOrEqual(slide.cx);
  });

  it('scales a page larger than the slide down (A4 on Letter)', () => {
    const slide = slideSize(LETTER);
    const placed = placePicture({ width: 595.28, height: 841.89 }, slide);
    expect(placed.cx).toBeLessThanOrEqual(slide.cx);
    expect(placed.cy).toBeLessThanOrEqual(slide.cy);
    expect(placed.fitted).toBe(true);
  });

  it('centres the strip on a clamped slide', () => {
    const page = { width: 14_400, height: 72 };
    const slide = slideSize(page);
    const placed = placePicture(page, slide);
    expect(placed.cx).toBe(MAX_SLIDE_EMU);
    expect(placed.cy).toBe(Math.round(MAX_SLIDE_EMU / 200));
    expect(placed.y).toBe(Math.floor((MIN_SLIDE_EMU - placed.cy) / 2));
  });
});

describe('picturePixels', () => {
  const desktop = { maxPixels: 100_000_000, maxSide: 16_384 };
  const iphone = { maxPixels: 4096 * 4096, maxSide: 16_384 };

  it('is the page at dpi / 72 pixels per point', () => {
    expect(picturePixels(LETTER, 72, desktop)).toEqual({ width: 612, height: 792, reduced: false });
    expect(picturePixels(LETTER, 150, desktop)).toEqual({
      width: 1275,
      height: 1650,
      reduced: false,
    });
    expect(picturePixels(LETTER, 300, desktop)).toEqual({
      width: 2550,
      height: 3300,
      reduced: false,
    });
  });

  it('scales a poster down to the area this browser can draw, proportions kept', () => {
    // A0 at 300 DPI is 9933 × 14043: 139 MP, more than either limit.
    const a0 = { width: 2383.94, height: 3370.39 };
    const big = picturePixels(a0, 300, iphone);
    expect(big.reduced).toBe(true);
    expect(big.width * big.height).toBeLessThanOrEqual(iphone.maxPixels);
    expect(big.width / big.height).toBeCloseTo(a0.width / a0.height, 2);
    const desk = picturePixels(a0, 300, desktop);
    expect(desk.width * desk.height).toBeLessThanOrEqual(desktop.maxPixels);
  });

  it('scales a long strip down to the side limit', () => {
    const strip = picturePixels({ width: 72, height: 14_400 }, 300, desktop);
    expect(strip).toEqual({ width: 81, height: 16_384, reduced: true });
  });

  it('never gives a zero-pixel side', () => {
    expect(picturePixels({ width: 0.01, height: 0.01 }, 96, desktop)).toEqual({
      width: 1,
      height: 1,
      reduced: false,
    });
  });

  it('refuses a resolution that is not a number', () => {
    expect(() => picturePixels(LETTER, Number.NaN, desktop)).toThrow(s.badResolution);
    expect(() => picturePixels(LETTER, 0, desktop)).toThrow(s.badResolution);
  });
});

describe('small helpers', () => {
  it('reads only the offered resolutions', () => {
    expect(dpiOf('150')).toBe(150);
    expect(dpiOf('300')).toBe(300);
    expect(() => dpiOf('9999')).toThrow(s.badResolution);
    expect(() => dpiOf('')).toThrow(s.badResolution);
  });

  it('names the deck after the PDF', () => {
    expect(deckFileName('Q3 Report.PDF')).toBe('Q3 Report.pptx');
    expect(deckFileName('notes.final.pdf')).toBe('notes.final.pptx');
    expect(deckFileName('.pdf')).toBe('slides.pptx');
    expect(deckFileName('scan')).toBe('scan.pptx');
  });

  it('writes page lists compactly', () => {
    expect(pageList([9, 3, 4, 5])).toBe('3–5, 9');
    expect(pageList([1])).toBe('1');
    expect(pageList([2, 2, 4])).toBe('2, 4');
    expect(pageList([])).toBe('');
  });

  it('refuses pictures past the output limit', () => {
    expect(() => checkOutputBytes(MAX_OUTPUT_BYTES)).not.toThrow();
    expect(() => checkOutputBytes(MAX_OUTPUT_BYTES + 1)).toThrow(/passed 512 MB/);
  });
});

describe('xmlText', () => {
  it('escapes markup and keeps every character XML can hold', () => {
    expect(xmlText(`a<b>&"c"'d'`)).toBe('a&lt;b&gt;&amp;&quot;c&quot;&apos;d&apos;');
    expect(xmlText('Zürich 東京 😀')).toBe('Zürich 東京 😀');
  });

  it('drops what XML 1.0 cannot hold: control characters, lone surrogates, U+FFFE', () => {
    expect(xmlText('a\u0000b\u0007c\u001Fd')).toBe('abcd');
    expect(xmlText('x\uD800y\uDC00z')).toBe('xyz');
    expect(xmlText('￾￿ok')).toBe('ok');
  });

  it('keeps tabs and line breaks as references', () => {
    expect(xmlText('a\tb\nc\rd')).toBe('a&#9;b&#10;c&#13;d');
  });
});

describe('the presentation package', () => {
  const pages = [LETTER, A4_LANDSCAPE, { width: 300, height: 300 }];
  const spec = {
    slide: slideSize(LETTER),
    slides: pages.map((page, index) => slideOf(page, index)),
    title: 'report',
    created: CREATED,
  };

  it('has every part a presentation program expects, each well-formed XML', () => {
    const parts = deckParts(spec);
    const names = [...parts.keys()];
    expect(names[0]).toBe('[Content_Types].xml');
    for (const name of [
      '_rels/.rels',
      'docProps/core.xml',
      'docProps/app.xml',
      'ppt/presentation.xml',
      'ppt/_rels/presentation.xml.rels',
      'ppt/presProps.xml',
      'ppt/viewProps.xml',
      'ppt/tableStyles.xml',
      'ppt/theme/theme1.xml',
      'ppt/slideMasters/slideMaster1.xml',
      'ppt/slideMasters/_rels/slideMaster1.xml.rels',
      'ppt/slideLayouts/slideLayout1.xml',
      'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
      'ppt/slides/slide1.xml',
      'ppt/slides/slide3.xml',
      'ppt/slides/_rels/slide2.xml.rels',
      'ppt/media/page1.png',
      'ppt/media/page3.png',
    ]) {
      expect(names).toContain(name);
    }
    for (const [name, value] of parts) {
      if (typeof value === 'string') {
        expect(XMLValidator.validate(value), name).toBe(true);
      }
    }
  });

  it('declares a content type for every part it writes', () => {
    const parts = deckParts(spec);
    const types = parts.get('[Content_Types].xml') as string;
    for (const name of parts.keys()) {
      if (name === '[Content_Types].xml') continue;
      const extension = name.slice(name.lastIndexOf('.') + 1);
      const declared =
        types.includes(`PartName="/${name}"`) || types.includes(`Extension="${extension}"`);
      expect(declared, name).toBe(true);
    }
  });

  it('points every relationship at a part that exists', () => {
    const parts = deckParts(spec);
    for (const [name, value] of parts) {
      if (!name.endsWith('.rels') || typeof value !== 'string') continue;
      const folder = name.replace(/_rels\/[^/]*\.rels$/, '');
      for (const [, target] of value.matchAll(/Target="([^"]+)"/g)) {
        const resolved = new URL(target ?? '', `https://package/${folder}`).pathname.slice(1);
        expect(parts.has(resolved), `${name} → ${target}`).toBe(true);
      }
    }
  });

  it('reads back with the presentation reader: three slides, the page size, one picture each', async () => {
    const deck = await openPptx(await writeDeck(spec));
    expect(deck.slideCount).toBe(3);
    expect(deck.width).toBeCloseTo(612, 3);
    expect(deck.height).toBeCloseTo(792, 3);
    expect(deck.title).toBe('report');
    for (let index = 0; index < 3; index += 1) {
      const slide = deck.readSlide(index);
      const pictures = slide.items.filter((item) => item.kind === 'picture');
      expect(slide.items).toHaveLength(1);
      expect(pictures).toHaveLength(1);
      const picture = pictures[0];
      if (picture?.kind !== 'picture') throw new Error('no picture');
      expect(picture.image.format).toBe('png');
      const placement = spec.slides[index]?.placement;
      expect(picture.placement.x).toBeCloseTo((placement?.x ?? 0) / EMU_PER_POINT, 3);
      expect(picture.placement.width).toBeCloseTo((placement?.cx ?? 0) / EMU_PER_POINT, 3);
      expect(picture.placement.height).toBeCloseTo((placement?.cy ?? 0) / EMU_PER_POINT, 3);
    }
    // The first picture fills its slide.
    const first = deck.readSlide(0).items[0];
    expect(first?.kind === 'picture' && first.placement).toMatchObject({
      x: 0,
      y: 0,
    });
  });

  it('keeps the slide size of a wide page and JPEG pictures', async () => {
    const wide = { width: 720, height: 405 };
    const jpeg = {
      ...slideOf(wide, 0, wide),
      // A JPEG start-of-image marker is all the reader needs to know the format.
      picture: new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 0xff, 0xd9]),
      format: 'jpeg' as const,
    };
    const bytes = await writeDeck({ ...spec, slide: slideSize(wide), slides: [jpeg] });
    const files = unzipSync(bytes);
    expect(Object.keys(files)).toContain('ppt/media/page1.jpg');
    const deck = await openPptx(bytes);
    expect(deck.width).toBeCloseTo(720, 3);
    expect(deck.height).toBeCloseTo(405, 3);
    expect(deck.slideCount).toBe(1);
  });

  it('writes the alternative text and names, escaped, and never a part name from the input', async () => {
    const hostile = '"/><p:sp>&amp; ../../evil\u0000.pdf';
    const slides = [{ ...slideOf(LETTER, 0), alt: s.altText(1, hostile) }];
    const bytes = await writeDeck({ ...spec, slides, title: hostile });
    const files = unzipSync(bytes);
    for (const name of Object.keys(files)) expect(name).not.toMatch(/evil|\.\./);
    const slide = strFromU8(files['ppt/slides/slide1.xml'] as Uint8Array);
    expect(XMLValidator.validate(slide)).toBe(true);
    expect(slide).toContain('descr="Page 1 of &quot;/&gt;&lt;p:sp&gt;&amp;amp; ../../evil.pdf"');
    expect(slide).toContain(`name="${s.pictureName(1)}"`);
    const core = strFromU8(files['docProps/core.xml'] as Uint8Array);
    expect(XMLValidator.validate(core)).toBe(true);
    expect(core).toContain('2026-12-05T09:30:15Z');
    const deck = await openPptx(bytes);
    expect(deck.title).toBe('"/><p:sp>&amp; ../../evil.pdf');
  });

  it('counts the slides in the document properties and lists them in order', () => {
    const parts = deckParts(spec);
    expect(parts.get('docProps/app.xml')).toContain('<Slides>3</Slides>');
    const presentation = parts.get('ppt/presentation.xml') as string;
    expect(
      [...presentation.matchAll(/<p:sldId id="(\d+)" r:id="(rId\d+)"/g)].map((m) => m[1]),
    ).toEqual(['256', '257', '258']);
    expect(presentation).toContain(`<p:sldSz cx="${spec.slide.cx}" cy="${spec.slide.cy}"/>`);
  });

  it('stores pictures without compressing them again and deflates the XML', async () => {
    const bytes = await writeDeck(spec);
    // Local file headers: signature, version, flags, method at offset 8.
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const methods = new Map<string, number>();
    let offset = 0;
    while (view.getUint32(offset, true) === 0x04034b50) {
      const method = view.getUint16(offset + 8, true);
      const flags = view.getUint16(offset + 6, true);
      expect(flags & 8, 'no data descriptor').toBe(0);
      const compressed = view.getUint32(offset + 18, true);
      const nameLength = view.getUint16(offset + 26, true);
      const extra = view.getUint16(offset + 28, true);
      const name = strFromU8(bytes.subarray(offset + 30, offset + 30 + nameLength));
      methods.set(name, method);
      offset += 30 + nameLength + extra + compressed;
    }
    expect(methods.get('ppt/media/page1.png')).toBe(0);
    expect(methods.get('ppt/presentation.xml')).toBe(8);
    expect(methods.size).toBe(deckParts(spec).size);
  });

  it('handles a deck of MAX_PAGES slides', async () => {
    const many = Array.from({ length: MAX_PAGES }, (_, index) => slideOf(LETTER, index));
    const deck = await openPptx(await writeDeck({ ...spec, slides: many }));
    expect(deck.slideCount).toBe(MAX_PAGES);
    expect(deck.readSlide(MAX_PAGES - 1).items).toHaveLength(1);
  });

  it('copes with a creation date before zip dates begin', async () => {
    const bytes = await writeDeck({ ...spec, created: new Date(0) });
    expect((await openPptx(bytes)).slideCount).toBe(3);
  });
});

describe('the package by the format’s own rules (review)', () => {
  const MASTER_MIN = 2_147_483_648;
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

  type Rel = { id: string; type: string; target: string };
  const attr = (tag: string, name: string) => new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1];
  const tags = (xml: string, name: string) => xml.match(new RegExp(`<${name}\\b[^>]*>`, 'g')) ?? [];

  function relsOf(files: Record<string, Uint8Array>, part: string): Rel[] {
    const slash = part.lastIndexOf('/');
    const rels = `${part.slice(0, slash + 1)}_rels/${part.slice(slash + 1)}.rels`;
    const xml = files[rels] ? strFromU8(files[rels]) : '';
    return tags(xml, 'Relationship').map((tag) => ({
      id: attr(tag, 'Id') ?? '',
      type: attr(tag, 'Type') ?? '',
      target: new URL(attr(tag, 'Target') ?? '', `https://package/${part}`).pathname.slice(1),
    }));
  }

  async function check(
    first: { width: number; height: number },
    others: { width: number; height: number }[],
  ) {
    const slide = slideSize(first);
    const slides = [first, ...others].map((page, index) => ({
      ...slideOf(page, index, first),
      format: (index % 2 === 0 ? 'png' : 'jpeg') as 'png' | 'jpeg',
      alt: s.altText(index + 1, 'a\u0001b<&>"\'￾\uD800.pdf'),
    }));
    const files = unzipSync(
      await writeDeck({ slide, slides, title: 'x\u0000<y>', created: CREATED }),
    );
    const names = Object.keys(files);
    const text = (name: string) => strFromU8(files[name] as Uint8Array);

    // Every XML part and relationship part is well-formed.
    for (const name of names.filter((name) => /\.(xml|rels)$/.test(name))) {
      expect(XMLValidator.validate(text(name)), name).toBe(true);
    }

    // Every part has a content type, and every override names a part that exists.
    const types = text('[Content_Types].xml');
    const defaults = new Map(
      tags(types, 'Default').map((tag) => [attr(tag, 'Extension'), attr(tag, 'ContentType')]),
    );
    const overrides = new Map(
      tags(types, 'Override').map((tag) => [attr(tag, 'PartName'), attr(tag, 'ContentType')]),
    );
    for (const name of names) {
      if (name === '[Content_Types].xml') continue;
      const type = overrides.get(`/${name}`) ?? defaults.get(name.slice(name.lastIndexOf('.') + 1));
      expect(type, name).toBeTruthy();
    }
    for (const part of overrides.keys()) expect(names, part).toContain(part?.slice(1));

    // Every relationship resolves to a part, with ids unique per source.
    for (const name of names.filter((name) => name.endsWith('.rels'))) {
      const source = name.replace(/_rels\/([^/]*)\.rels$/, '$1');
      const rels = source === '' ? relsOf(files, '') : relsOf(files, source);
      expect(new Set(rels.map((rel) => rel.id)).size, name).toBe(rels.length);
      for (const rel of rels) expect(names, `${name} → ${rel.target}`).toContain(rel.target);
    }
    const root = relsOf(files, '');
    expect(root.map((rel) => rel.type).sort()).toEqual(
      [
        'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties',
        `${REL}/extended-properties`,
        `${REL}/officeDocument`,
      ].sort(),
    );

    // The presentation: master and layout ids from 2^31, unique; slide ids from 256, unique, below 2^31.
    const presentation = text('ppt/presentation.xml');
    const presRels = relsOf(files, 'ppt/presentation.xml');
    const byId = new Map(presRels.map((rel) => [rel.id, rel]));
    const masterIds = tags(presentation, 'p:sldMasterId').map((tag) => Number(attr(tag, 'id')));
    const master = text('ppt/slideMasters/slideMaster1.xml');
    const layoutIds = tags(master, 'p:sldLayoutId').map((tag) => Number(attr(tag, 'id')));
    for (const id of [...masterIds, ...layoutIds]) {
      expect(Number.isInteger(id) && id >= MASTER_MIN && id <= 4_294_967_295).toBe(true);
    }
    expect(new Set([...masterIds, ...layoutIds]).size).toBe(masterIds.length + layoutIds.length);
    const slideTags = tags(presentation, 'p:sldId');
    const slideIds = slideTags.map((tag) => Number(attr(tag, 'id')));
    expect(slideIds).toHaveLength(slides.length);
    expect(new Set(slideIds).size).toBe(slides.length);
    for (const id of slideIds) expect(id >= 256 && id < MASTER_MIN).toBe(true);
    expect(presRels.filter((rel) => rel.type === `${REL}/theme`)).toHaveLength(1);

    // Each slide → its layout → the master → a theme, and its picture → a media part.
    const sldSz = tags(presentation, 'p:sldSz')[0] ?? '';
    const [cx, cy] = [Number(attr(sldSz, 'cx')), Number(attr(sldSz, 'cy'))];
    for (const value of [cx, cy]) {
      expect(Number.isInteger(value) && value >= 914_400 && value <= 51_206_400).toBe(true);
    }
    slideTags.forEach((tag, index) => {
      const rel = byId.get(attr(tag, 'r:id') ?? '');
      expect(rel?.type).toBe(`${REL}/slide`);
      const part = rel?.target ?? '';
      const own = relsOf(files, part);
      const layouts = own.filter((r) => r.type === `${REL}/slideLayout`);
      expect(layouts).toHaveLength(1);
      const layoutRels = relsOf(files, layouts[0]?.target ?? '');
      const masters = layoutRels.filter((r) => r.type === `${REL}/slideMaster`);
      expect(masters).toHaveLength(1);
      expect(
        relsOf(files, masters[0]?.target ?? '').filter((r) => r.type === `${REL}/theme`),
      ).toHaveLength(1);
      const xml = text(part);
      const embed = attr(tags(xml, 'a:blip')[0] ?? '', 'r:embed');
      const picture = own.find((r) => r.id === embed);
      expect(picture?.type).toBe(`${REL}/image`);
      expect(picture?.target).toMatch(index % 2 === 0 ? /\.png$/ : /\.jpg$/);
      const off = tags(xml, 'a:off')[1] ?? '';
      const ext = tags(xml, 'a:ext')[1] ?? '';
      const [x, y, w, h] = [attr(off, 'x'), attr(off, 'y'), attr(ext, 'cx'), attr(ext, 'cy')].map(
        Number,
      );
      for (const value of [x, y, w, h]) expect(Number.isInteger(value)).toBe(true);
      expect((x ?? 0) >= 0 && (y ?? 0) >= 0 && (w ?? 0) >= 1 && (h ?? 0) >= 1).toBe(true);
      expect((x ?? 0) + (w ?? 0)).toBeLessThanOrEqual(cx);
      expect((y ?? 0) + (h ?? 0)).toBeLessThanOrEqual(cy);
      // Alternative text survives with the characters XML forbids removed.
      expect(xml).toContain(`descr="Page ${index + 1} of ab&lt;&amp;&gt;&quot;&apos;.pdf"`);
    });
    expect(text('docProps/app.xml')).toContain(`<Slides>${slides.length}</Slides>`);
    expect(text('docProps/core.xml')).toContain('<dc:title>x&lt;y&gt;</dc:title>');
    return {
      cx,
      cy,
      deck: await openPptx(await writeDeck({ slide, slides, title: 't', created: CREATED })),
    };
  }

  it('is complete and consistent for pages of mixed sizes, PNG and JPEG', async () => {
    const { deck } = await check(LETTER, [A4_LANDSCAPE, { width: 300, height: 300 }, LETTER]);
    expect(deck.slideCount).toBe(4);
  });

  it('keeps a poster-sized first page within 56 inches a side', async () => {
    const { cx, cy } = await check({ width: 5000, height: 3000 }, [LETTER]);
    expect([cx, cy]).toEqual([
      MAX_SLIDE_EMU,
      Math.round(3000 * EMU_PER_POINT * (MAX_SLIDE_EMU / (5000 * EMU_PER_POINT))),
    ]);
  });

  it('keeps a tiny first page at least one inch a side', async () => {
    const { cx, cy } = await check({ width: 20, height: 10 }, [LETTER]);
    expect([cx, cy]).toEqual([2 * MIN_SLIDE_EMU, MIN_SLIDE_EMU]);
  });

  it('keeps a strip longer than 56 to 1 within both limits', async () => {
    const { cx, cy } = await check({ width: 4000, height: 10 }, [LETTER]);
    expect([cx, cy]).toEqual([MAX_SLIDE_EMU, MIN_SLIDE_EMU]);
  });
});

describe('writing the presentation one slide at a time', () => {
  it('takes each picture into the file as its slide is added, keeping no copy until the end', async () => {
    const deck = await openDeck({ count: 2, title: 'report', created: CREATED });
    const first = slideOf(LETTER, 0);
    const original = first.picture.slice();
    deck.add(first);
    // The writer must already hold the bytes in the file it is building, not a reference to them.
    first.picture.fill(0);
    deck.add(slideOf(A4_LANDSCAPE, 1));
    const blob = deck.finish(slideSize(LETTER));
    expect(blob.type).toBe(
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    );
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const files = unzipSync(bytes);
    expect(Object.keys(files)[0]).toBe('[Content_Types].xml');
    expect(files['ppt/media/page1.png']).toEqual(original);
    const read = await openPptx(bytes);
    expect(read.slideCount).toBe(2);
    expect(read.width).toBeCloseTo(612, 3);
  });

  it('refuses to finish with fewer slides than it was opened for', async () => {
    const deck = await openDeck({ count: 2, title: 'report', created: CREATED });
    deck.add(slideOf(LETTER, 0));
    expect(() => deck.finish(slideSize(LETTER))).toThrow();
  });
});
