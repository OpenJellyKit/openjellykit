/**
 * Word documents written by hand for the tests (unit and browser): small,
 * exact, and able to hold what a hostile file would. Not used by the tool.
 */
import { strToU8, zipSync } from 'fflate';
import { code } from '@/lib/strings';

const MAIN = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const RELS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE_RELS = 'http://schemas.openxmlformats.org/package/2006/relationships';
export const REL_TYPE = {
  hyperlink: `${RELS}/hyperlink`,
  image: `${RELS}/image`,
  template: `${RELS}/attachedTemplate`,
  altChunk: `${RELS}/aFChunk`,
  settings: `${RELS}/settings`,
};

const xmlText = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Tabs and line breaks as references, which XML keeps in an attribute (literal ones become spaces). */
const xmlControls = (text: string) =>
  text.replace(/\t/g, '&#9;').replace(/\n/g, '&#10;').replace(/\r/g, '&#13;');

export const paragraph = (text: string) =>
  code`<w:p><w:r><w:t xml:space="preserve">${xmlText(text)}</w:t></w:r></w:p>`;

export const heading = (text: string) =>
  code`<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="40"/></w:rPr><w:t>${xmlText(text)}</w:t></w:r></w:p>`;

export const rightToLeft = (text: string) =>
  code`<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:rPr><w:rtl/></w:rPr><w:t>${xmlText(text)}</w:t></w:r></w:p>`;

export const hyperlink = (id: string, text: string) =>
  code`<w:p><w:hyperlink r:id="${id}"><w:r><w:t>${xmlText(text)}</w:t></w:r></w:hyperlink></w:p>`;

export const pageBreak = () => code`<w:p><w:r><w:br w:type="page"/></w:r></w:p>`;

export const picture = (id: string) =>
  code`<w:p><w:r><w:drawing><wp:inline><wp:extent cx="952500" cy="952500"/><wp:docPr id="1" name="Picture 1"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="1" name="remote.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}" r:link="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="952500" cy="952500"/></a:xfrm><a:prstGeom prst="rect"/></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;

export const altChunk = (id: string) => code`<w:altChunk r:id="${id}"/>`;

export const relationship = (id: string, type: string, target: string, external = false) =>
  code`<Relationship Id="${id}" Type="${type}" Target="${xmlControls(xmlText(target))}"${external ? ' TargetMode="External"' : ''}/>`;

export type DocxSpec = {
  body: string;
  /** Relationship elements of the main part. */
  rels?: string;
  /** More parts, by name. */
  parts?: Record<string, string | Uint8Array>;
  /** Replaces the main part's content type (to make other Office files). */
  mainType?: string;
};

export function docxParts(spec: DocxSpec): Record<string, Uint8Array> {
  const mainType =
    spec.mainType ??
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml';
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(
      code`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="htm" ContentType="text/html"/><Override PartName="/word/document.xml" ContentType="${mainType}"/></Types>`,
    ),
    '_rels/.rels': strToU8(
      code`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${PACKAGE_RELS}"><Relationship Id="rId1" Type="${RELS}/officeDocument" Target="word/document.xml"/></Relationships>`,
    ),
    'word/document.xml': strToU8(
      code`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="${MAIN}" xmlns:r="${RELS}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"><w:body>${spec.body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`,
    ),
    'word/_rels/document.xml.rels': strToU8(
      code`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${PACKAGE_RELS}">${spec.rels ?? ''}</Relationships>`,
    ),
  };
  for (const [name, content] of Object.entries(spec.parts ?? {})) {
    files[name] = typeof content === 'string' ? strToU8(content) : content;
  }
  return files;
}

export function makeDocx(spec: DocxSpec): Uint8Array {
  return zipSync(docxParts(spec));
}

/** The words and targets of the hostile document, supplied by each test. */
export type HostileText = {
  title: string;
  before: string;
  web: string;
  script: string;
  file: string;
  end: string;
  scriptTarget: string;
};

/** A document with what a hostile file holds: script links, a linked picture, a template. */
export function hostileDocx(text: HostileText): Uint8Array {
  return makeDocx({
    body: [
      heading(text.title),
      paragraph(text.before),
      hyperlink('rIdWeb', text.web),
      hyperlink('rIdScript', text.script),
      hyperlink('rIdFile', text.file),
      picture('rIdRemote'),
      altChunk('rIdChunk'),
      paragraph(text.end),
    ].join(''),
    rels: [
      relationship('rIdWeb', REL_TYPE.hyperlink, 'https://example.org/project?q=1', true),
      relationship('rIdScript', REL_TYPE.hyperlink, text.scriptTarget, true),
      relationship('rIdFile', REL_TYPE.hyperlink, 'file://server/share/secret.txt', true),
      relationship('rIdRemote', REL_TYPE.image, 'https://tracker.invalid/pixel.png', true),
      relationship('rIdChunk', REL_TYPE.altChunk, 'chunk.htm'),
      relationship('rIdSettings', REL_TYPE.settings, 'settings.xml'),
    ].join(''),
    parts: {
      'word/chunk.htm': code`<html><body><img src="https://tracker.invalid/chunk.png"></body></html>`,
      'word/settings.xml': code`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings xmlns:w="${MAIN}" xmlns:r="${RELS}"><w:attachedTemplate r:id="rIdTemplate"/></w:settings>`,
      'word/_rels/settings.xml.rels': code`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${PACKAGE_RELS}">${relationship('rIdTemplate', REL_TYPE.template, 'https://tracker.invalid/template.dotm', true)}</Relationships>`,
    },
  });
}

export type RestyleText = {
  /** Shown in the paragraph that uses the hostile style. */
  styled: string;
  /** The text of a link that jumps to the hostile bookmark. */
  jump: string;
  /** A family the page itself uses, which the document's embedded font claims. */
  pageFont: string;
};

/**
 * A document whose styles, theme, shapes, bookmarks and fonts try to reach
 * past its own pages: a style id and a theme colour that close their CSS rule
 * and open a global one, a font name that does the same, a shape fixed over
 * the whole window, a bookmark named like the tool's own address state, and
 * an embedded font named after the page's own.
 */
export function restyleDocx(text: RestyleText): Uint8Array {
  const evil = 'x{}*{display:none!important}a';
  return makeDocx({
    body: [
      code`<w:p><w:pPr><w:pStyle w:val="${xmlText(evil)}"/></w:pPr><w:r><w:t>${xmlText(text.styled)}</w:t></w:r></w:p>`,
      code`<w:p><w:pPr><w:pStyle w:val="font"/></w:pPr><w:bookmarkStart w:id="0" w:name="zoom=150"/><w:hyperlink w:anchor="zoom=150"><w:r><w:t>${xmlText(text.jump)}</w:t></w:r></w:hyperlink><w:bookmarkEnd w:id="0"/></w:p>`,
      code`<w:p><w:r><w:pict><v:rect style="position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:2147483647" fillcolor="#ff0000"/></w:pict></w:r></w:p>`,
    ].join(''),
    rels: [
      relationship('rIdStyles', `${RELS}/styles`, 'styles.xml'),
      relationship('rIdTheme', `${RELS}/theme`, 'theme/theme1.xml'),
      relationship('rIdFonts', `${RELS}/fontTable`, 'fontTable.xml'),
    ].join(''),
    parts: {
      'word/styles.xml': code`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="${MAIN}"><w:style w:type="paragraph" w:styleId="${xmlText(evil)}"><w:name w:val="Evil"/><w:rPr><w:color w:val="C00000"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="font"><w:name w:val="Font"/><w:rPr><w:rFonts w:ascii="Arial;}body{visibility:hidden}p{x:y" w:hAnsi="Arial;}body{visibility:hidden}p{x:y"/></w:rPr></w:style></w:styles>`,
      'word/theme/theme1.xml': code`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="T"><a:themeElements><a:clrScheme name="C"><a:dk1><a:srgbClr val="000000;}html{display:none}.y{"/></a:dk1></a:clrScheme></a:themeElements></a:theme>`,
      'word/fontTable.xml': code`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:fonts xmlns:w="${MAIN}" xmlns:r="${RELS}"><w:font w:name="${xmlText(text.pageFont)}"><w:embedRegular r:id="rIdFont" w:fontKey="{00000000-0000-0000-0000-000000000000}"/></w:font><w:font w:name="Own Font"><w:embedRegular r:id="rIdFont" w:fontKey="{00000000-0000-0000-0000-000000000000}"/></w:font></w:fonts>`,
      'word/_rels/fontTable.xml.rels': code`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${PACKAGE_RELS}">${relationship('rIdFont', `${RELS}/font`, 'fonts/font1.odttf')}</Relationships>`,
      'word/fonts/font1.odttf': new Uint8Array(64).fill(7),
    },
  });
}

/** The words of the document that points outside itself everywhere it can. */
export type OutsideText = { field: string; cached: string; links: string[]; end: string };

/** Link targets that are script or data however they are written. */
export const DISGUISED_TARGETS = [
  code`JaVaScRiPt:document.body.dataset.ran="yes"`,
  code` \tjava\nscript:document.body.dataset.ran="yes"`,
  code`jav\r\nas\tcript:document.body.dataset.ran="yes"`,
  code`DATA:text/html,<script>parent.document.body.dataset.ran="yes"</script>`,
  code`VbScRiPt:msgbox(1)`,
  code`data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>`,
];

const TRACKER = 'https://tracker.invalid';

/** An SVG picture with script and references to elsewhere, held inside the file. */
const HOSTILE_SVG = code`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="10" height="10" onload="parent.document.body.dataset.ran='yes'"><script>parent.document.body.dataset.ran='yes'</script><image href="${TRACKER}/svg-image.png" width="10" height="10"/><use xlink:href="${TRACKER}/sprite.svg#a"/><style>@import url(${TRACKER}/svg.css);</style></svg>`;

/**
 * A document that points outside itself in every place a .docx can: field
 * codes (HYPERLINK, INCLUDEPICTURE, INCLUDETEXT), an OLE object and its
 * picture, a VML picture, a linked style part, links written to hide their
 * scheme, an SVG picture carrying script, and a picture of absurd size.
 */
export function outsideDocx(text: OutsideText): Uint8Array {
  const field = (instruction: string, cached: string) =>
    code`<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve">${xmlText(instruction)}</w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>${xmlText(cached)}</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>`;
  const huge = code`<w:p><w:r><w:drawing><wp:inline><wp:extent cx="99999999999999" cy="-99999999999"/><wp:docPr id="2" name="Huge"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="2" name="huge.svg"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdSvg"/></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="99999999999999" cy="-99999999999"/></a:xfrm></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
  return makeDocx({
    body: [
      code`<w:p><w:fldSimple w:instr="${xmlText(`HYPERLINK "${TRACKER}/simple" \\o "tip"`)}"><w:r><w:t>${xmlText(text.field)}</w:t></w:r></w:fldSimple></w:p>`,
      field(code`HYPERLINK "javascript:document.body.dataset.ran='yes'"`, text.cached),
      field(`INCLUDEPICTURE "${TRACKER}/include.png" \\d`, text.cached),
      field(`INCLUDETEXT "${TRACKER}/include.docx"`, text.cached),
      ...text.links.map((words, index) => hyperlink(`rIdLink${index}`, words)),
      picture('rIdSvg'),
      huge,
      code`<w:p><w:r><w:pict><v:rect style="width:10pt;height:10pt"><v:imagedata r:id="rIdVml" o:title="x"/></v:rect></w:pict></w:r></w:p>`,
      code`<w:p><w:r><w:object><v:shape style="width:10pt;height:10pt"><v:imagedata r:id="rIdOlePicture"/></v:shape><o:OLEObject Type="Link" ProgID="Package" r:id="rIdOle" UpdateMode="Always"/></w:object></w:r></w:p>`,
      paragraph(text.end),
    ].join(''),
    rels: [
      ...DISGUISED_TARGETS.map((target, index) =>
        relationship(`rIdLink${index}`, REL_TYPE.hyperlink, target, true),
      ),
      relationship('rIdSvg', REL_TYPE.image, 'media/evil.svg'),
      relationship('rIdVml', REL_TYPE.image, `${TRACKER}/vml.png`, true),
      relationship('rIdOlePicture', REL_TYPE.image, `${TRACKER}/ole.emf`, true),
      relationship('rIdOle', `${RELS}/oleObject`, `${TRACKER}/object.bin`, true),
      relationship('rIdStyles', `${RELS}/styles`, `${TRACKER}/styles.xml`, true),
    ].join(''),
    parts: {
      '[Content_Types].xml': code`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="svg" ContentType="image/svg+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
      'word/media/evil.svg': HOSTILE_SVG,
    },
  });
}

/** A two-page document from paragraphs, the right-to-left ones marked as such. */
export function scriptsDocx(lines: { text: string; rtl?: boolean }[], second: string): Uint8Array {
  return makeDocx({
    body: [
      ...lines.map((line) => (line.rtl ? rightToLeft(line.text) : paragraph(line.text))),
      pageBreak(),
      paragraph(second),
    ].join(''),
  });
}

function u32(bytes: Uint8Array, at: number): number {
  return (
    ((bytes[at] ?? 0) |
      ((bytes[at + 1] ?? 0) << 8) |
      ((bytes[at + 2] ?? 0) << 16) |
      ((bytes[at + 3] ?? 0) << 24)) >>>
    0
  );
}

function setU32(bytes: Uint8Array, at: number, value: number): void {
  bytes[at] = value & 0xff;
  bytes[at + 1] = (value >>> 8) & 0xff;
  bytes[at + 2] = (value >>> 16) & 0xff;
  bytes[at + 3] = (value >>> 24) & 0xff;
}

/** Rewrites an entry's central directory record: the lies a zip bomb tells. */
export function patchCentral(
  zip: Uint8Array,
  entryName: string,
  patch: { size?: number; flags?: number },
): Uint8Array {
  const bytes = zip.slice();
  let end = bytes.length - 22;
  while (end > 0 && u32(bytes, end) !== 0x06054b50) end -= 1;
  const count = (bytes[end + 10] ?? 0) | ((bytes[end + 11] ?? 0) << 8);
  let at = u32(bytes, end + 16);
  for (let index = 0; index < count; index += 1) {
    const nameLength = (bytes[at + 28] ?? 0) | ((bytes[at + 29] ?? 0) << 8);
    const extra = (bytes[at + 30] ?? 0) | ((bytes[at + 31] ?? 0) << 8);
    const comment = (bytes[at + 32] ?? 0) | ((bytes[at + 33] ?? 0) << 8);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    if (name === entryName) {
      if (patch.size !== undefined) setU32(bytes, at + 24, patch.size);
      if (patch.flags !== undefined) {
        bytes[at + 8] = patch.flags & 0xff;
        bytes[at + 9] = (patch.flags >>> 8) & 0xff;
      }
      return bytes;
    }
    at += 46 + nameLength + extra + comment;
  }
  throw new Error(`no entry ${entryName}`);
}
