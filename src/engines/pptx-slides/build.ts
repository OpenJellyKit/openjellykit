/* eslint-disable toolbox/no-hardcoded-strings -- the XML of a minimal presentation package, not text anyone reads. */
/**
 * Writes a small .pptx from hand-written slide XML: the package, a theme, a
 * master with title and body placeholders and text styles, and one layout
 * whose placeholders carry no position of their own (so the slide's resolve
 * through layout to master). For tests and for samples built in code.
 */
import { code } from '@/lib/strings';

export type SlideSpec = {
  /** The children of the slide's `p:spTree`, after its group properties. */
  shapes: string;
  /** Extra children of `p:sld` after `p:cSld` (`p:clrMapOvr`, `p:transition`, `p:timing`). */
  after?: string;
  /** Extra children of `p:cSld` before `p:spTree` (a `p:bg`). */
  background?: string;
  hidden?: boolean;
  /** Relationships beyond the layout: `{ rId5: ['image', '../media/a.png'] }`. */
  rels?: Record<string, readonly [type: string, target: string, external?: boolean]>;
  /** Speaker notes, one string per paragraph. */
  notes?: string[];
};

export type DeckSpec = {
  /** Slide size in EMU (12700 per point). Default 16:9, 12192000 × 6858000. */
  width?: number;
  height?: number;
  slides: SlideSpec[];
  /** Further parts, or replacements for the defaults, by part name. */
  parts?: Record<string, string | Uint8Array>;
  title?: string;
  /** Children of the master's `p:spTree` beyond its placeholders. */
  masterShapes?: string;
  /** Extra children of `p:presentation`'s `p:defaultTextStyle`, or other presentation additions. */
  presentationExtra?: string;
};

const NS =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';
const DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function rels(
  entries: readonly (readonly [id: string, type: string, target: string, external?: boolean])[],
): string {
  const body = entries
    .map(
      ([id, type, target, external]) =>
        `<Relationship Id="${id}" Type="${type.startsWith('http') ? type : `${REL}/${type}`}" Target="${escapeXml(target)}"${external ? ' TargetMode="External"' : ''}/>`,
    )
    .join('');
  return code`${DECL}<Relationships xmlns="${PKG_REL}">${body}</Relationships>`;
}

const THEME = code`${DECL}<a:theme ${NS} name="Plain"><a:themeElements><a:clrScheme name="Plain"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="1F2937"/></a:dk2><a:lt2><a:srgbClr val="E7E6E6"/></a:lt2><a:accent1><a:srgbClr val="4472C4"/></a:accent1><a:accent2><a:srgbClr val="ED7D31"/></a:accent2><a:accent3><a:srgbClr val="A5A5A5"/></a:accent3><a:accent4><a:srgbClr val="FFC000"/></a:accent4><a:accent5><a:srgbClr val="5B9BD5"/></a:accent5><a:accent6><a:srgbClr val="70AD47"/></a:accent6><a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme><a:fontScheme name="Plain"><a:majorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Plain"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:gradFill><a:gsLst><a:gs pos="0"><a:schemeClr val="phClr"><a:tint val="50000"/></a:schemeClr></a:gs><a:gs pos="100000"><a:schemeClr val="phClr"/></a:gs></a:gsLst><a:lin ang="5400000" scaled="0"/></a:gradFill><a:solidFill><a:schemeClr val="phClr"><a:shade val="80000"/></a:schemeClr></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="25400"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"><a:tint val="95000"/></a:schemeClr></a:solidFill><a:solidFill><a:schemeClr val="phClr"><a:shade val="90000"/></a:schemeClr></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;

function placeholder(id: number, name: string, ph: string, xfrm: string, body = ''): string {
  return code`<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr>${ph}</p:nvPr></p:nvSpPr><p:spPr>${xfrm}</p:spPr><p:txBody><a:bodyPr${body}/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></p:txBody></p:sp>`;
}

function xfrm(x: number, y: number, cx: number, cy: number): string {
  return code`<a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>`;
}

const TREE_START = code`<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>`;

const LEVEL = (level: number, size: number, marL: number, bullet: string) =>
  code`<a:lvl${level}pPr marL="${marL}" indent="-${Math.min(marL, 342900)}" algn="l"><a:lnSpc><a:spcPct val="90000"/></a:lnSpc><a:spcBef><a:spcPts val="1000"/></a:spcBef><a:buFont typeface="Arial"/><a:buChar char="${bullet}"/><a:defRPr sz="${size}"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill></a:defRPr></a:lvl${level}pPr>`;

function master(width: number, height: number, extra: string): string {
  const margin = Math.round(width * 0.0625);
  const titleBox = xfrm(
    margin,
    Math.round(height * 0.05),
    width - 2 * margin,
    Math.round(height * 0.18),
  );
  const bodyBox = xfrm(
    margin,
    Math.round(height * 0.27),
    width - 2 * margin,
    Math.round(height * 0.62),
  );
  const styles = code`<p:txStyles><p:titleStyle><a:lvl1pPr algn="l"><a:lnSpc><a:spcPct val="90000"/></a:lnSpc><a:buNone/><a:defRPr sz="4000" b="0"><a:solidFill><a:schemeClr val="tx2"/></a:solidFill></a:defRPr></a:lvl1pPr></p:titleStyle><p:bodyStyle>${LEVEL(1, 2400, 228600, '•')}${LEVEL(2, 2000, 685800, '–')}${LEVEL(3, 1800, 1143000, '•')}</p:bodyStyle><p:otherStyle><a:lvl1pPr><a:defRPr sz="1800"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill></a:defRPr></a:lvl1pPr></p:otherStyle></p:txStyles>`;
  return code`${DECL}<p:sldMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${TREE_START}${placeholder(2, 'Title', '<p:ph type="title"/>', titleBox, ' anchor="b"')}${placeholder(3, 'Body', '<p:ph type="body" idx="1"/>', bodyBox)}${extra}</p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>${styles}</p:sldMaster>`;
}

const LAYOUT = code`${DECL}<p:sldLayout ${NS} type="obj"><p:cSld name="Title and Content"><p:spTree>${TREE_START}${placeholder(2, 'Title', '<p:ph type="title"/>', '')}${placeholder(3, 'Content', '<p:ph idx="1"/>', '')}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;

function notesPart(paragraphs: readonly string[]): string {
  const body = paragraphs
    .map((text) => code`<a:p><a:r><a:rPr lang="en-US"/><a:t>${escapeXml(text)}</a:t></a:r></a:p>`)
    .join('');
  return code`${DECL}<p:notes ${NS}><p:cSld><p:spTree>${TREE_START}<p:sp><p:nvSpPr><p:cNvPr id="2" name="Notes"/><p:cNvSpPr/><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>${body}</p:txBody></p:sp></p:spTree></p:cSld></p:notes>`;
}

/** The parts of a .pptx, by name, before zipping. */
export function deckParts(spec: DeckSpec): Record<string, string | Uint8Array> {
  const width = spec.width ?? 12_192_000;
  const height = spec.height ?? 6_858_000;
  const parts: Record<string, string | Uint8Array> = Object.create(null) as Record<
    string,
    string | Uint8Array
  >;
  const slideOverrides = spec.slides
    .map(
      (_, index) =>
        code`<Override PartName="/ppt/slides/slide${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`,
    )
    .join('');
  parts['[Content_Types].xml'] =
    code`${DECL}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>${slideOverrides}</Types>`;
  parts['_rels/.rels'] = rels([
    ['rId1', 'officeDocument', 'ppt/presentation.xml'],
    ['rId2', `${PKG_REL}/metadata/core-properties`, 'docProps/core.xml'],
  ]);
  parts['docProps/core.xml'] =
    code`${DECL}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${escapeXml(spec.title ?? '')}</dc:title></cp:coreProperties>`;
  const slideIds = spec.slides
    .map((_, index) => code`<p:sldId id="${256 + index}" r:id="rId${index + 10}"/>`)
    .join('');
  parts['ppt/presentation.xml'] =
    code`${DECL}<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${slideIds}</p:sldIdLst><p:sldSz cx="${width}" cy="${height}"/><p:notesSz cx="6858000" cy="9144000"/>${spec.presentationExtra ?? ''}<p:defaultTextStyle><a:lvl1pPr><a:defRPr sz="1800"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill></a:defRPr></a:lvl1pPr></p:defaultTextStyle></p:presentation>`;
  parts['ppt/_rels/presentation.xml.rels'] = rels([
    ['rId1', 'slideMaster', 'slideMasters/slideMaster1.xml'],
    ['rId2', 'theme', 'theme/theme1.xml'],
    ...spec.slides.map(
      (_, index) => [`rId${index + 10}`, 'slide', `slides/slide${index + 1}.xml`] as const,
    ),
  ]);
  parts['ppt/theme/theme1.xml'] = THEME;
  parts['ppt/slideMasters/slideMaster1.xml'] = master(width, height, spec.masterShapes ?? '');
  parts['ppt/slideMasters/_rels/slideMaster1.xml.rels'] = rels([
    ['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'],
    ['rId2', 'theme', '../theme/theme1.xml'],
  ]);
  parts['ppt/slideLayouts/slideLayout1.xml'] = LAYOUT;
  parts['ppt/slideLayouts/_rels/slideLayout1.xml.rels'] = rels([
    ['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml'],
  ]);
  spec.slides.forEach((slide, index) => {
    const number = index + 1;
    parts[`ppt/slides/slide${number}.xml`] =
      code`${DECL}<p:sld ${NS}${slide.hidden ? ' show="0"' : ''}><p:cSld>${slide.background ?? ''}<p:spTree>${TREE_START}${slide.shapes}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>${slide.after ?? ''}</p:sld>`;
    const entries: [string, string, string, boolean?][] = [
      ['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'],
    ];
    for (const [id, [type, target, external]] of Object.entries(slide.rels ?? {}))
      entries.push([id, type, target, external]);
    if (slide.notes) {
      entries.push(['rIdNotes', 'notesSlide', `../notesSlides/notesSlide${number}.xml`]);
      parts[`ppt/notesSlides/notesSlide${number}.xml`] = notesPart(slide.notes);
    }
    parts[`ppt/slides/_rels/slide${number}.xml.rels`] = rels(entries);
  });
  for (const [name, value] of Object.entries(spec.parts ?? {})) parts[name] = value;
  return parts;
}

/** A .pptx file from a spec, zipped with fflate. */
export async function buildPptx(spec: DeckSpec): Promise<Uint8Array> {
  const { zipSync, strToU8 } = await import('fflate');
  const files: Record<string, Uint8Array> = {};
  for (const [name, value] of Object.entries(deckParts(spec))) {
    files[name] = typeof value === 'string' ? strToU8(value) : value;
  }
  return zipSync(files, { level: 6 });
}

/** Escapes text for use inside slide XML. */
export { escapeXml };
