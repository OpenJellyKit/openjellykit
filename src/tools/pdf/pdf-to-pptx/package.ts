/**
 * Writes a presentation package (.pptx) whose slides each hold one picture. Every part is
 * written here: content types, relationships, the presentation, a theme, one slide master with
 * one blank layout, the slides, and the document properties. Names inside the package are fixed
 * (`ppt/media/page3.jpg`); nothing from the PDF or its file name becomes a part name, and every
 * piece of text that goes into XML is cleaned and escaped first.
 */
import { code } from '@/lib/strings';
import { PICTURE_TYPES, type Placement, type PictureFormat, type SlideSize } from './logic';

export type DeckSlide = {
  picture: Uint8Array;
  format: PictureFormat;
  placement: Placement;
  /** Alternative text read out by screen readers: "Page 3 of report.pdf". */
  alt: string;
  /** The picture's name in the selection pane. */
  name: string;
};

export type DeckSpec = {
  slide: SlideSize;
  slides: readonly DeckSlide[];
  /** The document title in the file's properties. */
  title: string;
  created: Date;
};

const DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const NS_P = 'http://schemas.openxmlformats.org/presentationml/2006/main';
const NS_PKG_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';
const NAMESPACES = code`xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}"`;

const CT = 'application/vnd.openxmlformats-officedocument.presentationml';
const CONTENT_TYPE = {
  presentation: `${CT}.presentation.main+xml`,
  master: `${CT}.slideMaster+xml`,
  layout: `${CT}.slideLayout+xml`,
  slide: `${CT}.slide+xml`,
  presProps: `${CT}.presProps+xml`,
  viewProps: `${CT}.viewProps+xml`,
  tableStyles: `${CT}.tableStyles+xml`,
  theme: 'application/vnd.openxmlformats-officedocument.theme+xml',
  core: 'application/vnd.openxmlformats-package.core-properties+xml',
  app: 'application/vnd.openxmlformats-officedocument.extended-properties+xml',
} as const;

/** Ids from 2^31 up name masters and layouts; slide ids start at 256. */
const MASTER_ID = 2_147_483_648;
const LAYOUT_ID = 2_147_483_649;
const FIRST_SLIDE_ID = 256;
/** Relationship ids of the presentation part; slides follow from FIRST_SLIDE_REL. */
const FIRST_SLIDE_REL = 6;

/**
 * Text made safe for XML 1.0: characters XML cannot hold (control characters, unpaired
 * surrogates, U+FFFE and U+FFFF) are dropped, then markup characters are escaped. Tabs and line
 * breaks are written as character references so attribute values keep them.
 */
export function xmlText(text: string): string {
  let clean = '';
  for (const character of text) {
    const point = character.codePointAt(0) ?? 0;
    const allowed =
      point === 0x9 ||
      point === 0xa ||
      point === 0xd ||
      (point >= 0x20 && point <= 0xd7ff) ||
      (point >= 0xe000 && point <= 0xfffd) ||
      point >= 0x10000;
    if (allowed) clean += character;
  }
  return clean
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    .replace(/\t/g, '&#9;')
    .replace(/\n/g, '&#10;')
    .replace(/\r/g, '&#13;');
}

type Rel = readonly [id: string, type: string, target: string];

function relationships(entries: readonly Rel[]): string {
  const body = entries
    .map(
      ([id, type, target]) =>
        code`<Relationship Id="${id}" Type="${type.startsWith('http') ? type : `${NS_R}/${type}`}" Target="${target}"/>`,
    )
    .join('');
  return code`${DECL}<Relationships xmlns="${NS_PKG_REL}">${body}</Relationships>`;
}

/** The empty group every shape tree starts with. */
const TREE_ROOT = code`<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>`;

const COLOR_MAP = code`bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"`;

function srgb(hex: string): string {
  return code`<a:srgbClr val="${hex}"/>`;
}

function solid(color: string): string {
  return code`<a:solidFill>${color}</a:solidFill>`;
}

const PLACEHOLDER_COLOR = code`<a:schemeClr val="phClr"/>`;

function theme(): string {
  const colors = [
    ['dk1', code`<a:sysClr val="windowText" lastClr="000000"/>`],
    ['lt1', code`<a:sysClr val="window" lastClr="FFFFFF"/>`],
    ['dk2', srgb('243447')],
    ['lt2', srgb('EEF1F4')],
    ['accent1', srgb('2F6F8F')],
    ['accent2', srgb('C2593A')],
    ['accent3', srgb('6C8A3B')],
    ['accent4', srgb('B88A1E')],
    ['accent5', srgb('5B5F97')],
    ['accent6', srgb('3E8E7E')],
    ['hlink', srgb('1D5FA8')],
    ['folHlink', srgb('7A4C8F')],
  ]
    .map(([name, color]) => code`<a:${name}>${color}</a:${name}>`)
    .join('');
  const font = code`<a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/>`;
  const fill = solid(PLACEHOLDER_COLOR);
  const line = (width: number) =>
    code`<a:ln w="${width}" cap="flat" cmpd="sng" algn="ctr">${fill}<a:prstDash val="solid"/></a:ln>`;
  const effect = code`<a:effectStyle><a:effectLst/></a:effectStyle>`;
  return code`${DECL}<a:theme xmlns:a="${NS_A}" name="Pages"><a:themeElements><a:clrScheme name="Pages">${colors}</a:clrScheme><a:fontScheme name="Pages"><a:majorFont>${font}</a:majorFont><a:minorFont>${font}</a:minorFont></a:fontScheme><a:fmtScheme name="Pages"><a:fillStyleLst>${fill}${fill}${fill}</a:fillStyleLst><a:lnStyleLst>${line(6350)}${line(12700)}${line(19050)}</a:lnStyleLst><a:effectStyleLst>${effect}${effect}${effect}</a:effectStyleLst><a:bgFillStyleLst>${fill}${fill}${fill}</a:bgFillStyleLst></a:fmtScheme></a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>`;
}

function master(): string {
  const level = (size: number) => code`<a:lvl1pPr><a:defRPr sz="${size}"/></a:lvl1pPr>`;
  return code`${DECL}<p:sldMaster ${NAMESPACES}><p:cSld><p:bg><p:bgPr>${solid(srgb('FFFFFF'))}<a:effectLst/></p:bgPr></p:bg><p:spTree>${TREE_ROOT}</p:spTree></p:cSld><p:clrMap ${COLOR_MAP}/><p:sldLayoutIdLst><p:sldLayoutId id="${LAYOUT_ID}" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle>${level(3200)}</p:titleStyle><p:bodyStyle>${level(1800)}</p:bodyStyle><p:otherStyle>${level(1800)}</p:otherStyle></p:txStyles></p:sldMaster>`;
}

function layout(): string {
  return code`${DECL}<p:sldLayout ${NAMESPACES} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>${TREE_ROOT}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;
}

function slidePart(slide: DeckSlide): string {
  const { x, y, cx, cy } = slide.placement;
  const picture = code`<p:pic><p:nvPicPr><p:cNvPr id="2" name="${xmlText(slide.name)}" descr="${xmlText(slide.alt)}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
  return code`${DECL}<p:sld ${NAMESPACES}><p:cSld><p:spTree>${TREE_ROOT}${picture}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
}

/** W3C date-time to the second, in UTC, as the document properties expect. */
function w3cDate(date: Date): string {
  const time = Number.isFinite(date.getTime()) ? date : new Date(0);
  return `${time.toISOString().slice(0, 19)}Z`;
}

type PartList = [name: string, value: string | Uint8Array][];

const MEDIA = (index: number, format: PictureFormat) =>
  `media/page${index + 1}.${PICTURE_TYPES[format].extension}`;

/** The parts that do not depend on the slide size: written before the first slide. */
function headParts(count: number, title: string, created: Date): PartList {
  const slideOverrides = Array.from(
    { length: count },
    (_, index) =>
      code`<Override PartName="/ppt/slides/slide${index + 1}.xml" ContentType="${CONTENT_TYPE.slide}"/>`,
  ).join('');
  const override = (name: string, type: string) =>
    code`<Override PartName="${name}" ContentType="${type}"/>`;
  const date = w3cDate(created);
  return [
    [
      code`[Content_Types].xml`,
      code`${DECL}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="png" ContentType="image/png"/>${override('/ppt/presentation.xml', CONTENT_TYPE.presentation)}${override('/ppt/slideMasters/slideMaster1.xml', CONTENT_TYPE.master)}${override('/ppt/slideLayouts/slideLayout1.xml', CONTENT_TYPE.layout)}${slideOverrides}${override('/ppt/theme/theme1.xml', CONTENT_TYPE.theme)}${override('/ppt/presProps.xml', CONTENT_TYPE.presProps)}${override('/ppt/viewProps.xml', CONTENT_TYPE.viewProps)}${override('/ppt/tableStyles.xml', CONTENT_TYPE.tableStyles)}${override('/docProps/core.xml', CONTENT_TYPE.core)}${override('/docProps/app.xml', CONTENT_TYPE.app)}</Types>`,
    ],
    [
      '_rels/.rels',
      relationships([
        ['rId1', 'officeDocument', 'ppt/presentation.xml'],
        ['rId2', `${NS_PKG_REL}/metadata/core-properties`, 'docProps/core.xml'],
        ['rId3', 'extended-properties', 'docProps/app.xml'],
      ]),
    ],
    [
      'docProps/core.xml',
      code`${DECL}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xmlText(title)}</dc:title><dcterms:created xsi:type="dcterms:W3CDTF">${date}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${date}</dcterms:modified></cp:coreProperties>`,
    ],
    [
      'docProps/app.xml',
      code`${DECL}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><TotalTime>0</TotalTime><Words>0</Words><PresentationFormat>Custom</PresentationFormat><Paragraphs>0</Paragraphs><Slides>${count}</Slides><Notes>0</Notes><HiddenSlides>0</HiddenSlides><MMClips>0</MMClips><ScaleCrop>false</ScaleCrop><LinksUpToDate>false</LinksUpToDate><SharedDoc>false</SharedDoc><HyperlinksChanged>false</HyperlinksChanged></Properties>`,
    ],
    ['ppt/presProps.xml', code`${DECL}<p:presentationPr ${NAMESPACES}/>`],
    ['ppt/viewProps.xml', code`${DECL}<p:viewPr ${NAMESPACES}/>`],
    [
      'ppt/tableStyles.xml',
      code`${DECL}<a:tblStyleLst xmlns:a="${NS_A}" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>`,
    ],
    ['ppt/theme/theme1.xml', theme()],
    ['ppt/slideMasters/slideMaster1.xml', master()],
    [
      'ppt/slideMasters/_rels/slideMaster1.xml.rels',
      relationships([
        ['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'],
        ['rId2', 'theme', '../theme/theme1.xml'],
      ]),
    ],
    ['ppt/slideLayouts/slideLayout1.xml', layout()],
    [
      'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
      relationships([['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml']]),
    ],
  ];
}

/** One slide's parts: the slide, its relationships and its picture. */
function slideParts(slide: DeckSlide, index: number): PartList {
  const number = index + 1;
  return [
    [`ppt/slides/slide${number}.xml`, slidePart(slide)],
    [
      `ppt/slides/_rels/slide${number}.xml.rels`,
      relationships([
        ['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'],
        ['rId2', 'image', `../${MEDIA(index, slide.format)}`],
      ]),
    ],
    [`ppt/${MEDIA(index, slide.format)}`, slide.picture],
  ];
}

/** The presentation itself, written last because its size comes from the first page drawn. */
function tailParts(count: number, size: SlideSize): PartList {
  const slideIds = Array.from(
    { length: count },
    (_, index) =>
      code`<p:sldId id="${FIRST_SLIDE_ID + index}" r:id="rId${FIRST_SLIDE_REL + index}"/>`,
  ).join('');
  return [
    [
      'ppt/presentation.xml',
      code`${DECL}<p:presentation ${NAMESPACES} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="${MASTER_ID}" r:id="rId1"/></p:sldMasterIdLst>${count > 0 ? code`<p:sldIdLst>${slideIds}</p:sldIdLst>` : ''}<p:sldSz cx="${size.cx}" cy="${size.cy}"/><p:notesSz cx="6858000" cy="9144000"/><p:defaultTextStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:defaultTextStyle></p:presentation>`,
    ],
    [
      'ppt/_rels/presentation.xml.rels',
      relationships([
        ['rId1', 'slideMaster', 'slideMasters/slideMaster1.xml'],
        ['rId2', 'theme', 'theme/theme1.xml'],
        ['rId3', 'presProps', 'presProps.xml'],
        ['rId4', 'viewProps', 'viewProps.xml'],
        ['rId5', 'tableStyles', 'tableStyles.xml'],
        ...Array.from(
          { length: count },
          (_, index) =>
            [`rId${FIRST_SLIDE_REL + index}`, 'slide', `slides/slide${index + 1}.xml`] as const,
        ),
      ]),
    ],
  ];
}

/** The parts of the package by name, in the order they are written. */
export function deckParts(spec: DeckSpec): Map<string, string | Uint8Array> {
  const { slides } = spec;
  return new Map([
    ...headParts(slides.length, spec.title, spec.created),
    ...slides.flatMap((slide, index) => slideParts(slide, index)),
    ...tailParts(slides.length, spec.slide),
  ]);
}

const PPTX_TYPE = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

export type DeckWriter = {
  /** Adds the next slide. Its picture goes into the file now; the caller need not keep it. */
  add(slide: DeckSlide): void;
  /** Writes the presentation at the slide size and returns the finished file. */
  finish(size: SlideSize): Blob;
};

/**
 * Starts a presentation of `count` slides, written entry by entry so that a long deck's pictures
 * are held once, in the file being built, and never all at once a second time. Each entry is
 * zipped on its own by fflate and its local record kept; the central directory is assembled at
 * the end. Pictures are stored as they are (they are compressed already); XML is deflated. Every
 * entry carries its sizes in its own header, the plainest form of zip.
 */
export async function openDeck(options: {
  count: number;
  title: string;
  created: Date;
}): Promise<DeckWriter> {
  const { zipSync, strToU8 } = await import('fflate');
  const { count } = options;
  const created = Number.isFinite(options.created.getTime()) ? options.created : new Date(0);
  // Zip dates start in 1980.
  const mtime = created.getFullYear() < 1980 ? new Date(1980, 0, 1) : created;
  const records: Blob[] = [];
  const directory: Uint8Array[] = [];
  let offset = 0;
  let added = 0;

  const write = ([name, value]: PartList[number]) => {
    const data = typeof value === 'string' ? strToU8(value) : value;
    const one = zipSync({ [name]: [data, { level: typeof value === 'string' ? 6 : 0, mtime }] });
    const view = new DataView(one.buffer, one.byteOffset, one.byteLength);
    // One entry and no comment: the end record is the last 22 bytes.
    const end = one.byteLength - 22;
    if (view.getUint32(end, true) !== 0x06054b50) throw new Error('unexpected zip layout');
    const size = view.getUint32(end + 12, true);
    const start = view.getUint32(end + 16, true);
    const central = one.slice(start, start + size);
    // The entry's local record now sits at `offset` in the whole file.
    new DataView(central.buffer).setUint32(42, offset, true);
    records.push(new Blob([one.subarray(0, start)]));
    directory.push(central);
    offset += start;
  };

  headParts(count, options.title, created).forEach(write);
  return {
    add(slide) {
      if (added >= count) throw new Error('more slides than the deck was opened for');
      slideParts(slide, added).forEach(write);
      added += 1;
    },
    finish(size) {
      if (added !== count) throw new Error('fewer slides than the deck was opened for');
      tailParts(count, size).forEach(write);
      const length = directory.reduce((sum, entry) => sum + entry.byteLength, 0);
      const end = new Uint8Array(22);
      const view = new DataView(end.buffer);
      view.setUint32(0, 0x06054b50, true);
      view.setUint16(8, directory.length, true);
      view.setUint16(10, directory.length, true);
      view.setUint32(12, length, true);
      view.setUint32(16, offset, true);
      return new Blob([...records, ...directory, end] as BlobPart[], { type: PPTX_TYPE });
    },
  };
}

/** The whole presentation at once, for slides already in hand. */
export async function writeDeck(spec: DeckSpec): Promise<Uint8Array> {
  const deck = await openDeck({
    count: spec.slides.length,
    title: spec.title,
    created: spec.created,
  });
  for (const slide of spec.slides) deck.add(slide);
  return new Uint8Array(await deck.finish(spec.slide).arrayBuffer());
}
