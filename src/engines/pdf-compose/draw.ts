/* eslint-disable toolbox/no-hardcoded-strings -- PDF object names and dictionary keys, not text anyone reads; every message is in strings.ts. */
/**
 * The second step: real font metrics from fontkit, then the laid-out pages
 * drawn with pdf-lib, with link annotations, bookmarks and metadata. pdf-lib
 * is synchronous inside: call composePdf from a worker.
 */
import type { PDFDocument, PDFFont, PDFImage, PDFPage, PDFRef } from 'pdf-lib';
import { formatNumber } from '@/lib/format';
import { throwIfAborted, ToolError } from '@/lib/errors';
import {
  complexScripts,
  pickFace,
  SANS_FACES,
  SANS_FILES,
  sansFace,
  type Face,
  type FontMetrics,
  type SansFace,
} from './fonts';
import type { Color } from './inline';
import { layoutDocument, MAX_PAGES, type LaidOutPage, type OutlineEntry } from './layout';
import type { Block, ImageBlock, Inline, PageSetup } from './model';
import { s } from './strings';

export const MAX_CHARACTERS = 2_000_000;
export const MAX_IMAGES = 500;
/** pdf-lib decodes a PNG to raw pixels before compressing it again; past this it runs out of memory. */
export const MAX_PNG_PIXELS = 40_000_000;

export type FontLoader = (file: string) => Promise<Uint8Array>;

export type ComposeOptions = {
  /** Returns the bytes of a Liberation Sans file by name (`LiberationSans-Bold.ttf`). */
  loadFont: FontLoader;
  /** A TTF or OTF font for characters Liberation Sans does not have. */
  customFont?: Uint8Array;
  signal?: AbortSignal;
  /** 0 to 1 over layout and drawing. */
  onProgress?: (fraction: number) => void;
  maxPages?: number;
};

export type Composed = { bytes: Uint8Array; pages: number };

/** Every text the blocks hold, for the checks made before any font is loaded. */
export function* blockTexts(blocks: readonly Block[]): Generator<string> {
  const runs = function* (inlines: readonly Inline[]) {
    for (const run of inlines) yield run.text;
  };
  for (const block of blocks) {
    switch (block.type) {
      case 'heading':
      case 'paragraph':
        yield* runs(block.inlines);
        break;
      case 'code':
        yield block.text;
        break;
      case 'quote':
        yield* blockTexts(block.blocks);
        break;
      case 'list':
        for (const item of block.items) yield* blockTexts(item.blocks);
        break;
      case 'table':
        for (const cell of block.header) yield* runs(cell);
        for (const row of block.rows) for (const cell of row) yield* runs(cell);
        break;
      default:
        break;
    }
  }
}

function countImages(blocks: readonly Block[]): number {
  let count = 0;
  for (const block of blocks) {
    if (block.type === 'image') count += 1;
    else if (block.type === 'quote') count += countImages(block.blocks);
    else if (block.type === 'list') {
      for (const item of block.items) count += countImages(item.blocks);
    }
  }
  return count;
}

/** The checks that need no font: length, image count, and scripts this engine cannot shape. */
export function checkDocument(blocks: readonly Block[], setup: PageSetup): void {
  let characters = 0;
  const scripts = new Set<string>();
  const texts = [...blockTexts(blocks), setup.header ?? '', setup.footer ?? ''];
  for (const text of texts) {
    characters += text.length;
    if (characters > MAX_CHARACTERS) {
      throw new ToolError(s.tooManyCharacters(formatNumber(MAX_CHARACTERS, 0)));
    }
    for (const name of complexScripts(text)) scripts.add(name);
  }
  if (scripts.size > 0) {
    throw new ToolError(s.complexScript([...scripts].join(', ')), {
      detail: s.complexScriptDetail,
    });
  }
  if (countImages(blocks) > MAX_IMAGES) throw new ToolError(s.tooManyImages(MAX_IMAGES));
}

/** The Liberation Sans faces a document can draw with: regular always, others when a style asks. */
export function facesUsed(blocks: readonly Block[]): SansFace[] {
  const used = new Set<SansFace>(['sans']);
  const runs = (inlines: readonly Inline[], bold = false) => {
    for (const run of inlines) used.add(sansFace({ bold: bold || run.bold, italic: run.italic }));
  };
  const walk = (list: readonly Block[]) => {
    for (const block of list) {
      if (block.type === 'heading') runs(block.inlines, true);
      else if (block.type === 'paragraph') runs(block.inlines);
      else if (block.type === 'quote') walk(block.blocks);
      else if (block.type === 'list') for (const item of block.items) walk(item.blocks);
      else if (block.type === 'table') {
        for (const cell of block.header) runs(cell, true);
        for (const row of block.rows) for (const cell of row) runs(cell);
      }
    }
  };
  walk(blocks);
  return SANS_FACES.filter((face) => used.has(face));
}

export type FontkitFont = {
  unitsPerEm: number;
  hasGlyphForCodePoint(point: number): boolean;
  glyphForCodePoint(point: number): { advanceWidth: number };
};

export type FontkitModule = { create(bytes: Uint8Array): unknown };

type CustomFontKind = 'truetype' | 'cff';

/** Recognises a font file from its first bytes. */
export function sniffFont(bytes: Uint8Array): CustomFontKind | 'collection' | 'web' | null {
  const tag = String.fromCharCode(...bytes.subarray(0, 4));
  if (tag === '\u0000\u0001\u0000\u0000' || tag === 'true') return 'truetype';
  if (tag === 'OTTO') return 'cff';
  if (tag === 'ttcf') return 'collection';
  if (tag === 'wOFF' || tag === 'wOF2') return 'web';
  return null;
}

/** Opens a single TTF or OTF font with fontkit; a collection or damaged file is a ToolError. */
export function openFont(fontkit: FontkitModule, bytes: Uint8Array): FontkitFont {
  let font: unknown;
  try {
    font = fontkit.create(bytes);
  } catch (cause) {
    throw new ToolError(s.badFont, { cause });
  }
  if (!font || typeof font !== 'object' || 'fonts' in font) throw new ToolError(s.fontCollection);
  const candidate = font as Partial<FontkitFont>;
  if (
    typeof candidate.unitsPerEm !== 'number' ||
    typeof candidate.hasGlyphForCodePoint !== 'function' ||
    typeof candidate.glyphForCodePoint !== 'function'
  ) {
    throw new ToolError(s.badFont);
  }
  // Outlines fontkit cannot read (a CFF table it fails on, as in GNU Unifont)
  // open without complaint and fail only when drawn, with an error no one can act on.
  try {
    void candidate.glyphForCodePoint(0x20).advanceWidth;
  } catch (cause) {
    throw new ToolError(s.badFont, { cause });
  }
  return font as FontkitFont;
}

/** Character widths read from the fonts, cached per character. */
export function fontkitMetrics(fonts: Partial<Record<Face, FontkitFont>>): FontMetrics {
  const widths = new Map<Face, Map<string, number>>();
  const covered = new Map<Face, Map<string, boolean>>();
  const covers = (face: Face, character: string): boolean => {
    const font = fonts[face];
    if (!font) return false;
    let cache = covered.get(face);
    if (!cache) covered.set(face, (cache = new Map()));
    let known = cache.get(character);
    if (known === undefined) {
      const point = character.codePointAt(0) ?? 0;
      try {
        known = font.hasGlyphForCodePoint(point);
      } catch {
        known = false;
      }
      cache.set(character, known);
    }
    return known;
  };
  const unit = (face: Face, character: string): number => {
    let cache = widths.get(face);
    if (!cache) widths.set(face, (cache = new Map()));
    let width = cache.get(character);
    if (width === undefined) {
      const font = fonts[face];
      if (!font) width = 0.6;
      else {
        try {
          width =
            font.glyphForCodePoint(character.codePointAt(0) ?? 0).advanceWidth / font.unitsPerEm;
        } catch {
          width = 0.5;
        }
      }
      cache.set(character, width);
    }
    return width;
  };
  return {
    faceFor: (character, style) => pickFace(character, style, covers),
    widthOf(text, face, size) {
      // The standard Courier fonts are 600 units wide for every character.
      if (face.startsWith('mono')) return [...text].length * 0.6 * size;
      let total = 0;
      for (const character of text) total += unit(face, character);
      return total * size;
    },
  };
}

const COLORS: Record<Color, [number, number, number]> = {
  ink: [0.11, 0.12, 0.14],
  muted: [0.36, 0.38, 0.42],
  link: [0.05, 0.33, 0.66],
  codeBackground: [0.95, 0.96, 0.97],
  quoteBar: [0.8, 0.82, 0.85],
  rule: [0.78, 0.8, 0.83],
  border: [0.7, 0.72, 0.75],
  headerBackground: [0.93, 0.94, 0.95],
};

/**
 * The transform that shows a JPEG stored with EXIF orientation 1 to 8 upright,
 * as a PDF matrix [a b c d e f] on the unit square.
 */
export function orientationMatrix(
  orientation: number,
): [number, number, number, number, number, number] {
  switch (orientation) {
    case 2:
      return [-1, 0, 0, 1, 1, 0];
    case 3:
      return [-1, 0, 0, -1, 1, 1];
    case 4:
      return [1, 0, 0, -1, 0, 1];
    case 5:
      return [0, -1, -1, 0, 1, 1];
    case 6:
      return [0, -1, 1, 0, 0, 1];
    case 7:
      return [0, 1, 1, 0, 0, 0];
    case 8:
      return [0, 1, -1, 0, 1, 0];
    default:
      return [1, 0, 0, 1, 0, 0];
  }
}

/** Draws an embedded image upright in a box (PDF coordinates, bottom-left origin). */
export async function drawImageInBox(
  page: PDFPage,
  image: PDFImage,
  box: { x: number; y: number; width: number; height: number },
  orientation = 1,
): Promise<void> {
  const { pushGraphicsState, popGraphicsState, concatTransformationMatrix, drawObject } =
    await import('pdf-lib');
  const name = page.node.newXObject('Image', image.ref);
  const [a, b, c, d, e, f] = orientationMatrix(orientation);
  page.pushOperators(
    pushGraphicsState(),
    concatTransformationMatrix(box.width, 0, 0, box.height, box.x, box.y),
    concatTransformationMatrix(a, b, c, d, e, f),
    drawObject(name),
    popGraphicsState(),
  );
}

/** A URL as PDF string bytes: anything outside printable ASCII percent-encoded. */
function asciiUrl(url: string): string {
  return url.replace(/[^\x20-\x7e]/gu, (character) => encodeURIComponent(character));
}

async function addLink(
  pdf: PDFDocument,
  page: PDFPage,
  rect: [number, number, number, number],
  url: string,
) {
  const { PDFString } = await import('pdf-lib');
  const annotation = pdf.context.obj({
    Type: 'Annot',
    Subtype: 'Link',
    Rect: rect,
    Border: [0, 0, 0],
    A: { Type: 'Action', S: 'URI', URI: PDFString.of(asciiUrl(url)) },
  });
  page.node.addAnnot(pdf.context.register(annotation));
}

type OutlineNode = OutlineEntry & { children: OutlineNode[] };

/** Nests headings by level: each heading holds the deeper ones that follow it. */
export function outlineTree(entries: readonly OutlineEntry[]): OutlineNode[] {
  const roots: OutlineNode[] = [];
  const stack: OutlineNode[] = [];
  for (const entry of entries) {
    const node: OutlineNode = { ...entry, children: [] };
    while (stack.length > 0 && (stack[stack.length - 1] as OutlineNode).level >= entry.level) {
      stack.pop();
    }
    const parent = stack[stack.length - 1];
    if (parent) parent.children.push(node);
    else roots.push(node);
    stack.push(node);
  }
  return roots;
}

async function addOutline(
  pdf: PDFDocument,
  entries: readonly OutlineEntry[],
  pageRefs: PDFRef[],
  pageHeight: number,
) {
  if (entries.length === 0) return;
  const { PDFHexString, PDFName, PDFNull, PDFNumber } = await import('pdf-lib');
  const context = pdf.context;
  const rootRef = context.nextRef();
  const countAll = (nodes: OutlineNode[]): number =>
    nodes.reduce((total, node) => total + 1 + countAll(node.children), 0);

  const writeLevel = (nodes: OutlineNode[], parentRef: PDFRef): PDFRef[] => {
    const refs = nodes.map(() => context.nextRef());
    nodes.forEach((node, index) => {
      const ref = refs[index] as PDFRef;
      const childRefs = writeLevel(node.children, ref);
      const pageRef = pageRefs[node.page] as PDFRef;
      const dict = context.obj({});
      dict.set(PDFName.of('Title'), PDFHexString.fromText(node.title));
      dict.set(PDFName.of('Parent'), parentRef);
      dict.set(
        PDFName.of('Dest'),
        context.obj([
          pageRef,
          PDFName.of('XYZ'),
          PDFNull,
          PDFNumber.of(pageHeight - node.y),
          PDFNull,
        ]),
      );
      const previous = refs[index - 1];
      const next = refs[index + 1];
      if (previous) dict.set(PDFName.of('Prev'), previous);
      if (next) dict.set(PDFName.of('Next'), next);
      if (childRefs.length > 0) {
        dict.set(PDFName.of('First'), childRefs[0] as PDFRef);
        dict.set(PDFName.of('Last'), childRefs[childRefs.length - 1] as PDFRef);
        dict.set(PDFName.of('Count'), PDFNumber.of(countAll(node.children)));
      }
      context.assign(ref, dict);
    });
    return refs;
  };

  const tree = outlineTree(entries);
  const top = writeLevel(tree, rootRef);
  const root = context.obj({});
  root.set(PDFName.of('Type'), PDFName.of('Outlines'));
  root.set(PDFName.of('First'), top[0] as PDFRef);
  root.set(PDFName.of('Last'), top[top.length - 1] as PDFRef);
  root.set(PDFName.of('Count'), PDFNumber.of(countAll(tree)));
  context.assign(rootRef, root);
  pdf.catalog.set(PDFName.of('Outlines'), rootRef);
  pdf.catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'));
}

/** Embeds a JPEG or PNG; damaged data becomes a ToolError. */
export async function embedImage(
  pdf: PDFDocument,
  image: Pick<ImageBlock, 'data' | 'format' | 'pixelWidth' | 'pixelHeight'>,
): Promise<PDFImage> {
  if (image.format === 'png' && image.pixelWidth * image.pixelHeight > MAX_PNG_PIXELS) {
    throw new ToolError(s.imageTooLarge(MAX_PNG_PIXELS / 1_000_000));
  }
  try {
    return image.format === 'jpeg'
      ? await pdf.embedJpg(image.data)
      : await pdf.embedPng(image.data);
  } catch (cause) {
    throw new ToolError(s.badImage, { cause });
  }
}

/** What drawLayout draws: pages, in order, as an array or as they are made. */
type Drawable = {
  pages: Iterable<LaidOutPage>;
  /** How many pages `pages` holds, for progress. */
  count: number;
  outline: readonly OutlineEntry[];
  images: readonly ImageBlock[];
};

/** Draws a finished layout into a new PDF. */
async function drawLayout(
  layout: Drawable,
  setup: DrawSetup,
  fonts: {
    sans: Partial<Record<SansFace, Uint8Array>>;
    custom?: Uint8Array;
    customKind?: CustomFontKind;
  },
  fontkit: FontkitModule,
  options: ComposeOptions,
): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit as Parameters<PDFDocument['registerFontkit']>[0]);
  if (setup.title) pdf.setTitle(setup.title, { showInWindowTitleBar: true });
  if (setup.author) pdf.setAuthor(setup.author);

  // Ligatures off, so each character draws as the glyph the layout measured.
  const features = { liga: false, clig: false, dlig: false, calt: false, rlig: false };
  const embedded = new Map<Face, PDFFont>();
  const standard: Record<string, string> = {
    mono: StandardFonts.Courier,
    'mono-bold': StandardFonts.CourierBold,
    'mono-italic': StandardFonts.CourierOblique,
    'mono-bold-italic': StandardFonts.CourierBoldOblique,
  };
  const fontFor = async (face: Face): Promise<PDFFont> => {
    let font = embedded.get(face);
    if (font) return font;
    const name = standard[face];
    if (name) font = await pdf.embedFont(name);
    else if (face === 'custom') {
      font = await pdf.embedFont(fonts.custom as Uint8Array, {
        // pdf-lib's subsetting damages CFF (OTTO) fonts; those are embedded whole.
        subset: fonts.customKind !== 'cff',
        features,
      });
    } else {
      font = await pdf.embedFont(fonts.sans[face as SansFace] as Uint8Array, {
        subset: true,
        features,
      });
    }
    embedded.set(face, font);
    return font;
  };
  const color = (name: Color) => rgb(...COLORS[name]);
  const images = new Map<number, PDFImage>();

  const { width, height } = setup;
  const pageRefs: PDFRef[] = [];
  let index = 0;
  for (const laid of layout.pages) {
    throwIfAborted(options.signal);
    const page = pdf.addPage([width, height]);
    pageRefs.push(page.ref);
    for (const item of [...laid.back, ...laid.items]) {
      switch (item.kind) {
        case 'text':
          page.drawText(item.text, {
            x: item.x,
            y: height - item.y,
            size: item.size,
            font: await fontFor(item.face),
            color: color(item.color),
          });
          break;
        case 'rect':
          page.drawRectangle({
            x: item.x,
            y: height - item.y - item.height,
            width: item.width,
            height: item.height,
            ...(item.fill ? { color: color(item.fill) } : {}),
            ...(item.stroke
              ? { borderColor: color(item.stroke), borderWidth: item.lineWidth ?? 0.5 }
              : {}),
          });
          break;
        case 'line':
          page.drawLine({
            start: { x: item.x1, y: height - item.y1 },
            end: { x: item.x2, y: height - item.y2 },
            thickness: item.lineWidth,
            color: color(item.color),
          });
          break;
        case 'circle':
          page.drawCircle({
            x: item.x,
            y: height - item.y,
            size: item.r,
            ...(item.fill ? { color: color(item.fill) } : {}),
            ...(item.stroke ? { borderColor: color(item.stroke), borderWidth: 0.75 } : {}),
          });
          break;
        case 'image': {
          const block = layout.images[item.image] as ImageBlock;
          let image = images.get(item.image);
          if (!image) {
            image = await embedImage(pdf, block);
            images.set(item.image, image);
          }
          await drawImageInBox(
            page,
            image,
            { x: item.x, y: height - item.y - item.height, width: item.width, height: item.height },
            block.format === 'jpeg' ? (block.orientation ?? 1) : 1,
          );
          break;
        }
        case 'link':
          await addLink(
            pdf,
            page,
            [item.x, height - item.y - item.height, item.x + item.width, height - item.y],
            item.url,
          );
          break;
      }
    }
    index += 1;
    options.onProgress?.(0.3 + (0.6 * index) / Math.max(1, layout.count, index));
  }
  await addOutline(pdf, layout.outline, pageRefs, height);
  throwIfAborted(options.signal);
  const bytes = await pdf.save();
  options.onProgress?.(1);
  return bytes;
}

type OpenedFaces = {
  fontkit: FontkitModule;
  metrics: FontMetrics;
  fonts: {
    sans: Partial<Record<SansFace, Uint8Array>>;
    custom?: Uint8Array;
    customKind?: CustomFontKind;
  };
};

/** Loads and opens the Liberation Sans faces asked for, and the person's own font if given. */
async function openFaces(
  faces: readonly SansFace[],
  options: ComposeOptions,
): Promise<OpenedFaces> {
  const fontkit = (await import('@pdf-lib/fontkit')).default as unknown as FontkitModule;
  throwIfAborted(options.signal);

  let customKind: CustomFontKind | undefined;
  const opened: Partial<Record<Face, FontkitFont>> = {};
  if (options.customFont) {
    const kind = sniffFont(options.customFont);
    if (kind === 'collection') throw new ToolError(s.fontCollection);
    if (kind === 'web') throw new ToolError(s.webFont);
    if (kind === null) throw new ToolError(s.badFont);
    customKind = kind;
    opened.custom = openFont(fontkit, options.customFont);
  }
  const sans: Partial<Record<SansFace, Uint8Array>> = {};
  for (const face of faces) {
    let bytes: Uint8Array;
    try {
      bytes = await options.loadFont(SANS_FILES[face]);
    } catch (cause) {
      throwIfAborted(options.signal);
      if (cause instanceof ToolError) throw cause;
      throw new ToolError(s.fontUnavailable, { cause });
    }
    sans[face] = bytes;
    opened[face] = openFont(fontkit, bytes);
  }
  throwIfAborted(options.signal);
  options.onProgress?.(0.05);
  return {
    fontkit,
    metrics: fontkitMetrics(opened),
    fonts: { sans, custom: options.customFont, customKind },
  };
}

function cannotWrite(missing: readonly string[], options: ComposeOptions): ToolError {
  return new ToolError(s.cannotWrite(missing.slice(0, 12).join(' ')), {
    detail: options.customFont ? s.cannotWriteWithFont : s.cannotWriteDetail,
  });
}

/**
 * Blocks to a PDF with selectable text: checks the text, loads the faces it
 * needs, lays it out and draws it. Throws ToolError for text no font can
 * draw (listing the first few characters), scripts it cannot shape, and
 * documents over the limits.
 */
export async function composePdf(
  blocks: readonly Block[],
  setup: PageSetup,
  options: ComposeOptions,
): Promise<Composed> {
  checkDocument(blocks, setup);
  const { fontkit, metrics, fonts } = await openFaces(facesUsed(blocks), options);

  const layout = layoutDocument(blocks, setup, metrics, {
    signal: options.signal,
    onProgress: (fraction) => options.onProgress?.(0.05 + fraction * 0.25),
    maxPages: options.maxPages,
  });
  if (layout.missing.length > 0) throw cannotWrite(layout.missing, options);
  const bytes = await drawLayout(
    {
      pages: layout.pages,
      count: layout.pages.length,
      outline: layout.outline,
      images: layout.images,
    },
    setup,
    fonts,
    fontkit,
    options,
  );
  return { bytes, pages: layout.pages.length };
}

/**
 * Pages a tool laid out itself (a spreadsheet's table, a form), made once the
 * fonts are open so the tool can measure with them.
 */
export type PagedDocument = {
  /** How many pages `pages` will yield. Known before drawing, for page numbers and progress. */
  pageCount: number;
  /**
   * The pages, in order. A generator lets a long document be drawn page by
   * page without holding every page's items at once.
   */
  pages: Iterable<LaidOutPage>;
  /** Bookmarks; `page` is a 0-based index into the pages. */
  outline?: readonly OutlineEntry[];
  /** The characters no font could draw, read once the last page has been drawn. */
  missing: () => readonly string[];
  /** The page size, when the plan chooses it from what it measured (portrait or landscape). */
  size?: { width: number; height: number };
};

export type ComposePagesOptions = ComposeOptions & {
  /** The Liberation Sans faces the pages draw with. Default: regular only. */
  faces?: readonly SansFace[];
  /**
   * Draw the document without the characters no font has and return them in
   * `missing`, instead of refusing it. The tool must then tell the person
   * which characters were left out.
   */
  allowMissing?: boolean;
};

export type ComposedPages = Composed & { missing: string[] };

/** The page size and metadata a paged document is drawn with. */
export type DrawSetup = Pick<PageSetup, 'width' | 'height' | 'title' | 'author'>;

/**
 * Draws pages a tool laid out with `placeLine` and its own shapes. `plan`
 * receives the real metrics and a progress callback (0 to 1 over planning);
 * it may throw ToolError. Text no font can draw is refused as composePdf
 * refuses it, unless `allowMissing` is set.
 */
export async function composePages(
  plan: (metrics: FontMetrics, progress: (fraction: number) => void) => PagedDocument,
  setup: DrawSetup,
  options: ComposePagesOptions,
): Promise<ComposedPages> {
  const { fontkit, metrics, fonts } = await openFaces(options.faces ?? ['sans'], options);
  const document = plan(metrics, (fraction) => options.onProgress?.(0.05 + fraction * 0.25));
  throwIfAborted(options.signal);
  const maxPages = options.maxPages ?? MAX_PAGES;
  if (document.pageCount > maxPages) {
    throw new ToolError(s.tooManyPages(maxPages), { detail: s.tooManyPagesDetail });
  }
  if (!options.allowMissing && document.missing().length > 0) {
    throw cannotWrite(document.missing(), options);
  }
  let drawn = 0;
  const counted = (function* () {
    for (const page of document.pages) {
      drawn += 1;
      if (drawn > maxPages) {
        throw new ToolError(s.tooManyPages(maxPages), { detail: s.tooManyPagesDetail });
      }
      yield page;
    }
    // A PDF has at least one page; an empty plan gives one blank page, and says so.
    if (drawn === 0) {
      drawn = 1;
      yield { back: [], items: [] };
    }
  })();
  const bytes = await drawLayout(
    { pages: counted, count: document.pageCount, outline: document.outline ?? [], images: [] },
    document.size ? { ...setup, ...document.size } : setup,
    fonts,
    fontkit,
    options,
  );
  const missing = [...document.missing()];
  if (!options.allowMissing && missing.length > 0) throw cannotWrite(missing, options);
  return { bytes, pages: drawn, missing };
}
