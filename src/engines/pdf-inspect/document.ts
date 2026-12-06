/* eslint-disable toolbox/no-hardcoded-strings -- every string here is PDF syntax (dictionary keys, names, operators) or test data, not text anyone reads. */
/**
 * Facts read from a PDF's object graph with pdf-lib: the catalog, the pages
 * and every resource the pages reach (fonts, images, color spaces, forms,
 * patterns, annotation appearances). Content streams are not parsed, so
 * inline images and the operators that use a color space are not seen.
 */
import type * as PdfLib from 'pdf-lib';
import { pageGeometry } from '@/engines/pdf-geometry';
import { iccProfileName } from './icc';

type Lib = typeof PdfLib;
type PDFObject = PdfLib.PDFObject;
type PDFDict = PdfLib.PDFDict;

export type ColorSpaceFact = {
  /** `DeviceRGB`, `DeviceCMYK`, `DeviceGray`, `ICCBased`, `Indexed`, `Separation`, `DeviceN`, `Lab`, `CalRGB`, `CalGray`, `Pattern`, or the unknown name found. */
  family: string;
  /** Color components per sample; null when it cannot be known (Pattern, unknown). */
  components: number | null;
  /** Indexed: the base space. ICCBased, Separation, DeviceN: the alternate space. */
  base: ColorSpaceFact | null;
  /** ICCBased: the profile's own name, when it can be read. */
  profile: string | null;
  /** Indexed: entries in the palette. */
  colors: number | null;
  /** Separation and DeviceN: the colorant (ink) names. */
  colorants: string[];
};

export type FontEncoding =
  | { kind: 'named'; name: string }
  | { kind: 'differences'; base: string | null }
  | { kind: 'cmap'; name: string | null };

export type FontFact = {
  /** The name the page's resources give it, such as `F1`. */
  resourceName: string;
  baseFont: string | null;
  subtype: string | null;
  /** Type0 fonts: `CIDFontType0` or `CIDFontType2`. */
  descendantSubtype: string | null;
  encoding: FontEncoding | null;
  /** The embedded font program's format, or null when the font is not embedded. */
  fontFile: 'Type1' | 'TrueType' | 'Type1C' | 'CIDFontType0C' | 'OpenType' | 'Type3' | null;
  embedded: boolean;
  /** Name starts with six capitals and "+": only the glyphs used are embedded. */
  subset: boolean;
  /** One of the 14 fonts every PDF reader supplies itself. */
  standard14: boolean;
  /** Has a ToUnicode map, so text in it can be copied and searched reliably. */
  toUnicode: boolean;
  /** 1-based pages whose resources reach this font. */
  pages: number[];
};

export type ImageFact = {
  width: number | null;
  height: number | null;
  bitsPerComponent: number | null;
  /** Null for stencil masks and for JPEG 2000 images that carry their own color space. */
  colorSpace: ColorSpaceFact | null;
  filters: string[];
  /** A one-bit stencil mask painted in the current fill color. */
  stencilMask: boolean;
  /** Has a soft mask (transparency) or a mask. */
  masked: boolean;
  /** Bytes as stored in the file (still compressed). */
  storedBytes: number | null;
  pages: number[];
};

export type ColorSpaceSource = 'resource' | 'shading' | 'group';

export type ColorSpaceUse = {
  colorSpace: ColorSpaceFact;
  /** A named color space in the resources, a shading's space, or a transparency group's blending space. */
  source: ColorSpaceSource;
  pages: number[];
};

export type AnnotationFact = {
  subtype: string;
  page: number;
  /** The annotation flags (`/F`). */
  flags: number;
  hidden: boolean;
  printable: boolean;
};

export type EmbeddedFileFact = {
  name: string | null;
  /** Uncompressed size the file declares, when it does. */
  size: number | null;
  /** 0 for a document-level attachment, else the 1-based page of its annotation. */
  page: number;
};

export type OutputIntentFact = {
  /** `GTS_PDFX`, `GTS_PDFA1`, `ISO_PDFE1`… */
  subtype: string | null;
  condition: string | null;
  profile: string | null;
};

export type DocumentFacts = {
  /** `/Version` in the catalog, which overrides the header when it is later. */
  catalogVersion: string | null;
  pageCount: number;
  /** Displayed page sizes in points (rotation applied), most common first. */
  pageSizes: { width: number; height: number; count: number }[];
  tagged: boolean;
  structureTree: boolean;
  /** `/Suspects true`: the producer was unsure its tags are right. */
  suspectTags: boolean;
  language: string | null;
  title: string | null;
  author: string | null;
  creator: string | null;
  producer: string | null;
  outlineItems: number;
  formFields: number;
  xfa: boolean;
  /** JavaScript at document level: named scripts, an open action or document actions. */
  javascript: boolean;
  embeddedFiles: EmbeddedFileFact[];
  outputIntents: OutputIntentFact[];
  /** Standards the file claims in its metadata, such as `2b` for PDF/A-2b. Claims are not verified. */
  claims: { pdfa: string | null; pdfua: string | null; pdfx: string | null };
  hasXmp: boolean;
  /**
   * In an encrypted file: which values the file sets but were left unread
   * because they are ciphertext (the keys are readable, their text is not).
   * `pdfx` also counts the Info dictionary's `/GTS_PDFXVersion`. Absent when
   * not encrypted.
   */
  unreadable?: {
    language: boolean;
    xmp: boolean;
    pdfx: boolean;
    title: boolean;
    author: boolean;
    creator: boolean;
    producer: boolean;
  };
};

export type ResourceFacts = {
  fonts: FontFact[];
  images: ImageFact[];
  colorSpaces: ColorSpaceUse[];
  annotations: AnnotationFact[];
  /** True when the file was so large that the walk stopped early; the lists are then partial. */
  truncated: boolean;
};

const STANDARD_14 = new Set([
  'Times-Roman',
  'Times-Bold',
  'Times-Italic',
  'Times-BoldItalic',
  'Helvetica',
  'Helvetica-Bold',
  'Helvetica-Oblique',
  'Helvetica-BoldOblique',
  'Courier',
  'Courier-Bold',
  'Courier-Oblique',
  'Courier-BoldOblique',
  'Symbol',
  'ZapfDingbats',
]);

const DEVICE_COMPONENTS: Record<string, number> = {
  DeviceGray: 1,
  DeviceRGB: 3,
  DeviceCMYK: 4,
  CalGray: 1,
  CalRGB: 3,
  Lab: 3,
};

const ABBREVIATIONS: Record<string, string> = {
  G: 'DeviceGray',
  RGB: 'DeviceRGB',
  CMYK: 'DeviceCMYK',
  I: 'Indexed',
};

/** Work limits: a hostile file must not keep the walk going forever. */
export const LIMITS = {
  visits: 500_000,
  fonts: 5_000,
  images: 20_000,
  annotations: 20_000,
  outline: 100_000,
  fields: 100_000,
  depth: 24,
  streamBytes: 8 * 1024 * 1024,
};

const STREAM_BLOCK = 64 * 1024;

export class PdfReader {
  private readonly iccNames = new Map<object, string | null>();
  visits = 0;
  truncated = false;
  /** References looked up that resolved to nothing: a missing object, or one pdf-lib could not read. */
  missing = 0;

  constructor(
    readonly lib: Lib,
    readonly context: PdfLib.PDFContext,
    readonly encrypted: boolean,
  ) {}

  deref(value: PDFObject | undefined): PDFObject | undefined {
    if (!(value instanceof this.lib.PDFRef)) return value;
    const object = this.context.lookup(value);
    if (object === undefined || object instanceof this.lib.PDFInvalidObject) this.missing += 1;
    return object;
  }

  dict(value: PDFObject | undefined): PDFDict | undefined {
    const object = this.deref(value);
    if (object instanceof this.lib.PDFDict) return object;
    if (object instanceof this.lib.PDFStream) return object.dict;
    return undefined;
  }

  get(dict: PDFDict | undefined, key: string): PDFObject | undefined {
    return dict ? this.deref(dict.get(this.lib.PDFName.of(key))) : undefined;
  }

  name(value: PDFObject | undefined): string | null {
    const object = this.deref(value);
    return object instanceof this.lib.PDFName ? object.decodeText() : null;
  }

  number(value: PDFObject | undefined): number | null {
    const object = this.deref(value);
    return object instanceof this.lib.PDFNumber ? object.asNumber() : null;
  }

  bool(value: PDFObject | undefined): boolean | null {
    const object = this.deref(value);
    return object instanceof this.lib.PDFBool ? object.asBoolean() : null;
  }

  array(value: PDFObject | undefined): PDFObject[] {
    const object = this.deref(value);
    return object instanceof this.lib.PDFArray ? object.asArray() : [];
  }

  /** A text string. Null in an encrypted file, where strings are ciphertext. */
  text(value: PDFObject | undefined): string | null {
    if (this.encrypted) return null;
    const object = this.deref(value);
    if (object instanceof this.lib.PDFString || object instanceof this.lib.PDFHexString) {
      const decoded = object.decodeText().trim();
      return decoded || null;
    }
    return null;
  }

  /** Decoded stream bytes, or null when a filter is unsupported or the stream is too large. */
  streamBytes(value: PDFObject | undefined): Uint8Array | null {
    const object = this.deref(value);
    if (!(object instanceof this.lib.PDFRawStream)) return null;
    if (object.contents.length > LIMITS.streamBytes) return null;
    try {
      // Decoded a block at a time and given up past the limit: a few megabytes
      // of compressed zeros would otherwise expand to gigabytes first.
      const stream = this.lib.decodePDFRawStream(object);
      const blocks: Uint8Array[] = [];
      let length = 0;
      for (;;) {
        const block = stream.getBytes(STREAM_BLOCK);
        if (block.length === 0) break;
        length += block.length;
        if (length > LIMITS.streamBytes * 4) return null;
        blocks.push(Uint8Array.from(block));
      }
      const decoded = new Uint8Array(length);
      let at = 0;
      for (const block of blocks) {
        decoded.set(block, at);
        at += block.length;
      }
      return decoded;
    } catch {
      return null;
    }
  }

  /** Counts one unit of work; false once the budget is spent. */
  tick(): boolean {
    this.visits += 1;
    if (this.visits > LIMITS.visits) this.truncated = true;
    return !this.truncated;
  }

  iccName(stream: PDFObject | undefined): string | null {
    const object = this.deref(stream);
    if (!object) return null;
    const cached = this.iccNames.get(object);
    if (cached !== undefined) return cached;
    const bytes = this.encrypted ? null : this.streamBytes(object);
    const name = bytes ? iccProfileName(bytes) : null;
    this.iccNames.set(object, name);
    return name;
  }

  colorSpace(value: PDFObject | undefined, depth = 0): ColorSpaceFact {
    const fact: ColorSpaceFact = {
      family: 'Unknown',
      components: null,
      base: null,
      profile: null,
      colors: null,
      colorants: [],
    };
    const object = this.deref(value);
    const simple = this.name(object);
    if (simple !== null) {
      fact.family = ABBREVIATIONS[simple] ?? simple;
      fact.components = DEVICE_COMPONENTS[fact.family] ?? null;
      return fact;
    }
    const items = this.array(object);
    const family = this.name(items[0]);
    if (family === null) return fact;
    fact.family = ABBREVIATIONS[family] ?? family;
    fact.components = DEVICE_COMPONENTS[fact.family] ?? null;
    if (depth > 3) return fact;
    switch (fact.family) {
      case 'ICCBased': {
        const stream = this.dict(items[1]);
        fact.components = this.number(this.get(stream, 'N'));
        const alternate = this.get(stream, 'Alternate');
        if (alternate) fact.base = this.colorSpace(alternate, depth + 1);
        fact.profile = this.iccName(items[1]);
        break;
      }
      case 'Indexed': {
        fact.components = 1;
        fact.base = this.colorSpace(items[1], depth + 1);
        const high = this.number(items[2]);
        fact.colors = high === null ? null : Math.max(0, Math.floor(high)) + 1;
        break;
      }
      case 'Separation': {
        fact.components = 1;
        const colorant = this.name(items[1]);
        fact.colorants = colorant === null ? [] : [colorant];
        fact.base = this.colorSpace(items[2], depth + 1);
        break;
      }
      case 'DeviceN': {
        fact.colorants = this.array(items[1])
          .map((item) => this.name(item))
          .filter((item): item is string => item !== null)
          .slice(0, 64);
        fact.components = fact.colorants.length || null;
        fact.base = this.colorSpace(items[2], depth + 1);
        break;
      }
      case 'Pattern': {
        if (items[1]) fact.base = this.colorSpace(items[1], depth + 1);
        break;
      }
    }
    return fact;
  }
}

/** Walks every page's resources once and collects what they reach. */
export class ResourceWalker {
  private readonly fonts = new Map<object, FontFact & { pageSet: Set<number> }>();
  private readonly images = new Map<object, ImageFact & { pageSet: Set<number> }>();
  private readonly spaces = new Map<string, ColorSpaceUse & { pageSet: Set<number> }>();
  readonly annotations: AnnotationFact[] = [];
  readonly attachments: EmbeddedFileFact[] = [];

  constructor(private readonly r: PdfReader) {}

  walkPage(node: PDFDict, page: number): void {
    const seen = new Set<object>();
    this.group(node, page);
    this.resources(inherited(this.r, node, 'Resources'), page, seen, 0);
    for (const item of this.r.array(this.r.get(node, 'Annots'))) {
      if (!this.r.tick()) return;
      const annotation = this.r.dict(item);
      if (!annotation) continue;
      this.annotation(annotation, page, seen);
    }
  }

  result(): ResourceFacts {
    const pages = (set: Set<number>) => [...set].sort((a, b) => a - b);
    return {
      fonts: [...this.fonts.values()].map(({ pageSet, ...fact }) => ({
        ...fact,
        pages: pages(pageSet),
      })),
      images: [...this.images.values()].map(({ pageSet, ...fact }) => ({
        ...fact,
        pages: pages(pageSet),
      })),
      colorSpaces: [...this.spaces.values()].map(({ pageSet, ...fact }) => ({
        ...fact,
        pages: pages(pageSet),
      })),
      annotations: this.annotations,
      truncated: this.r.truncated,
    };
  }

  private annotation(annotation: PDFDict, page: number, seen: Set<object>): void {
    const r = this.r;
    if (this.annotations.length >= LIMITS.annotations) {
      r.truncated = true;
      return;
    }
    const flags = r.number(r.get(annotation, 'F')) ?? 0;
    const subtype = r.name(r.get(annotation, 'Subtype')) ?? 'Unknown';
    this.annotations.push({
      subtype,
      page,
      flags,
      hidden: (flags & 2) !== 0,
      printable: (flags & 4) !== 0,
    });
    if (subtype === 'FileAttachment') {
      const file = fileSpec(r, r.get(annotation, 'FS'), null);
      this.attachments.push({ ...file, page });
    }
    const normal = r.deref(r.get(r.dict(r.get(annotation, 'AP')), 'N'));
    if (normal instanceof r.lib.PDFStream) this.form(normal.dict, page, seen, 1);
    else if (normal instanceof r.lib.PDFDict) {
      for (const [, state] of normal.entries()) {
        const form = r.dict(state);
        if (form) this.form(form, page, seen, 1);
      }
    }
  }

  private group(owner: PDFDict, page: number): void {
    const space = this.r.get(this.r.dict(this.r.get(owner, 'Group')), 'CS');
    if (space) this.space(space, 'group', page);
  }

  private form(form: PDFDict, page: number, seen: Set<object>, depth: number): void {
    if (seen.has(form)) return;
    seen.add(form);
    this.group(form, page);
    this.resources(this.r.dict(this.r.get(form, 'Resources')), page, seen, depth + 1);
  }

  private resources(
    res: PDFDict | undefined,
    page: number,
    seen: Set<object>,
    depth: number,
  ): void {
    const r = this.r;
    if (!res || depth > LIMITS.depth || seen.has(res) || !r.tick()) return;
    seen.add(res);
    const each = (key: string, visit: (name: string, value: PDFObject) => void) => {
      const dict = r.dict(r.get(res, key));
      if (!dict) return;
      for (const [name, value] of dict.entries()) {
        if (!r.tick()) return;
        visit(name.decodeText(), value);
      }
    };
    each('Font', (name, value) => {
      const font = r.dict(value);
      if (!font) return;
      this.font(name, font, page);
      if (r.name(r.get(font, 'Subtype')) === 'Type3') {
        this.resources(r.dict(r.get(font, 'Resources')), page, seen, depth + 1);
      }
    });
    each('XObject', (_name, value) => {
      const stream = r.deref(value);
      if (!(stream instanceof r.lib.PDFStream)) return;
      const subtype = r.name(r.get(stream.dict, 'Subtype'));
      if (subtype === 'Image') this.image(stream, page);
      else if (subtype === 'Form') this.form(stream.dict, page, seen, depth);
    });
    each('ColorSpace', (_name, value) => this.space(value, 'resource', page));
    each('Shading', (_name, value) => {
      const space = r.get(r.dict(value), 'ColorSpace');
      if (space) this.space(space, 'shading', page);
    });
    each('Pattern', (_name, value) => {
      const pattern = r.dict(value);
      if (r.number(r.get(pattern, 'PatternType')) === 1) {
        if (pattern) this.form(pattern, page, seen, depth);
      } else {
        const space = r.get(r.dict(r.get(pattern, 'Shading')), 'ColorSpace');
        if (space) this.space(space, 'shading', page);
      }
    });
    each('ExtGState', (_name, value) => {
      const group = r.dict(r.get(r.dict(r.get(r.dict(value), 'SMask')), 'G'));
      if (group) this.form(group, page, seen, depth);
    });
  }

  private space(value: PDFObject, source: ColorSpaceSource, page: number): void {
    const colorSpace = this.r.colorSpace(value);
    const key = `${source}:${JSON.stringify(colorSpace)}`;
    const existing = this.spaces.get(key);
    if (existing) existing.pageSet.add(page);
    else this.spaces.set(key, { colorSpace, source, pages: [], pageSet: new Set([page]) });
  }

  private font(resourceName: string, font: PDFDict, page: number): void {
    const r = this.r;
    const existing = this.fonts.get(font);
    if (existing) {
      existing.pageSet.add(page);
      return;
    }
    if (this.fonts.size >= LIMITS.fonts) {
      r.truncated = true;
      return;
    }
    const subtype = r.name(r.get(font, 'Subtype'));
    const baseFont = r.name(r.get(font, 'BaseFont'));
    const descendant =
      subtype === 'Type0' ? r.dict(r.array(r.get(font, 'DescendantFonts'))[0]) : undefined;
    const descriptor = r.dict(r.get(descendant ?? font, 'FontDescriptor'));
    let fontFile: FontFact['fontFile'] = null;
    if (subtype === 'Type3') fontFile = 'Type3';
    else if (r.get(descriptor, 'FontFile')) fontFile = 'Type1';
    else if (r.get(descriptor, 'FontFile2')) fontFile = 'TrueType';
    else {
      const program = r.get(descriptor, 'FontFile3');
      if (program) {
        const kind = r.name(r.get(r.dict(program), 'Subtype'));
        fontFile = kind === 'CIDFontType0C' || kind === 'OpenType' ? kind : 'Type1C';
      }
    }
    const plainName = baseFont?.replace(/^[A-Z]{6}\+/, '') ?? null;
    this.fonts.set(font, {
      resourceName,
      baseFont,
      subtype,
      descendantSubtype: descendant ? r.name(r.get(descendant, 'Subtype')) : null,
      encoding: encodingOf(r, r.get(font, 'Encoding')),
      fontFile,
      embedded: fontFile !== null,
      subset: baseFont !== null && /^[A-Z]{6}\+/.test(baseFont),
      standard14: plainName !== null && STANDARD_14.has(plainName),
      toUnicode: r.get(font, 'ToUnicode') !== undefined,
      pages: [],
      pageSet: new Set([page]),
    });
  }

  private image(stream: PdfLib.PDFStream, page: number): void {
    const r = this.r;
    const existing = this.images.get(stream);
    if (existing) {
      existing.pageSet.add(page);
      return;
    }
    if (this.images.size >= LIMITS.images) {
      r.truncated = true;
      return;
    }
    const dict = stream.dict;
    const stencilMask = r.bool(r.get(dict, 'ImageMask')) === true;
    const filter = r.get(dict, 'Filter');
    const filters =
      filter instanceof r.lib.PDFName
        ? [filter.decodeText()]
        : r
            .array(filter)
            .map((item) => r.name(item))
            .filter((item): item is string => item !== null);
    const space = r.get(dict, 'ColorSpace');
    this.images.set(stream, {
      width: r.number(r.get(dict, 'Width')),
      height: r.number(r.get(dict, 'Height')),
      bitsPerComponent: stencilMask ? 1 : r.number(r.get(dict, 'BitsPerComponent')),
      colorSpace: stencilMask || !space ? null : r.colorSpace(space),
      filters,
      stencilMask,
      masked: r.get(dict, 'SMask') !== undefined || r.get(dict, 'Mask') !== undefined,
      storedBytes: stream instanceof r.lib.PDFRawStream ? stream.contents.length : null,
      pages: [],
      pageSet: new Set([page]),
    });
  }
}

function encodingOf(r: PdfReader, value: PDFObject | undefined): FontEncoding | null {
  const object = r.deref(value);
  if (object === undefined) return null;
  const name = r.name(object);
  if (name !== null) return { kind: 'named', name };
  if (object instanceof r.lib.PDFStream) {
    return { kind: 'cmap', name: r.name(r.get(object.dict, 'CMapName')) };
  }
  if (object instanceof r.lib.PDFDict) {
    return { kind: 'differences', base: r.name(r.get(object, 'BaseEncoding')) };
  }
  return null;
}

/** A page attribute, looked up the page tree when the page does not set it. */
export function inherited(r: PdfReader, node: PDFDict, key: string): PDFDict | undefined {
  let current: PDFDict | undefined = node;
  for (let depth = 0; current && depth < 64; depth += 1) {
    const value = r.dict(r.get(current, key));
    if (value) return value;
    current = r.dict(r.get(current, 'Parent'));
  }
  return undefined;
}

function fileSpec(
  r: PdfReader,
  value: PDFObject | undefined,
  key: string | null,
): Omit<EmbeddedFileFact, 'page'> {
  const spec = r.dict(value);
  const name = r.text(r.get(spec, 'UF')) ?? r.text(r.get(spec, 'F')) ?? key;
  const stream = r.dict(r.get(r.dict(r.get(spec, 'EF')), 'F'));
  const size = r.number(r.get(r.dict(r.get(stream, 'Params')), 'Size'));
  return { name, size };
}

/**
 * Displayed size of a page in points, as readers show it: the crop box clipped
 * to the media box, scaled by the user unit and turned by /Rotate.
 */
export function pageSize(r: PdfReader, node: PDFDict): { width: number; height: number } {
  const { width, height } = pageGeometry(r.lib, r.context, node, 0);
  return { width, height };
}

function countOutline(r: PdfReader, first: PDFObject | undefined): number {
  let count = 0;
  const seen = new Set<object>();
  const stack: (PDFObject | undefined)[] = [first];
  while (stack.length > 0 && count < LIMITS.outline) {
    let item = r.dict(stack.pop());
    while (item && !seen.has(item) && count < LIMITS.outline) {
      seen.add(item);
      count += 1;
      const child = r.get(item, 'First');
      if (child) stack.push(child);
      item = r.dict(r.get(item, 'Next'));
    }
  }
  return count;
}

function countFields(r: PdfReader, roots: PDFObject[]): number {
  let count = 0;
  const seen = new Set<object>();
  const stack = [...roots];
  while (stack.length > 0 && count < LIMITS.fields && seen.size < LIMITS.fields * 2) {
    const field = r.dict(stack.pop());
    if (!field || seen.has(field)) continue;
    seen.add(field);
    const kids = r.array(r.get(field, 'Kids'));
    const namedKids = kids.filter((kid) => r.get(r.dict(kid), 'T') !== undefined);
    if (namedKids.length > 0) stack.push(...namedKids);
    else count += 1;
  }
  return count;
}

function nameTree(
  r: PdfReader,
  root: PDFDict | undefined,
  visit: (key: string | null, value: PDFObject | undefined) => void,
): void {
  const seen = new Set<object>();
  const stack: (PDFDict | undefined)[] = [root];
  let visits = 0;
  while (stack.length > 0 && visits < LIMITS.fields) {
    const node = stack.pop();
    if (!node || seen.has(node)) continue;
    seen.add(node);
    const names = r.array(r.get(node, 'Names'));
    for (let i = 0; i + 1 < names.length; i += 2) {
      visits += 1;
      visit(r.text(names[i]), names[i + 1]);
    }
    for (const kid of r.array(r.get(node, 'Kids'))) stack.push(r.dict(kid));
  }
}

function xmpClaim(xmp: string, prefix: string, key: string): string | null {
  const pattern = new RegExp(
    `${prefix}:${key}\\s*(?:=\\s*["']([^"']{1,40})["']|>\\s*([^<]{1,40}?)\\s*<)`,
  );
  const match = pattern.exec(xmp);
  return match ? (match[1] ?? match[2] ?? '').trim() || null : null;
}

export function readDocument(
  r: PdfReader,
  catalog: PDFDict,
  pages: PDFDict[],
  info: PDFDict | undefined,
): DocumentFacts {
  const markInfo = r.dict(r.get(catalog, 'MarkInfo'));
  const names = r.dict(r.get(catalog, 'Names'));
  const acroForm = r.dict(r.get(catalog, 'AcroForm'));
  const openAction = r.dict(r.get(catalog, 'OpenAction'));

  const sizes = new Map<string, { width: number; height: number; count: number }>();
  for (const node of pages) {
    const size = pageSize(r, node);
    const width = Math.round(size.width * 10) / 10;
    const height = Math.round(size.height * 10) / 10;
    const key = `${width}x${height}`;
    const entry = sizes.get(key);
    if (entry) entry.count += 1;
    else sizes.set(key, { width, height, count: 1 });
  }

  const embeddedFiles: EmbeddedFileFact[] = [];
  nameTree(r, r.dict(r.get(names, 'EmbeddedFiles')), (key, value) => {
    embeddedFiles.push({ ...fileSpec(r, value, key), page: 0 });
  });

  let xmp: string | null = null;
  const metadata = r.get(catalog, 'Metadata');
  // `/EncryptMetadata false` leaves the XMP stream in plain text. It is
  // defined only for crypt-filter encryption (/V 4 and 5), and is trusted
  // only when the stream does read as XMP, not as ciphertext.
  const encryption = r.dict(r.context.trailerInfo.Encrypt);
  const clearXmp =
    r.encrypted &&
    (r.number(r.get(encryption, 'V')) ?? 0) >= 4 &&
    r.bool(r.get(encryption, 'EncryptMetadata')) === false;
  if (metadata && (!r.encrypted || clearXmp)) {
    const bytes = r.streamBytes(metadata);
    const text = bytes ? new TextDecoder('utf-8', { fatal: false }).decode(bytes) : null;
    xmp = text !== null && (!r.encrypted || /xmpmeta|rdf:RDF/.test(text)) ? text : null;
  }
  const xmpHidden = r.encrypted && metadata !== undefined && xmp === null;

  const outputIntents = r.array(r.get(catalog, 'OutputIntents')).map((item) => {
    const intent = r.dict(item);
    return {
      subtype: r.name(r.get(intent, 'S')),
      condition:
        r.text(r.get(intent, 'OutputConditionIdentifier')) ??
        r.text(r.get(intent, 'OutputCondition')),
      profile: r.iccName(r.get(intent, 'DestOutputProfile')),
    };
  });

  const pdfaPart = xmp ? xmpClaim(xmp, 'pdfaid', 'part') : null;
  const pdfaLevel = xmp ? xmpClaim(xmp, 'pdfaid', 'conformance') : null;
  const catalogVersion = r.name(r.get(catalog, 'Version'));

  return {
    catalogVersion: catalogVersion && /^\d\.\d$/.test(catalogVersion) ? catalogVersion : null,
    pageCount: pages.length,
    pageSizes: [...sizes.values()].sort((a, b) => b.count - a.count),
    tagged: r.bool(r.get(markInfo, 'Marked')) === true,
    structureTree: r.dict(r.get(catalog, 'StructTreeRoot')) !== undefined,
    suspectTags: r.bool(r.get(markInfo, 'Suspects')) === true,
    language: r.text(r.get(catalog, 'Lang')),
    title: r.text(r.get(info, 'Title')),
    author: r.text(r.get(info, 'Author')),
    creator: r.text(r.get(info, 'Creator')),
    producer: r.text(r.get(info, 'Producer')),
    outlineItems: countOutline(r, r.get(r.dict(r.get(catalog, 'Outlines')), 'First')),
    formFields: countFields(r, r.array(r.get(acroForm, 'Fields'))),
    xfa: r.get(acroForm, 'XFA') !== undefined,
    javascript:
      r.get(names, 'JavaScript') !== undefined ||
      r.name(r.get(openAction, 'S')) === 'JavaScript' ||
      r.get(catalog, 'AA') !== undefined,
    embeddedFiles,
    outputIntents,
    claims: {
      pdfa: pdfaPart ? `${pdfaPart}${(pdfaLevel ?? '').toLowerCase()}` : null,
      pdfua: xmp ? xmpClaim(xmp, 'pdfuaid', 'part') : null,
      pdfx:
        (xmp ? xmpClaim(xmp, 'pdfxid', 'GTS_PDFXVersion') : null) ??
        r.text(r.get(info, 'GTS_PDFXVersion')),
    },
    hasXmp: metadata !== undefined,
    ...(r.encrypted && {
      unreadable: {
        language: r.get(catalog, 'Lang') !== undefined,
        xmp: xmpHidden,
        pdfx: xmpHidden || r.get(info, 'GTS_PDFXVersion') !== undefined,
        title: r.get(info, 'Title') !== undefined,
        author: r.get(info, 'Author') !== undefined,
        creator: r.get(info, 'Creator') !== undefined,
        producer: r.get(info, 'Producer') !== undefined,
      },
    }),
  };
}
