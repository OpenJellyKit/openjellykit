import { zipSync, strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { colorOf, rgbToHex } from './color';
import {
  buildPptx,
  deckParts,
  numberLabel,
  openPptx,
  type DeckSpec,
  type PictureItem,
  type ShapeItem,
  type Slide,
  type TableItem,
} from './index';
import { openPackage, resolveTarget, safeEntryName, unpackedSize } from './package';
import { decodeEntities, parseXml } from './xml';

const EMU = 12_700;

/** A text box shape, positioned in EMU. */
function textBox(
  text: string,
  options: { x?: number; y?: number; extra?: string; rPr?: string; id?: number } = {},
): string {
  const { x = 0, y = 0, extra = '', rPr = '', id = 10 } = options;
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Text"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="2540000" cy="1270000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${extra}</p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"${rPr}/><a:t>${text}</a:t></a:r></a:p></p:txBody></p:sp>`;
}

function placeholder(
  type: string | null,
  idx: string | null,
  paragraphs: string,
  spPr = '',
): string {
  const ph = `<p:ph${type ? ` type="${type}"` : ''}${idx ? ` idx="${idx}"` : ''}/>`;
  return `<p:sp><p:nvSpPr><p:cNvPr id="5" name="P"/><p:cNvSpPr/><p:nvPr>${ph}</p:nvPr></p:nvSpPr><p:spPr>${spPr}</p:spPr><p:txBody><a:bodyPr/><a:lstStyle/>${paragraphs}</p:txBody></p:sp>`;
}

const para = (text: string, pPr = '', rPr = '') =>
  `<a:p>${pPr ? `<a:pPr${pPr}/>` : ''}<a:r><a:rPr lang="en-US"${rPr}/><a:t>${text}</a:t></a:r></a:p>`;

async function open(spec: DeckSpec) {
  return openPptx(await buildPptx(spec));
}

async function oneSlide(
  shapes: string,
  extra: Partial<DeckSpec['slides'][number]> = {},
  deck: Partial<DeckSpec> = {},
): Promise<Slide> {
  const presentation = await open({ ...deck, slides: [{ shapes, ...extra }] });
  return presentation.readSlide(0, { notes: true });
}

const shapes = (slide: Slide) =>
  slide.items.filter((item): item is ShapeItem => item.kind === 'shape');
const textOf = (item: ShapeItem | undefined) =>
  item?.text?.paragraphs
    .map((paragraph) => paragraph.runs.map((run) => run.text).join(''))
    .join('|');
const hex = (item: { rgb: readonly [number, number, number] } | null | undefined) =>
  item ? rgbToHex(item.rgb) : null;

// A 1 × 1 PNG, byte for byte.
const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC',
  ),
  (character) => character.charCodeAt(0),
);

describe('package and XML safety', () => {
  it('decodes only the predefined entities and character references', () => {
    expect(decodeEntities('a &amp; b &lt;c&gt; &quot;&apos; &#233; &#x1F600; &nbsp; &#0;')).toBe(
      'a & b <c> "\' é 😀 &nbsp; �',
    );
  });

  it('refuses XML that declares a DOCTYPE or entities', async () => {
    const bomb =
      '<?xml version="1.0"?><!DOCTYPE lolz [<!ENTITY lol "lol"><!ENTITY lol2 "&lol;&lol;&lol;&lol;">]><a:t>&lol2;</a:t>';
    await expect(parseXml(strToU8(bomb), 'x.xml')).rejects.toThrow(/DOCTYPE or ENTITY/);
    const external = '<!DOCTYPE x [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><x>&xxe;</x>';
    await expect(parseXml(strToU8(external), 'x.xml')).rejects.toThrow(ToolError);
  });

  it('keeps document order and spaces in text', async () => {
    const root = await parseXml(
      strToU8('<p><a:r><a:t>  two  </a:t></a:r><a:br/><a:r><a:t>x &amp; y</a:t></a:r></p>'),
      'p.xml',
    );
    expect(root.children.map((element) => element.name)).toEqual(['a:r', 'a:br', 'a:r']);
    expect(root.children[0]?.children[0]?.text).toBe('  two  ');
    expect(root.children[2]?.children[0]?.text).toBe('x & y');
  });

  it('refuses nesting deep enough to overflow a stack', async () => {
    const deep = `${'<g>'.repeat(5000)}${'</g>'.repeat(5000)}`;
    await expect(parseXml(strToU8(deep), 'deep.xml')).rejects.toThrow(ToolError);
  });

  it('resolves relationship targets inside the package only', () => {
    expect(resolveTarget('ppt/slides/slide1.xml', '../media/image1.png')).toBe(
      'ppt/media/image1.png',
    );
    expect(resolveTarget('ppt/slides/slide1.xml', '/ppt/media/a%20b.png')).toBe(
      'ppt/media/a b.png',
    );
    expect(resolveTarget('ppt/slides/slide1.xml', '../../../etc/passwd')).toBeNull();
    expect(safeEntryName('../evil.xml')).toBe(false);
    expect(safeEntryName('ppt/../../x')).toBe(false);
    expect(safeEntryName('__proto__')).toBe(false);
    expect(safeEntryName('ppt/slides/slide1.xml')).toBe(true);
  });

  it('ignores entries and relationships that point outside the package', async () => {
    const parts = deckParts({
      slides: [
        {
          shapes:
            '<p:pic><p:nvPicPr><p:cNvPr id="4" name="P"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId5"/></p:blipFill><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="100" cy="100"/></a:xfrm></p:spPr></p:pic>',
          rels: { rId5: ['image', '../../../evil.png'] },
        },
      ],
    });
    const files: Record<string, Uint8Array> = { '../evil.png': PNG };
    for (const [name, value] of Object.entries(parts))
      files[name] = typeof value === 'string' ? strToU8(value) : value;
    const slide = (await openPptx(zipSync(files))).readSlide(0);
    expect(slide.items).toHaveLength(0);
    expect(slide.features.damagedPicture).toBe(1);
  });

  it('names files that are not presentations', async () => {
    await expect(openPptx(strToU8('not a zip at all'))).rejects.toThrow(
      /not a PowerPoint presentation/,
    );
    await expect(
      openPptx(zipSync({ 'word/document.xml': strToU8('<w:document/>') })),
    ).rejects.toThrow(/not a PowerPoint presentation/);
    const container = new Uint8Array(512);
    container.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    await expect(openPptx(container)).rejects.toThrow(
      /older PowerPoint file \(\.ppt\) or a password-protected/,
    );
  });

  it('refuses an archive whose entries claim to unpack to too much, before inflating them', async () => {
    const zip = await buildPptx({
      slides: [{ shapes: '' }],
      parts: { 'ppt/media/big.bin': new Uint8Array(10) },
    });
    // Rewrite the central directory's uncompressed size of that entry to 4 GB − 1.
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    let patched = 0;
    for (let offset = 0; offset < zip.length - 46; offset += 1) {
      if (view.getUint32(offset, true) !== 0x02014b50) continue;
      const nameLength = view.getUint16(offset + 28, true);
      const name = new TextDecoder().decode(zip.subarray(offset + 46, offset + 46 + nameLength));
      if (name === 'ppt/media/big.bin') {
        view.setUint32(offset + 24, 0xffff_fffe, true);
        patched += 1;
      }
    }
    expect(patched).toBe(1);
    // One oversized entry is left unpacked; the deck still opens.
    const presentation = await openPptx(zip);
    expect(presentation.slideCount).toBe(1);
    const many: Record<string, Uint8Array> = {};
    for (let index = 0; index < 4; index += 1) many[`ppt/media/f${index}.bin`] = new Uint8Array(1);
    const parts = deckParts({ slides: [{ shapes: '' }] });
    for (const [name, value] of Object.entries(parts))
      many[name] = typeof value === 'string' ? strToU8(value) : value;
    const bomb = zipSync(many);
    const bombView = new DataView(bomb.buffer, bomb.byteOffset, bomb.byteLength);
    for (let offset = 0; offset < bomb.length - 46; offset += 1) {
      if (bombView.getUint32(offset, true) !== 0x02014b50) continue;
      const nameLength = bombView.getUint16(offset + 28, true);
      const name = new TextDecoder().decode(bomb.subarray(offset + 46, offset + 46 + nameLength));
      if (name.startsWith('ppt/media/f')) bombView.setUint32(offset + 24, 190 * 1024 * 1024, true);
    }
    await expect(openPptx(bomb)).rejects.toThrow(/unpacks to more than/);
  });

  it('counts a stored entry at its stored size, whatever size it declares', async () => {
    const files: Record<string, Uint8Array | [Uint8Array, { level: 0 }]> = {};
    for (const [name, value] of Object.entries(deckParts({ slides: [{ shapes: '' }] })))
      files[name] = typeof value === 'string' ? strToU8(value) : value;
    files['ppt/media/pad.bin'] = [new Uint8Array(64), { level: 0 }];
    const zip = zipSync(files);
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    let patched = 0;
    for (let offset = 0; offset < zip.length - 46; offset += 1) {
      if (view.getUint32(offset, true) !== 0x02014b50) continue;
      const nameLength = view.getUint16(offset + 28, true);
      const name = new TextDecoder().decode(zip.subarray(offset + 46, offset + 46 + nameLength));
      if (name !== 'ppt/media/pad.bin') continue;
      // Declares 0 bytes unpacked, and a stored size past the cap: the copy is what it costs.
      view.setUint32(offset + 20, 0xffff_fffe, true);
      view.setUint32(offset + 24, 0, true);
      patched += 1;
    }
    expect(patched).toBe(1);
    const pkg = await openPackage(zip);
    expect(pkg.has('ppt/media/pad.bin')).toBe(false);
    expect(pkg.oversized.has('ppt/media/pad.bin')).toBe(true);
    expect(unpackedSize({ size: 10, originalSize: 0, compression: 0 })).toBe(10);
    expect(unpackedSize({ size: 10, originalSize: 99, compression: 8 })).toBe(99);
  });

  it('stops at the entry cap at once, even when a zip64 directory claims billions', async () => {
    const zip = zipSync({ 'a.txt': strToU8('hello') });
    const end = zip.length - 22;
    const directory = new DataView(zip.buffer, zip.byteOffset).getUint32(end + 16, true);
    // A zip64 end record and locator claiming 2^32 − 1 entries, before the plain end record.
    const forged = new Uint8Array(zip.length + 76);
    forged.set(zip.subarray(0, end));
    const view = new DataView(forged.buffer);
    view.setUint32(end, 0x06064b50, true);
    view.setUint32(end + 32, 0xffff_ffff, true);
    view.setUint32(end + 48, directory, true);
    view.setUint32(end + 56, 0x07064b50, true);
    view.setUint32(end + 64, end, true);
    forged.set(zip.subarray(end), end + 76);
    const started = Date.now();
    await expect(openPptx(forged)).rejects.toThrow(/more than 20,000 parts/);
    expect(Date.now() - started).toBeLessThan(3000);
  });

  it('refuses a deck that lists more slides than the cap', async () => {
    const ids = Array.from(
      { length: 10_001 },
      (_, index) => `<p:sldId id="${256 + index}" r:id="rId9"/>`,
    ).join('');
    const parts = deckParts({ slides: [{ shapes: '' }] });
    const presentation = String(parts['ppt/presentation.xml']).replace(
      /<p:sldIdLst>.*<\/p:sldIdLst>/,
      `<p:sldIdLst>${ids}</p:sldIdLst>`,
    );
    await expect(
      open({ slides: [{ shapes: '' }], parts: { 'ppt/presentation.xml': presentation } }),
    ).rejects.toThrow(/lists 10,001 slides/);
  });

  it('refuses a deck with no slides and an impossible slide size', async () => {
    await expect(open({ slides: [] })).rejects.toThrow(/has no slides/);
    await expect(open({ slides: [{ shapes: '' }], width: 10 })).rejects.toThrow(/slide size/);
  });
});

describe('presentation structure', () => {
  it('reads the slide size, order, title and hidden slides', async () => {
    const presentation = await open({
      width: 9_144_000,
      height: 6_858_000,
      title: 'Quarterly review',
      slides: [
        { shapes: textBox('one') },
        { shapes: textBox('two'), hidden: true },
        { shapes: textBox('three') },
      ],
    });
    expect(presentation.width).toBe(720);
    expect(presentation.height).toBe(540);
    expect(presentation.slideCount).toBe(3);
    expect(presentation.title).toBe('Quarterly review');
    expect([0, 1, 2].map((index) => presentation.isHidden(index))).toEqual([false, true, false]);
    expect(textOf(shapes(presentation.readSlide(2))[0])).toBe('three');
  });

  it('reads speaker notes as paragraphs, only when asked', async () => {
    const presentation = await open({
      slides: [{ shapes: '', notes: ['First point', 'Ünïcode 😀 notes'] }],
    });
    expect(presentation.readSlide(0).notes).toEqual([]);
    expect(presentation.readSlide(0, { notes: true }).notes).toEqual([
      'First point',
      'Ünïcode 😀 notes',
    ]);
  });
});

describe('placeholders inherit through layout and master', () => {
  it('places a title with no position of its own where the master puts it, in the master title style', async () => {
    const slide = await oneSlide(placeholder('title', null, para('Results')));
    const [title] = shapes(slide);
    // The builder's master: title at 6.25% from the left, 5% from the top of a 960 × 540 slide.
    expect(title?.placement.x).toBeCloseTo(60, 0);
    expect(title?.placement.y).toBeCloseTo(27, 0);
    expect(title?.placement.width).toBeCloseTo(840, 0);
    const run = title?.text?.paragraphs[0]?.runs[0];
    expect(run?.size).toBe(40);
    expect(hex(run?.paint)).toBe('1F2937'); // tx2 → dk2
    expect(title?.text?.anchor).toBe('bottom');
    expect(title?.text?.paragraphs[0]?.bullet).toBeNull();
  });

  it('matches a body placeholder by index and takes bullets and level styles from the master', async () => {
    const slide = await oneSlide(
      placeholder(null, '1', para('First') + para('Nested', ' lvl="1"')),
    );
    const [body] = shapes(slide);
    expect(body?.placement.y).toBeCloseTo(540 * 0.27, 0);
    const [first, nested] = body?.text?.paragraphs ?? [];
    expect(first?.bullet?.text).toBe('•');
    expect(first?.runs[0]?.size).toBe(24);
    expect(first?.marginLeft).toBe(18);
    expect(first?.indent).toBe(-18);
    expect(first?.lineSpacing).toEqual({ lines: 0.9 });
    expect(first?.spaceBefore).toEqual({ points: 10 });
    expect(nested?.bullet?.text).toBe('–');
    expect(nested?.runs[0]?.size).toBe(20);
  });

  it('lets the slide override position and run properties', async () => {
    const slide = await oneSlide(
      placeholder(
        'title',
        null,
        para('Big', '', ' sz="6000" b="1"'),
        `<a:xfrm><a:off x="${100 * EMU}" y="${200 * EMU}"/><a:ext cx="${300 * EMU}" cy="${50 * EMU}"/></a:xfrm>`,
      ),
    );
    const [title] = shapes(slide);
    expect(title?.placement).toMatchObject({ x: 100, y: 200, width: 300, height: 50 });
    expect(title?.text?.paragraphs[0]?.runs[0]).toMatchObject({ size: 60, bold: true });
  });

  it('does not draw the master and layout placeholders themselves, but does draw their other shapes', async () => {
    const slide = await oneSlide('', {}, { masterShapes: textBox('Logo', { id: 40 }) });
    expect(shapes(slide).map(textOf)).toEqual(['Logo']);
    const hidden = await oneSlide('', { after: '' }, { masterShapes: textBox('Logo', { id: 40 }) });
    expect(shapes(hidden)).toHaveLength(1);
  });
});

describe('text', () => {
  it('reads runs, breaks, fields, colours and styles', async () => {
    const body = `<a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="en-US" i="1" u="sng" strike="sngStrike"><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill></a:rPr><a:t>Red</a:t></a:r><a:br/><a:fld id="{1}" type="slidenum"><a:rPr lang="en-US"/><a:t>‹#›</a:t></a:fld><a:r><a:rPr lang="en-US" cap="all" baseline="30000"><a:latin typeface="Consolas"/></a:rPr><a:t>code</a:t></a:r></a:p>`;
    const slide = await oneSlide(
      `<p:sp><p:nvSpPr><p:cNvPr id="3" name="T"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="100" cy="100"/></a:xfrm></p:spPr><p:txBody><a:bodyPr lIns="0" tIns="12700" anchor="ctr" wrap="none"><a:normAutofit fontScale="62500" lnSpcReduction="20000"/></a:bodyPr><a:lstStyle/>${body}</p:txBody></p:sp>`,
    );
    const frame = shapes(slide)[0]?.text;
    const runs = frame?.paragraphs[0]?.runs ?? [];
    expect(runs.map((run) => run.text)).toEqual(['Red', '\n', '1', 'CODE']);
    expect(runs[0]).toMatchObject({ italic: true, underline: true, strike: true, size: 18 });
    expect(hex(runs[0]?.paint)).toBe('FF0000');
    expect(runs[3]).toMatchObject({ mono: true, baseline: 0.3 });
    expect(frame?.paragraphs[0]?.align).toBe('center');
    expect(frame).toMatchObject({
      anchor: 'middle',
      wrap: false,
      fontScale: 0.625,
      spacingReduction: 0.2,
    });
    expect(frame?.insets.left).toBe(0);
    expect(frame?.insets.top).toBe(1);
    expect(frame?.insets.right).toBeCloseTo(7.2);
  });

  it('numbers paragraphs and restarts deeper levels', async () => {
    const numbered = (text: string, level: number, scheme: string, start = '') =>
      `<a:p><a:pPr lvl="${level}"><a:buAutoNum type="${scheme}"${start ? ` startAt="${start}"` : ''}/></a:pPr><a:r><a:rPr lang="en-US"/><a:t>${text}</a:t></a:r></a:p>`;
    const slide = await oneSlide(
      placeholder(
        null,
        '1',
        numbered('a', 0, 'arabicPeriod') +
          numbered('b', 1, 'alphaLcParenR') +
          numbered('c', 1, 'alphaLcParenR') +
          numbered('d', 0, 'arabicPeriod') +
          numbered('e', 1, 'alphaLcParenR') +
          numbered('f', 0, 'romanUcPeriod', '4'),
      ),
    );
    const labels = shapes(slide)[0]?.text?.paragraphs.map((paragraph) => paragraph.bullet?.text);
    expect(labels).toEqual(['1.', 'a)', 'b)', '2.', 'a)', 'IV.']);
    expect(numberLabel('romanUcPeriod', 1994)).toBe('MCMXCIV.');
    expect(numberLabel('alphaLcParenBoth', 28)).toBe('(bb)');
    expect(numberLabel('arabicPlain', 7)).toBe('7');
    // A hostile start number is capped, not spelled out in billions of letters.
    expect(numberLabel('alphaLcPeriod', 2_147_483_647)).toHaveLength(1261 + 1);
    expect(numberLabel('alphaLcPeriod', Number.MAX_SAFE_INTEGER)).toHaveLength(1261 + 1);
  });

  it('turns symbol-font bullets into characters a text font has', async () => {
    const slide = await oneSlide(
      placeholder(
        null,
        '1',
        `<a:p><a:pPr><a:buFont typeface="Wingdings"/><a:buChar char="§"/></a:pPr><a:r><a:rPr lang="en-US"/><a:t>x</a:t></a:r></a:p>`,
      ),
    );
    expect(shapes(slide)[0]?.text?.paragraphs[0]?.bullet?.text).toBe('▪');
  });

  it('gives an empty placeholder no shape at all', async () => {
    const slide = await oneSlide(
      placeholder('title', null, '<a:p><a:endParaRPr lang="en-US"/></a:p>'),
    );
    expect(slide.items).toHaveLength(0);
  });
});

describe('colours', () => {
  const context = {
    theme: new Map<string, readonly [number, number, number]>([
      ['accent1', [0x44 / 255, 0x72 / 255, 0xc4 / 255]],
      ['dk1', [0, 0, 0]],
      ['lt1', [1, 1, 1]],
    ]),
    map: new Map([
      ['tx1', 'dk1'],
      ['bg1', 'lt1'],
    ]),
  };
  const color = async (xml: string) => {
    const element = await parseXml(strToU8(xml), 'c.xml');
    return colorOf(element, context);
  };

  it('applies luminance modifiers as PowerPoint does ("Accent 1, lighter 80%" is DAE3F3)', async () => {
    const paint = await color(
      '<a:schemeClr val="accent1"><a:lumMod val="20000"/><a:lumOff val="80000"/></a:schemeClr>',
    );
    expect(rgbToHex(paint?.rgb ?? [0, 0, 0])).toBe('DAE3F3');
    const darker = await color('<a:schemeClr val="accent1"><a:lumMod val="75000"/></a:schemeClr>');
    expect(rgbToHex(darker?.rgb ?? [0, 0, 0])).toBe('2F5597');
  });

  it('maps tx1 and bg1 through the colour map, and reads alpha, sysClr and presets', async () => {
    expect(rgbToHex((await color('<a:schemeClr val="tx1"/>'))?.rgb ?? [1, 1, 1])).toBe('000000');
    expect(rgbToHex((await color('<a:schemeClr val="bg1"/>'))?.rgb ?? [0, 0, 0])).toBe('FFFFFF');
    expect(
      (await color('<a:srgbClr val="336699"><a:alpha val="40000"/></a:srgbClr>'))?.alpha,
    ).toBeCloseTo(0.4);
    expect(
      rgbToHex((await color('<a:sysClr val="windowText" lastClr="112233"/>'))?.rgb ?? [0, 0, 0]),
    ).toBe('112233');
    expect(rgbToHex((await color('<a:prstClr val="red"/>'))?.rgb ?? [0, 0, 0])).toBe('FF0000');
    expect(await color('<a:srgbClr val="nothex"/>')).toBeNull();
  });
});

describe('shapes, pictures, groups and tables', () => {
  it('reads fills, outlines, geometry and the shape style', async () => {
    const shape = (spPr: string, style = '') =>
      `<p:sp><p:nvSpPr><p:cNvPr id="3" name="S"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm rot="5400000" flipH="1"><a:off x="0" y="0"/><a:ext cx="${200 * EMU}" cy="${100 * EMU}"/></a:xfrm>${spPr}</p:spPr>${style}</p:sp>`;
    const slide = await oneSlide(
      shape(
        '<a:prstGeom prst="ellipse"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="00FF00"/></a:solidFill><a:ln w="38100"><a:solidFill><a:srgbClr val="0000FF"/></a:solidFill></a:ln>',
      ) +
        shape(
          '<a:prstGeom prst="roundRect"><a:avLst/></a:prstGeom>',
          '<p:style><a:lnRef idx="2"><a:schemeClr val="accent1"><a:shade val="50000"/></a:schemeClr></a:lnRef><a:fillRef idx="1"><a:schemeClr val="accent1"/></a:fillRef><a:effectRef idx="0"><a:schemeClr val="accent1"/></a:effectRef><a:fontRef idx="minor"><a:schemeClr val="lt1"/></a:fontRef></p:style>',
        ) +
        shape(
          '<a:prstGeom prst="star5"><a:avLst/></a:prstGeom><a:gradFill><a:gsLst><a:gs pos="100000"><a:srgbClr val="000000"/></a:gs><a:gs pos="0"><a:srgbClr val="ABCDEF"/></a:gs></a:gsLst></a:gradFill><a:effectLst><a:outerShdw blurRad="1"/></a:effectLst>',
        ),
    );
    const [ellipse, styled, star] = shapes(slide);
    expect(ellipse?.placement).toMatchObject({
      rotation: 90,
      flipH: true,
      width: 200,
      height: 100,
    });
    expect(hex(ellipse?.fill)).toBe('00FF00');
    expect(ellipse?.stroke).toMatchObject({ width: 3 });
    expect(ellipse?.paths?.[0]?.commands.filter((command) => command.op === 'C')).toHaveLength(4);
    expect(hex(styled?.fill)).toBe('4472C4');
    expect(styled?.stroke?.width).toBe(1.5);
    expect(hex(styled?.stroke?.paint)).toBe('223962');
    expect(star?.paths).toBeNull();
    expect(hex(star?.fill)).toBe('ABCDEF');
    expect(slide.features).toMatchObject({ gradientFill: 1, shadow: 1, unsupportedShape: 1 });
  });

  it('flattens groups with their child offset and scale', async () => {
    const group = `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="2" name="G"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="${100 * EMU}" y="${100 * EMU}"/><a:ext cx="${200 * EMU}" cy="${200 * EMU}"/><a:chOff x="0" y="0"/><a:chExt cx="${100 * EMU}" cy="${100 * EMU}"/></a:xfrm></p:grpSpPr>${textBox('inside', { x: 50 * EMU, y: 25 * EMU })}</p:grpSp>`;
    const [inside] = shapes(await oneSlide(group));
    expect(inside?.placement.x).toBeCloseTo(200);
    expect(inside?.placement.y).toBeCloseTo(150);
    expect(inside?.placement.width).toBeCloseTo(400);
  });

  it('refuses groups nested past the limit', async () => {
    const open = `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="2" name="G"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="10" cy="10"/><a:chOff x="0" y="0"/><a:chExt cx="10" cy="10"/></a:xfrm></p:grpSpPr>`;
    const deck = await open_(`${open.repeat(40)}${'</p:grpSp>'.repeat(40)}`);
    expect(() => deck.readSlide(0)).toThrow(/nests groups of shapes too deeply/);
  });

  it('reads pictures with their crop, and counts what it cannot draw', async () => {
    const picture = (id: string, crop = '') =>
      `<p:pic><p:nvPicPr><p:cNvPr id="4" name="P"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${id}"/>${crop}<a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${100 * EMU}" cy="${50 * EMU}"/></a:xfrm><a:prstGeom prst="ellipse"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
    const emf = new Uint8Array(64);
    emf.set([1, 0, 0, 0]);
    emf[40] = 0x20;
    emf[41] = 0x45;
    const slide = await oneSlide(
      picture('rId5', '<a:srcRect l="10000" t="0" r="20000" b="50000"/>') +
        picture('rId6') +
        picture('rId7') +
        picture('rId8'),
      {
        rels: {
          rId5: ['image', '../media/image1.png'],
          rId6: ['image', '../media/image2.emf'],
          rId7: ['image', 'https://example.com/a.png', true],
          rId8: ['image', '../media/missing.png'],
        },
      },
      { parts: { 'ppt/media/image1.png': PNG, 'ppt/media/image2.emf': emf } },
    );
    const pictures = slide.items.filter((item): item is PictureItem => item.kind === 'picture');
    expect(pictures).toHaveLength(1);
    expect(pictures[0]?.image.format).toBe('png');
    expect(pictures[0]?.crop).toEqual({ left: 0.1, top: 0, right: 0.2, bottom: 0.5 });
    expect(pictures[0]?.clip).not.toBeNull();
    expect(slide.features).toMatchObject({ vectorPicture: 1, linkedPicture: 1, damagedPicture: 1 });
  });

  it('reads simple tables: grid, spans, cell fills and borders', async () => {
    const cell = (text: string, attrs = '', tcPr = '') =>
      `<a:tc${attrs}><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t>${text}</a:t></a:r></a:p></a:txBody><a:tcPr${tcPr ? `>${tcPr}</a:tcPr>` : '/>'}</a:tc>`;
    const table = `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="4" name="T"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${10 * EMU}" y="${20 * EMU}"/><a:ext cx="${300 * EMU}" cy="${60 * EMU}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1"/><a:tblGrid><a:gridCol w="${100 * EMU}"/><a:gridCol w="${200 * EMU}"/></a:tblGrid><a:tr h="${30 * EMU}">${cell('Wide', ' gridSpan="2"', '<a:solidFill><a:srgbClr val="FFEEDD"/></a:solidFill>')}${cell('', ' hMerge="1"')}</a:tr><a:tr h="${30 * EMU}">${cell('a', '', '<a:lnB w="25400"><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill></a:lnB>')}${cell('ü 😀')}</a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
    const slide = await oneSlide(table);
    const item = slide.items[0] as TableItem;
    expect(item.kind).toBe('table');
    expect(item.columns).toEqual([100, 200]);
    expect(item.rows.map((row) => row.cells.length)).toEqual([1, 2]);
    expect(item.rows[0]?.cells[0]).toMatchObject({ column: 0, columnSpan: 2 });
    expect(hex(item.rows[0]?.cells[0]?.fill)).toBe('FFEEDD');
    expect(item.rows[1]?.cells[0]?.borders.bottom?.width).toBe(2);
    expect(item.rows[1]?.cells[1]?.text.paragraphs[0]?.runs[0]?.text).toBe('ü 😀');
  });

  it('counts charts, SmartArt, embedded objects, media, equations, animations and transitions', async () => {
    const frame = (uri: string) =>
      `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="4" name="F"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="0" y="0"/><a:ext cx="10" cy="10"/></p:xfrm><a:graphic><a:graphicData uri="${uri}"/></a:graphic></p:graphicFrame>`;
    const video = `<p:pic><p:nvPicPr><p:cNvPr id="6" name="V"/><p:cNvPicPr/><p:nvPr><a:videoFile r:link="rId6"/></p:nvPr></p:nvPicPr><p:blipFill><a:blip r:embed="rId5"/></p:blipFill><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="10" cy="10"/></a:xfrm></p:spPr></p:pic>`;
    const equation = `<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice Requires="a14"><p:sp><p:txBody><a:p><a14:m>x</a14:m></a:p></p:txBody></p:sp></mc:Choice><mc:Fallback>${textBox('x²')}</mc:Fallback></mc:AlternateContent>`;
    const slide = await oneSlide(
      frame('http://schemas.openxmlformats.org/drawingml/2006/chart') +
        frame('http://schemas.openxmlformats.org/drawingml/2006/diagram') +
        frame('http://schemas.openxmlformats.org/presentationml/2006/ole') +
        video +
        equation,
      {
        rels: { rId5: ['image', '../media/poster.png'], rId6: ['video', '../media/movie.mp4'] },
        after:
          '<p:transition spd="slow"><p:fade/></p:transition><p:timing><p:tnLst><p:par><p:cTn id="1"><p:childTnLst><p:set><p:cBhvr><p:tgtEl><p:spTgt spid="4"/></p:tgtEl></p:cBhvr></p:set><p:set><p:cBhvr><p:tgtEl><p:spTgt spid="6"/></p:tgtEl></p:cBhvr></p:set></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>',
      },
      { parts: { 'ppt/media/poster.png': PNG, 'ppt/media/movie.mp4': new Uint8Array(100) } },
    );
    expect(slide.features).toEqual({
      chart: 1,
      smartArt: 1,
      embeddedObject: 1,
      video: 1,
      equation: 1,
      animation: 2,
      transition: 1,
    });
    // The video's poster frame and the equation's fallback are drawn.
    expect(slide.items.map((item) => item.kind)).toEqual(['picture', 'shape']);
  });

  it('reads backgrounds from the slide, else the master', async () => {
    const own = await oneSlide('', {
      background:
        '<p:bg><p:bgPr><a:solidFill><a:srgbClr val="102030"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>',
    });
    expect(own.background && 'paint' in own.background ? hex(own.background.paint) : null).toBe(
      '102030',
    );
    const inherited = await oneSlide('');
    expect(
      inherited.background && 'paint' in inherited.background
        ? hex(inherited.background.paint)
        : null,
    ).toBe('FFFFFF');
  });

  it('refuses a slide with more shapes than the limit', async () => {
    const deck = await open_(textBox('x').repeat(10_001));
    expect(() => deck.readSlide(0)).toThrow(/more than 10,000 shapes/);
  });
});

async function open_(shapesXml: string) {
  return open({ slides: [{ shapes: shapesXml }] });
}
