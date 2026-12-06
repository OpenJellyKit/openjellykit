/* eslint-disable toolbox/no-hardcoded-strings -- every string here is PDF syntax (dictionary keys, names, operators) or test data, not text anyone reads. */
/**
 * Builders for test PDFs and ICC profiles. Used by this engine's tests and by
 * the tests of tools built on it; never by shipping code.
 */
import {
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFString,
  StandardFonts,
  type PDFObject,
  type PDFPage,
  type PDFRef,
} from 'pdf-lib';

const encoder = new TextEncoder();

function u32(value: number): number[] {
  return [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
}

/** A minimal ICC profile whose only tag is its description, as version 2 (`desc`) or 4 (`mluc`). */
export function makeIccProfile(name: string, version: 2 | 4 = 2): Uint8Array {
  const header = new Uint8Array(128);
  header.set(encoder.encode('acsp'), 36);
  let tagData: number[];
  if (version === 2) {
    const ascii = [...name].map((c) => c.charCodeAt(0) & 255);
    tagData = [...encoder.encode('desc'), 0, 0, 0, 0, ...u32(ascii.length + 1), ...ascii, 0];
  } else {
    const utf16: number[] = [];
    for (const c of name) {
      const code = c.charCodeAt(0);
      utf16.push(code >> 8, code & 255);
    }
    tagData = [
      ...encoder.encode('mluc'),
      0,
      0,
      0,
      0,
      ...u32(1),
      ...u32(12),
      ...encoder.encode('enUS'),
      ...u32(utf16.length),
      ...u32(28),
      ...utf16,
    ];
  }
  const table = [...u32(1), ...encoder.encode('desc'), ...u32(144), ...u32(tagData.length)];
  return Uint8Array.from([...header, ...table, ...tagData]);
}

export type Fixture = { doc: PDFDocument; pages: PDFPage[] };

export async function makeDocument(pageCount = 1): Promise<Fixture> {
  const doc = await PDFDocument.create({ updateMetadata: false });
  const pages = Array.from({ length: pageCount }, () => doc.addPage([612, 792]));
  return { doc, pages };
}

export async function drawWithStandardFont(fixture: Fixture, pageIndex = 0): Promise<void> {
  const font = await fixture.doc.embedFont(StandardFonts.Helvetica);
  fixture.pages[pageIndex]?.drawText('Hello', { font, x: 50, y: 700 });
}

/** Adds a raw image XObject with the given dictionary entries to a page's resources. */
export function addImage(
  fixture: Fixture,
  pageIndex: number,
  name: string,
  entries: Record<string, unknown>,
  data: Uint8Array = new Uint8Array(4),
): void {
  const { context } = fixture.doc;
  const stream = context.stream(data, { Type: 'XObject', Subtype: 'Image', ...entries } as never);
  const ref = context.register(stream);
  fixture.pages[pageIndex]?.node.setXObject(PDFName.of(name), ref);
}

export async function save(fixture: Fixture): Promise<Uint8Array> {
  return fixture.doc.save({ useObjectStreams: false });
}

export function bytesOf(text: string): Uint8Array {
  return Uint8Array.from(text, (c) => c.charCodeAt(0) & 255);
}

function concat(parts: readonly Uint8Array[], totalLength: number): Uint8Array {
  const out = new Uint8Array(totalLength);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

export type ElementSpec = {
  type: string;
  alt?: string;
  actualText?: string;
  /** A marked-content reference on the element's page. */
  mcid?: number;
  /** 0-based page the element names with `/Pg`. */
  page?: number;
  kids?: ElementSpec[];
};

export type TaggedSpec = {
  pages?: number;
  /** Raw content stream per page; `/F1` is Helvetica and `/Im1` a 1×1 image on every page. */
  content?: string[];
  /** Sets `/MarkInfo << /Marked true >>`. Default true. */
  marked?: boolean;
  /** Elements under the structure tree root; leave out for no tree. Use [] for an empty tree. */
  elements?: ElementSpec[];
  roleMap?: Record<string, string>;
  lang?: string;
  title?: string;
  displayDocTitle?: boolean;
  /** `/Tabs` on every page. */
  tabs?: string;
  /** XMP packet stored as the catalog's `/Metadata`. */
  xmp?: string;
};

/** A PDF with the catalog entries, structure tree and content streams tagging depends on. */
export async function makeTagged(spec: TaggedSpec = {}): Promise<Fixture> {
  const fixture = await makeDocument(spec.pages ?? 1);
  const { doc, pages } = fixture;
  const { context } = doc;
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const image = context.register(
    context.stream(new Uint8Array([0]), {
      Type: 'XObject',
      Subtype: 'Image',
      Width: 1,
      Height: 1,
      BitsPerComponent: 8,
      ColorSpace: 'DeviceGray',
    } as never),
  );
  for (const [index, page] of pages.entries()) {
    page.node.setFontDictionary(PDFName.of('F1'), font.ref);
    page.node.setXObject(PDFName.of('Im1'), image);
    const text = spec.content?.[index];
    if (text !== undefined)
      page.node.set(PDFName.of('Contents'), context.register(context.stream(bytesOf(text))));
    if (spec.tabs) page.node.set(PDFName.of('Tabs'), PDFName.of(spec.tabs));
  }
  const catalog = doc.catalog;
  if (spec.marked ?? true) catalog.set(PDFName.of('MarkInfo'), context.obj({ Marked: true }));
  if (spec.lang !== undefined) catalog.set(PDFName.of('Lang'), PDFString.of(spec.lang));
  if (spec.title !== undefined) doc.setTitle(spec.title);
  if (spec.displayDocTitle !== undefined) {
    catalog.set(
      PDFName.of('ViewerPreferences'),
      context.obj({ DisplayDocTitle: spec.displayDocTitle }),
    );
  }
  if (spec.xmp !== undefined) {
    const stream = context.stream(new TextEncoder().encode(spec.xmp), {
      Type: 'Metadata',
      Subtype: 'XML',
    } as never);
    catalog.set(PDFName.of('Metadata'), context.register(stream));
  }
  if (spec.elements) {
    const build = (element: ElementSpec): PDFRef => {
      const dict = context.obj({ Type: 'StructElem', S: element.type });
      dict.set(PDFName.of('S'), PDFName.of(element.type));
      if (element.alt !== undefined) dict.set(PDFName.of('Alt'), PDFString.of(element.alt));
      if (element.actualText !== undefined) {
        dict.set(PDFName.of('ActualText'), PDFString.of(element.actualText));
      }
      const page = element.page === undefined ? undefined : pages[element.page];
      if (page) dict.set(PDFName.of('Pg'), page.ref);
      const kids: PDFObject[] = (element.kids ?? []).map(build);
      if (element.mcid !== undefined) kids.push(PDFNumber.of(element.mcid));
      if (kids.length === 1) dict.set(PDFName.of('K'), kids[0] as PDFObject);
      else if (kids.length > 1) dict.set(PDFName.of('K'), context.obj(kids));
      return context.register(dict);
    };
    const root = context.obj({ Type: 'StructTreeRoot' });
    root.set(PDFName.of('K'), context.obj(spec.elements.map(build)));
    root.set(PDFName.of('ParentTree'), context.obj({ Nums: [] }));
    if (spec.roleMap) {
      const map = context.obj({});
      for (const [from, to] of Object.entries(spec.roleMap))
        map.set(PDFName.of(from), PDFName.of(to));
      root.set(PDFName.of('RoleMap'), map);
    }
    catalog.set(PDFName.of('StructTreeRoot'), context.register(root));
  }
  return fixture;
}

/**
 * An encrypted PDF with a cross-reference stream whose catalog is plain but
 * whose /MarkInfo, /StructTreeRoot, /Metadata, /ViewerPreferences, /Outlines,
 * /Info and the page's /Resources and /Annots sit in an object stream holding
 * ciphertext: the objects exist, but cannot be read without the password.
 */
export function encryptedObjectStreamPdf(): Uint8Array {
  const hex = '00'.repeat(32);
  const cipher = Uint8Array.from({ length: 300 }, (_, i) => (i * 73 + 41) & 255);
  const plain: [number, string | { dict: string; data: Uint8Array }][] = [
    [
      1,
      '<< /Type /Catalog /Pages 2 0 R /MarkInfo 10 0 R /StructTreeRoot 11 0 R /Metadata 12 0 R /ViewerPreferences 13 0 R /Outlines 14 0 R >>',
    ],
    [2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>'],
    [
      3,
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Resources 16 0 R /Annots 17 0 R /Contents 5 0 R >>',
    ],
    [4, `<< /Filter /Standard /V 2 /R 3 /Length 128 /O <${hex}> /U <${hex}> /P -4 >>`],
    [5, { dict: '', data: cipher.slice(0, 40) }],
    [6, { dict: '/Type /ObjStm /N 8 /First 40 /Filter /FlateDecode', data: cipher }],
  ];
  const parts: Uint8Array[] = [bytesOf('%PDF-1.6\n%\xe2\xe3\xcf\xd3\n')];
  let offset = parts[0]?.length ?? 0;
  const offsets = new Map<number, number>();
  const push = (bytes: Uint8Array) => {
    parts.push(bytes);
    offset += bytes.length;
  };
  for (const [num, body] of plain) {
    offsets.set(num, offset);
    if (typeof body === 'string') {
      push(bytesOf(`${num} 0 obj\n${body}\nendobj\n`));
    } else {
      push(bytesOf(`${num} 0 obj\n<< ${body.dict} /Length ${body.data.length} >>\nstream\n`));
      push(body.data);
      push(bytesOf('\nendstream\nendobj\n'));
    }
  }
  const size = 18;
  const xrefAt = offset;
  offsets.set(7, xrefAt);
  const rows: number[] = [];
  for (let n = 0; n < size; n += 1) {
    const at = offsets.get(n);
    if (at !== undefined) {
      rows.push(1, (at >>> 24) & 255, (at >>> 16) & 255, (at >>> 8) & 255, at & 255, 0, 0);
    } else if (n >= 10) rows.push(2, 0, 0, 0, 6, 0, n - 10);
    else rows.push(0, 0, 0, 0, 0, 255, 255);
  }
  const data = Uint8Array.from(rows);
  push(
    bytesOf(
      `7 0 obj\n<< /Type /XRef /Size ${size} /W [1 4 2] /Root 1 0 R /Info 15 0 R /Encrypt 4 0 R /ID [<${hex}> <${hex}>] /Length ${data.length} >>\nstream\n`,
    ),
  );
  push(data);
  push(bytesOf(`\nendstream\nendobj\nstartxref\n${xrefAt}\n%%EOF\n`));
  return concat(parts, offset);
}

/** A PDF written from object bodies; object 1 is the catalog. */
export function rawPdf(objects: (string | Uint8Array)[], version = '1.7'): Uint8Array {
  const parts: Uint8Array[] = [bytesOf(`%PDF-${version}\n`)];
  let length = parts[0]?.length ?? 0;
  const offsets: number[] = [];
  const push = (part: Uint8Array) => {
    parts.push(part);
    length += part.length;
  };
  objects.forEach((body, index) => {
    offsets.push(length);
    push(bytesOf(`${index + 1} 0 obj\n`));
    push(typeof body === 'string' ? bytesOf(body) : body);
    push(bytesOf('\nendobj\n'));
  });
  const xref = length;
  let table = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) table += `${String(offset).padStart(10, '0')} 00000 n \n`;
  push(bytesOf(`${table}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n`));
  push(bytesOf(`startxref\n${xref}\n%%EOF\n`));
  return concat(parts, length);
}
