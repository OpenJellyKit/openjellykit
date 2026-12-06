/* eslint-disable toolbox/no-hardcoded-strings -- PDF dictionary keys and font file names, not text anyone reads; every message is in strings.ts. */
/**
 * Slides drawn into a PDF with pdf-lib: one page per slide at the slide's
 * own size, with real, selectable text in Liberation Sans (through
 * pdf-compose's fonts and metrics), and optional pages of speaker notes.
 * pdf-lib is synchronous inside: call this from a worker.
 */
import type { PDFDocument, PDFFont, PDFImage, PDFName, PDFOperator, PDFPage } from 'pdf-lib';
import type * as PdfLib from 'pdf-lib';
import {
  checkDocument,
  drawImageInBox,
  embedImage,
  fontkitMetrics,
  openFont,
  SANS_FILES,
  type Block,
  type Face,
  type FontkitFont,
  type FontkitModule,
  type FontLoader,
  type FontMetrics,
} from '@/engines/pdf-compose';
import { formatNumber } from '@/lib/format';
import { throwIfAborted, ToolError } from '@/lib/errors';
import { count } from './text-read';
import type {
  FeatureCounts,
  ImageFormat,
  ImageRef,
  Paint,
  Placement,
  ShapePath,
  Slide,
  SlideItem,
  Stroke,
  TableItem,
  TextFrame,
} from './model';
import type { Presentation } from './reader';
import { s } from './strings';
import { layoutText, type PlacedPiece } from './text-layout';

/** Most slides converted in one go. */
export const MAX_SELECTED_SLIDES = 1_000;
/** Most pages one PDF may have, notes included. */
export const MAX_OUTPUT_PAGES = 5_000;

export type NotesPlacement = 'none' | 'after' | 'end';

export type PdfOptions = {
  /** Slides to draw, by position from 0, in the order wanted. */
  slides: readonly number[];
  notes: NotesPlacement;
  /** The heading of a slide's notes page ("Notes on slide 3"). */
  notesHeading: (slideNumber: number) => string;
  /** Returns a Liberation Sans file by name, as pdf-compose's `loadVendorFont` does. */
  loadFont: FontLoader;
  /**
   * Turns a picture pdf-lib cannot embed (GIF, BMP, TIFF, WebP) into PNG
   * bytes, or null when it cannot. Without it such pictures are counted and
   * left out.
   */
  convertImage?: (bytes: Uint8Array, format: ImageFormat) => Promise<Uint8Array | null>;
  title?: string;
  signal?: AbortSignal;
  /** 0 to 1 over the slides. */
  onProgress?: (fraction: number) => void;
};

export type SlideReport = { slide: number; features: FeatureCounts };

export type PdfResult = {
  bytes: Uint8Array;
  pages: number;
  /** What each converted slide holds that was not drawn, or not drawn as it is. */
  slides: SlideReport[];
  /** What applies to the whole presentation (embedded fonts). */
  deck: FeatureCounts;
  /** Characters no font could draw (the first 40), left out of the PDF. */
  missing: string[];
};

type Matrix = [number, number, number, number, number, number];

/** `first`, then `second`: the matrix applying both, in PDF's convention. */
function then(first: Matrix, second: Matrix): Matrix {
  const [a, b, c, d, e, f] = first;
  const [A, B, C, D, E, F] = second;
  return [
    a * A + b * C,
    a * B + b * D,
    c * A + d * C,
    c * B + d * D,
    e * A + f * C + E,
    e * B + f * D + F,
  ];
}

/**
 * Maps a box's own coordinates (origin bottom-left, y up, width × height)
 * to the page: mirrored, turned clockwise about its centre, and placed.
 */
export function placementMatrix(
  box: { x: number; y: number; width: number; height: number },
  rotation: number,
  flipH: boolean,
  flipV: boolean,
  pageHeight: number,
): Matrix {
  const { width: w, height: h } = box;
  const radians = (rotation * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  let m: Matrix = [1, 0, 0, -1, 0, h]; // y up to y down
  m = then(m, [flipH ? -1 : 1, 0, 0, flipV ? -1 : 1, flipH ? w : 0, flipV ? h : 0]);
  m = then(m, [1, 0, 0, 1, -w / 2, -h / 2]);
  m = then(m, [cos, sin, -sin, cos, 0, 0]);
  m = then(m, [1, 0, 0, 1, box.x + w / 2, box.y + h / 2]);
  return then(m, [1, 0, 0, -1, 0, pageHeight]);
}

type Fonts = {
  metrics: FontMetrics;
  font(face: Face): Promise<PDFFont>;
  ensure(faces: Iterable<Face>): Promise<void>;
};

const SANS: readonly Face[] = ['sans', 'sans-bold', 'sans-italic', 'sans-bold-italic'];

function facesOf(frame: TextFrame | null, into: Set<Face>): void {
  if (!frame) return;
  for (const paragraph of frame.paragraphs) {
    const styles = paragraph.runs.map((run) => ({ bold: run.bold, italic: run.italic }));
    if (paragraph.bullet) styles.push({ bold: paragraph.bullet.bold, italic: false });
    for (const style of styles) {
      into.add(
        style.bold && style.italic
          ? 'sans-bold-italic'
          : style.bold
            ? 'sans-bold'
            : style.italic
              ? 'sans-italic'
              : 'sans',
      );
    }
  }
}

function slideFaces(slide: Slide): Set<Face> {
  const faces = new Set<Face>(['sans']);
  for (const item of slide.items) {
    if (item.kind === 'shape') facesOf(item.text, faces);
    else if (item.kind === 'table')
      for (const row of item.rows) for (const cell of row.cells) facesOf(cell.text, faces);
  }
  return faces;
}

function slideTexts(slide: Slide): string[] {
  const texts: string[] = [...slide.notes];
  const add = (frame: TextFrame | null) => {
    for (const paragraph of frame?.paragraphs ?? [])
      for (const run of paragraph.runs) texts.push(run.text);
  };
  for (const item of slide.items) {
    if (item.kind === 'shape') add(item.text);
    else if (item.kind === 'table')
      for (const row of item.rows) for (const cell of row.cells) add(cell.text);
  }
  return texts;
}

async function makeFonts(
  pdf: PDFDocument,
  fontkit: FontkitModule,
  loadFont: FontLoader,
  signal?: AbortSignal,
): Promise<Fonts> {
  const { StandardFonts } = await import('pdf-lib');
  const opened: Partial<Record<Face, FontkitFont>> = {};
  const bytes: Partial<Record<Face, Uint8Array>> = {};
  const embedded = new Map<Face, PDFFont>();
  const standard: Partial<Record<Face, string>> = {
    mono: StandardFonts.Courier,
    'mono-bold': StandardFonts.CourierBold,
    'mono-italic': StandardFonts.CourierOblique,
    'mono-bold-italic': StandardFonts.CourierBoldOblique,
  };
  // Ligatures off, so each character draws as the glyph that was measured.
  const features = { liga: false, clig: false, dlig: false, calt: false, rlig: false };
  const fonts: Fonts = {
    metrics: fontkitMetrics(opened),
    async ensure(faces) {
      let added = false;
      for (const face of faces) {
        if (!SANS.includes(face) || opened[face]) continue;
        let data: Uint8Array;
        try {
          data = await loadFont(SANS_FILES[face as keyof typeof SANS_FILES]);
        } catch (cause) {
          throwIfAborted(signal);
          throw cause;
        }
        bytes[face] = data;
        opened[face] = openFont(fontkit, data);
        added = true;
      }
      if (added) fonts.metrics = fontkitMetrics(opened);
    },
    async font(face) {
      let font = embedded.get(face);
      if (font) return font;
      const name = standard[face];
      font = name
        ? await pdf.embedFont(name)
        : await pdf.embedFont(bytes[face] ?? (bytes.sans as Uint8Array), {
            subset: true,
            features,
          });
      embedded.set(face, font);
      return font;
    },
  };
  return fonts;
}

type Ops = typeof PdfLib;

type Drawing = {
  lib: Ops;
  pdf: PDFDocument;
  page: PDFPage;
  pageHeight: number;
  fonts: Fonts;
  images: Map<string, PDFImage | null>;
  states: Map<string, PDFName>;
  features: FeatureCounts;
  missing: Set<string>;
  convertImage: PdfOptions['convertImage'];
};

/** A graphics state with this opacity on the current page, made once per page. */
function opacity(drawing: Drawing, fillAlpha: number, strokeAlpha: number): PDFOperator | null {
  if (fillAlpha >= 1 && strokeAlpha >= 1) return null;
  const key = `${fillAlpha.toFixed(3)}/${strokeAlpha.toFixed(3)}`;
  let name = drawing.states.get(key);
  if (!name) {
    const dict = drawing.pdf.context.obj({ Type: 'ExtGState', ca: fillAlpha, CA: strokeAlpha });
    name = drawing.page.node.newExtGState('GS', drawing.pdf.context.register(dict));
    drawing.states.set(key, name);
  }
  return drawing.lib.setGraphicsState(name);
}

function pathOperators(lib: Ops, shape: ShapePath, height: number): PDFOperator[] {
  const ops: PDFOperator[] = [];
  for (const command of shape.commands) {
    if (command.op === 'M') ops.push(lib.moveTo(command.x, height - command.y));
    else if (command.op === 'L') ops.push(lib.lineTo(command.x, height - command.y));
    else if (command.op === 'C') {
      ops.push(
        lib.appendBezierCurve(
          command.x1,
          height - command.y1,
          command.x2,
          height - command.y2,
          command.x,
          height - command.y,
        ),
      );
    } else ops.push(lib.closePath());
  }
  return ops;
}

function arrowHead(
  lib: Ops,
  shape: ShapePath,
  atEnd: boolean,
  stroke: Stroke,
  height: number,
): PDFOperator[] {
  const points = shape.commands.flatMap((command) =>
    command.op === 'Z'
      ? []
      : command.op === 'C'
        ? [
            [command.x2, command.y2],
            [command.x, command.y],
          ]
        : [[command.x, command.y]],
  ) as [number, number][];
  if (points.length < 2) return [];
  const [tip, from] = atEnd
    ? [points[points.length - 1] as [number, number], points[points.length - 2] as [number, number]]
    : [points[0] as [number, number], points[1] as [number, number]];
  const kind = atEnd ? stroke.tail : stroke.head;
  if (kind === 'none') return [];
  const length = Math.hypot(tip[0] - from[0], tip[1] - from[1]);
  if (length === 0) return [];
  const ux = (tip[0] - from[0]) / length;
  const uy = (tip[1] - from[1]) / length;
  const size = Math.max(3 * stroke.width, 4);
  const back: [number, number] = [tip[0] - ux * size, tip[1] - uy * size];
  const side: [number, number] = [-uy * size * 0.5, ux * size * 0.5];
  const y = (value: number) => height - value;
  if (kind === 'oval') {
    const r = size / 2;
    const k = r * 0.5523;
    const [cx, cy] = [tip[0], y(tip[1])];
    return [
      lib.moveTo(cx + r, cy),
      lib.appendBezierCurve(cx + r, cy + k, cx + k, cy + r, cx, cy + r),
      lib.appendBezierCurve(cx - k, cy + r, cx - r, cy + k, cx - r, cy),
      lib.appendBezierCurve(cx - r, cy - k, cx - k, cy - r, cx, cy - r),
      lib.appendBezierCurve(cx + k, cy - r, cx + r, cy - k, cx + r, cy),
      lib.closePath(),
      lib.fill(),
    ];
  }
  if (kind === 'diamond') {
    const middle: [number, number] = [tip[0] - (ux * size) / 2, tip[1] - (uy * size) / 2];
    return [
      lib.moveTo(tip[0], y(tip[1])),
      lib.lineTo(middle[0] + side[0], y(middle[1] + side[1])),
      lib.lineTo(back[0], y(back[1])),
      lib.lineTo(middle[0] - side[0], y(middle[1] - side[1])),
      lib.closePath(),
      lib.fill(),
    ];
  }
  return [
    lib.moveTo(tip[0], y(tip[1])),
    lib.lineTo(back[0] + side[0], y(back[1] + side[1])),
    lib.lineTo(back[0] - side[0], y(back[1] - side[1])),
    lib.closePath(),
    lib.fill(),
  ];
}

function rgbOf(paint: Paint): [number, number, number] {
  return [paint.rgb[0], paint.rgb[1], paint.rgb[2]];
}

/** Fills and strokes outlines in the current (box) coordinates. */
function drawPaths(
  drawing: Drawing,
  paths: readonly ShapePath[],
  height: number,
  fill: Paint | null,
  stroke: Stroke | null,
): void {
  const { lib, page } = drawing;
  const ops: PDFOperator[] = [];
  const state = opacity(drawing, fill?.alpha ?? 1, stroke?.paint.alpha ?? 1);
  if (state) ops.push(state);
  if (fill) ops.push(lib.setFillingRgbColor(...rgbOf(fill)));
  if (stroke)
    ops.push(lib.setStrokingRgbColor(...rgbOf(stroke.paint)), lib.setLineWidth(stroke.width));
  for (const shape of paths) {
    const doFill = fill !== null && shape.fill;
    const doStroke = stroke !== null && shape.stroke;
    if (!doFill && !doStroke) continue;
    ops.push(...pathOperators(lib, shape, height));
    ops.push(doFill && doStroke ? lib.fillAndStroke() : doFill ? lib.fill() : lib.stroke());
    if (stroke && doStroke && (stroke.head !== 'none' || stroke.tail !== 'none')) {
      ops.push(lib.setFillingRgbColor(...rgbOf(stroke.paint)));
      ops.push(
        ...arrowHead(lib, shape, false, stroke, height),
        ...arrowHead(lib, shape, true, stroke, height),
      );
      if (fill) ops.push(lib.setFillingRgbColor(...rgbOf(fill)));
    }
  }
  page.pushOperators(lib.pushGraphicsState(), ...ops, lib.popGraphicsState());
}

const PDF_LIB_FORMATS = new Set<ImageFormat>(['png', 'jpeg']);

function pngSize(bytes: Uint8Array): { width: number; height: number } {
  if (bytes.byteLength < 24) return { width: 0, height: 0 };
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

/** The embedded picture, or null (counted) when it cannot be drawn. */
async function pictureFor(drawing: Drawing, image: ImageRef): Promise<PDFImage | null> {
  if (drawing.images.has(image.key)) {
    const cached = drawing.images.get(image.key) ?? null;
    if (!cached)
      count(
        drawing.features,
        PDF_LIB_FORMATS.has(image.format) ? 'damagedPicture' : 'otherPicture',
      );
    return cached;
  }
  let data = image.bytes;
  let format = image.format;
  if (!PDF_LIB_FORMATS.has(format)) {
    const converted = drawing.convertImage
      ? await drawing.convertImage(image.bytes, image.format).catch(() => null)
      : null;
    if (!converted) {
      drawing.images.set(image.key, null);
      count(drawing.features, 'otherPicture');
      return null;
    }
    data = converted;
    format = 'png';
  }
  let embedded: PDFImage | null = null;
  try {
    const size = format === 'png' ? pngSize(data) : { width: 0, height: 0 };
    embedded = await embedImage(drawing.pdf, {
      data,
      format: format === 'png' ? 'png' : 'jpeg',
      pixelWidth: size.width,
      pixelHeight: size.height,
    });
  } catch (cause) {
    if (!(cause instanceof ToolError)) throw cause;
    count(drawing.features, 'damagedPicture');
  }
  drawing.images.set(image.key, embedded);
  return embedded;
}

async function drawText(
  drawing: Drawing,
  pieces: readonly PlacedPiece[],
  height: number,
): Promise<void> {
  const { lib, page } = drawing;
  for (const piece of pieces) {
    const font = await drawing.fonts.font(piece.face);
    const color = lib.rgb(...rgbOf(piece.paint));
    const y = height - piece.y;
    page.drawText(piece.text, {
      x: piece.x,
      y,
      size: piece.size,
      font,
      color,
      ...(piece.paint.alpha < 1 ? { opacity: piece.paint.alpha } : {}),
    });
    const thickness = Math.max(0.4, piece.size * 0.06);
    if (piece.underline) {
      page.drawLine({
        start: { x: piece.x, y: y - piece.size * 0.11 },
        end: { x: piece.x + piece.width, y: y - piece.size * 0.11 },
        thickness,
        color,
      });
    }
    if (piece.strike) {
      page.drawLine({
        start: { x: piece.x, y: y + piece.size * 0.28 },
        end: { x: piece.x + piece.width, y: y + piece.size * 0.28 },
        thickness,
        color,
      });
    }
  }
}

function enter(drawing: Drawing, matrix: Matrix): void {
  drawing.page.pushOperators(
    drawing.lib.pushGraphicsState(),
    drawing.lib.concatTransformationMatrix(...matrix),
  );
}

function leave(drawing: Drawing): void {
  drawing.page.pushOperators(drawing.lib.popGraphicsState());
}

/** Lays out and draws a text frame in a placed box, turned with it (and for vertical text, a quarter more). */
async function drawFrame(drawing: Drawing, frame: TextFrame, placement: Placement): Promise<void> {
  const quarter = frame.rotation !== 0;
  const width = quarter ? placement.height : placement.width;
  const height = quarter ? placement.width : placement.height;
  const box = {
    x: placement.x + (placement.width - width) / 2,
    y: placement.y + (placement.height - height) / 2,
    width,
    height,
  };
  const turn = placement.rotation + (placement.flipV ? 180 : 0) + frame.rotation;
  const layout = layoutText(frame, width, height, drawing.fonts.metrics);
  for (const character of layout.missing) drawing.missing.add(character);
  enter(drawing, placementMatrix(box, turn, false, false, drawing.pageHeight));
  await drawText(drawing, layout.pieces, height);
  leave(drawing);
}

async function drawImageClipped(
  drawing: Drawing,
  image: PDFImage,
  width: number,
  height: number,
  clip: readonly ShapePath[] | null,
  crop: { left: number; top: number; right: number; bottom: number },
): Promise<void> {
  const { lib, page } = drawing;
  const visibleW = 1 - crop.left - crop.right;
  const visibleH = 1 - crop.top - crop.bottom;
  if (visibleW <= 0.001 || visibleH <= 0.001 || width <= 0 || height <= 0) return;
  const fullW = width / visibleW;
  const fullH = height / visibleH;
  const clipOps = clip
    ? clip.flatMap((shape) => pathOperators(lib, { ...shape, commands: shape.commands }, height))
    : [
        lib.moveTo(0, 0),
        lib.lineTo(width, 0),
        lib.lineTo(width, height),
        lib.lineTo(0, height),
        lib.closePath(),
      ];
  page.pushOperators(lib.pushGraphicsState(), ...clipOps, lib.clip(), lib.endPath());
  await drawImageInBox(page, image, {
    x: -crop.left * fullW,
    y: -crop.bottom * fullH,
    width: fullW,
    height: fullH,
  });
  page.pushOperators(lib.popGraphicsState());
}

async function drawItem(drawing: Drawing, item: SlideItem): Promise<void> {
  const { placement } = item;
  if (item.kind === 'table') {
    await drawTable(drawing, item);
    return;
  }
  const matrix = placementMatrix(
    placement,
    placement.rotation,
    placement.flipH,
    placement.flipV,
    drawing.pageHeight,
  );
  if (item.kind === 'picture') {
    const image = await pictureFor(drawing, item.image);
    enter(drawing, matrix);
    if (image)
      await drawImageClipped(
        drawing,
        image,
        placement.width,
        placement.height,
        item.clip,
        item.crop,
      );
    if (item.stroke) {
      const outline = item.clip ?? [
        {
          commands: [
            { op: 'M' as const, x: 0, y: 0 },
            { op: 'L' as const, x: placement.width, y: 0 },
            { op: 'L' as const, x: placement.width, y: placement.height },
            { op: 'L' as const, x: 0, y: placement.height },
            { op: 'Z' as const },
          ],
          fill: false,
          stroke: true,
        },
      ];
      drawPaths(drawing, outline, placement.height, null, item.stroke);
    }
    leave(drawing);
    return;
  }
  if (item.paths) {
    enter(drawing, matrix);
    if (item.imageFill) {
      const image = await pictureFor(drawing, item.imageFill);
      if (image) {
        await drawImageClipped(drawing, image, placement.width, placement.height, item.paths, {
          left: 0,
          top: 0,
          right: 0,
          bottom: 0,
        });
      }
    }
    drawPaths(
      drawing,
      item.paths,
      placement.height,
      item.imageFill ? null : item.fill,
      item.stroke,
    );
    leave(drawing);
  }
  if (item.text) await drawFrame(drawing, item.text, placement);
}

async function drawTable(drawing: Drawing, table: TableItem): Promise<void> {
  const { placement } = table;
  const xs = [0];
  for (const width of table.columns) xs.push((xs[xs.length - 1] as number) + width);
  // Rows grow to fit their text, as PowerPoint's do.
  const heights = table.rows.map((row) => {
    let needed = row.height;
    for (const cell of row.cells) {
      if (cell.rowSpan !== 1) continue;
      const width = (xs[cell.column + cell.columnSpan] as number) - (xs[cell.column] as number);
      const layout = layoutText(
        { ...cell.text, wrap: true },
        width,
        Number.POSITIVE_INFINITY,
        drawing.fonts.metrics,
      );
      needed = Math.max(
        needed,
        layout.contentHeight + cell.text.insets.top + cell.text.insets.bottom,
      );
    }
    return needed;
  });
  const ys = [0];
  for (const height of heights) ys.push((ys[ys.length - 1] as number) + height);
  const totalHeight = ys[ys.length - 1] as number;
  const box = {
    x: placement.x,
    y: placement.y,
    width: xs[xs.length - 1] as number,
    height: totalHeight,
  };
  const matrix = placementMatrix(box, placement.rotation, false, false, drawing.pageHeight);
  const cells = table.rows.flatMap((row, rowIndex) =>
    row.cells.map((cell) => {
      const left = xs[cell.column] as number;
      const right = xs[cell.column + cell.columnSpan] as number;
      const top = ys[rowIndex] as number;
      const bottom = ys[Math.min(ys.length - 1, rowIndex + cell.rowSpan)] as number;
      return { cell, left, right, top, bottom };
    }),
  );
  enter(drawing, matrix);
  const rect = (left: number, top: number, right: number, bottom: number): ShapePath => ({
    commands: [
      { op: 'M', x: left, y: top },
      { op: 'L', x: right, y: top },
      { op: 'L', x: right, y: bottom },
      { op: 'L', x: left, y: bottom },
      { op: 'Z' },
    ],
    fill: true,
    stroke: false,
  });
  for (const { cell, left, right, top, bottom } of cells) {
    if (cell.fill)
      drawPaths(drawing, [rect(left, top, right, bottom)], totalHeight, cell.fill, null);
  }
  for (const { cell, left, right, top, bottom } of cells) {
    if (cell.text.paragraphs.length === 0) continue;
    const layout = layoutText(
      { ...cell.text, wrap: true },
      right - left,
      bottom - top,
      drawing.fonts.metrics,
    );
    for (const character of layout.missing) drawing.missing.add(character);
    const shifted = layout.pieces.map((piece) => ({
      ...piece,
      x: piece.x + left,
      y: piece.y + top,
    }));
    await drawText(drawing, shifted, totalHeight);
  }
  const line = (x1: number, y1: number, x2: number, y2: number): ShapePath => ({
    commands: [
      { op: 'M', x: x1, y: y1 },
      { op: 'L', x: x2, y: y2 },
    ],
    fill: false,
    stroke: true,
  });
  for (const { cell, left, right, top, bottom } of cells) {
    const { borders } = cell;
    if (borders.top)
      drawPaths(drawing, [line(left, top, right, top)], totalHeight, null, borders.top);
    if (borders.bottom)
      drawPaths(drawing, [line(left, bottom, right, bottom)], totalHeight, null, borders.bottom);
    if (borders.left)
      drawPaths(drawing, [line(left, top, left, bottom)], totalHeight, null, borders.left);
    if (borders.right)
      drawPaths(drawing, [line(right, top, right, bottom)], totalHeight, null, borders.right);
  }
  leave(drawing);
}

async function drawBackground(
  drawing: Drawing,
  slide: Slide,
  width: number,
  height: number,
): Promise<void> {
  const background = slide.background;
  if (!background) return;
  if ('paint' in background) {
    drawing.page.drawRectangle({
      x: 0,
      y: 0,
      width,
      height,
      color: drawing.lib.rgb(...rgbOf(background.paint)),
    });
    return;
  }
  drawing.page.drawRectangle({ x: 0, y: 0, width, height, color: drawing.lib.rgb(1, 1, 1) });
  const image = await pictureFor(drawing, background.image);
  if (image) await drawImageInBox(drawing.page, image, { x: 0, y: 0, width, height });
}

const NOTES_MARGIN = 48;

/** Speaker notes as a text frame: a bold heading, then one paragraph per notes paragraph. */
function notesFrame(heading: string, notes: readonly string[], size: number): TextFrame {
  const paint: Paint = { rgb: [0.1, 0.1, 0.1], alpha: 1 };
  const run = (text: string, bold: boolean, at: number) => ({
    text,
    size: at,
    bold,
    italic: false,
    mono: false,
    underline: false,
    strike: false,
    paint,
    baseline: 0,
  });
  const paragraph = (text: string, bold: boolean, at: number) => ({
    runs: [run(text, bold, at)],
    align: 'left' as const,
    marginLeft: 0,
    indent: 0,
    bullet: null,
    lineSpacing: { lines: 1.1 },
    spaceBefore: { points: 0 },
    spaceAfter: { points: at * 0.5 },
    endSize: at,
  });
  return {
    paragraphs: [
      paragraph(heading, true, size * 1.3),
      ...notes.map((text) => paragraph(text, false, size)),
    ],
    insets: { left: 0, top: 0, right: 0, bottom: 0 },
    anchor: 'top',
    wrap: true,
    fontScale: 1,
    spacingReduction: 0,
    rotation: 0,
  };
}

/** Adds the notes of one slide on as many pages (of the slide's size) as they need. */
async function drawNotes(
  drawing: Omit<Drawing, 'page' | 'states'>,
  heading: string,
  notes: readonly string[],
  width: number,
  height: number,
  addPage: () => PDFPage,
): Promise<void> {
  const columnWidth = Math.max(72, width - 2 * NOTES_MARGIN);
  const columnHeight = Math.max(72, height - 2 * NOTES_MARGIN);
  const size = Math.max(9, Math.min(14, height / 40));
  const layout = layoutText(
    notesFrame(heading, notes, size),
    columnWidth,
    Number.POSITIVE_INFINITY,
    drawing.fonts.metrics,
  );
  for (const character of layout.missing) drawing.missing.add(character);
  const pages = new Map<number, PlacedPiece[]>();
  for (const piece of layout.pieces) {
    const index = Math.max(0, Math.floor((piece.y + piece.size * 0.25) / columnHeight));
    const list = pages.get(index) ?? [];
    list.push({ ...piece, y: piece.y - index * columnHeight });
    pages.set(index, list);
  }
  const last = Math.max(0, ...pages.keys());
  for (let index = 0; index <= last; index += 1) {
    const page = addPage();
    const pageDrawing: Drawing = { ...drawing, page, pageHeight: height, states: new Map() };
    enter(pageDrawing, [1, 0, 0, 1, NOTES_MARGIN, NOTES_MARGIN]);
    await drawText(pageDrawing, pages.get(index) ?? [], columnHeight);
    leave(pageDrawing);
  }
}

/**
 * Draws the chosen slides into a new PDF. Throws ToolError for selections
 * over the limit, text in scripts that need shaping, and fonts that cannot
 * be loaded; everything that is not drawn is counted in the result instead.
 */
export async function presentationToPdf(
  presentation: Presentation,
  options: PdfOptions,
): Promise<PdfResult> {
  const { signal } = options;
  if (options.slides.length === 0) throw new ToolError(s.noSlides);
  if (options.slides.length > MAX_SELECTED_SLIDES) {
    throw new ToolError(s.tooManySelected(formatNumber(MAX_SELECTED_SLIDES, 0)));
  }
  const lib = await import('pdf-lib');
  const fontkit = (await import('@pdf-lib/fontkit')).default as unknown as FontkitModule;
  throwIfAborted(signal);
  const pdf = await lib.PDFDocument.create();
  pdf.registerFontkit(fontkit as Parameters<PDFDocument['registerFontkit']>[0]);
  if (options.title) pdf.setTitle(options.title, { showInWindowTitleBar: true });

  const fonts = await makeFonts(pdf, fontkit, options.loadFont, signal);
  await fonts.ensure(['sans']);
  const { width, height } = presentation;
  const images = new Map<string, PDFImage | null>();
  const missing = new Set<string>();
  const reports: SlideReport[] = [];
  const deferredNotes: { slide: number; notes: string[] }[] = [];
  const setup = {
    width,
    height,
    margins: { top: 0, right: 0, bottom: 0, left: 0 },
    fontSize: 12,
    lineHeight: 1.2,
  };
  let pages = 0;
  const addPage = () => {
    pages += 1;
    if (pages > MAX_OUTPUT_PAGES)
      throw new ToolError(s.tooManyPages(formatNumber(MAX_OUTPUT_PAGES, 0)));
    return pdf.addPage([width, height]);
  };
  const base = {
    lib,
    pdf,
    pageHeight: height,
    fonts,
    images,
    missing,
    convertImage: options.convertImage,
  };

  for (let position = 0; position < options.slides.length; position += 1) {
    throwIfAborted(signal);
    const index = options.slides[position] as number;
    const slide = presentation.readSlide(index, { notes: options.notes !== 'none' });
    // Scripts that need shaping are refused, with pdf-compose's own words.
    const blocks: Block[] = slideTexts(slide).map((text) => ({
      type: 'paragraph',
      inlines: [{ text }],
    }));
    checkDocument(blocks, setup);
    await fonts.ensure(slideFaces(slide));
    if (slide.notes.length > 0) await fonts.ensure(['sans-bold']);

    const features: FeatureCounts = { ...slide.features };
    const drawing: Drawing = { ...base, page: addPage(), states: new Map(), features };
    await drawBackground(drawing, slide, width, height);
    for (const item of slide.items) await drawItem(drawing, item);
    reports.push({ slide: index + 1, features });

    if (slide.notes.length > 0) {
      if (options.notes === 'after') {
        await drawNotes(
          { ...base, features },
          options.notesHeading(index + 1),
          slide.notes,
          width,
          height,
          addPage,
        );
      } else if (options.notes === 'end')
        deferredNotes.push({ slide: index + 1, notes: slide.notes });
    }
    options.onProgress?.((position + 1) / options.slides.length);
  }
  for (const { slide, notes } of deferredNotes) {
    throwIfAborted(signal);
    await drawNotes(
      { ...base, features: {} },
      options.notesHeading(slide),
      notes,
      width,
      height,
      addPage,
    );
  }
  throwIfAborted(signal);
  const bytes = await pdf.save();
  return {
    bytes,
    pages,
    slides: reports,
    deck: { ...presentation.features },
    missing: [...missing].slice(0, 40),
  };
}
