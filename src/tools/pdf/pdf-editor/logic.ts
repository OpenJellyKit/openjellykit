import { smoothPoints, thinPoints } from '@/engines/ink-strokes';
import {
  checkMark,
  clampMark,
  isUsable,
  markBetween,
  markToBox,
  MIN_MARK,
  type Mark,
  type Point,
  type Size,
} from '@/engines/page-marks';
import { readGeometry } from '@/engines/pdf-page-geometry';
import { openPdf, pdfFileName, savePdf } from '@/engines/pdf-pages';
import {
  displaySize,
  toPageSpace,
  type PageBox,
  type RasterText,
  type TextRasterizer,
} from '@/engines/pdf-stamp';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/*
 * One rule holds the editor together: an edit is turned into a short list of
 * things to draw (`drawingOf`), in points on the page as it is shown, and that
 * one list is what the preview paints as SVG and what `editPdf` writes into
 * the file. Nothing is laid out twice, so what is saved is what was seen.
 */

/* ------------------------------------------------------------------------ */
/* Edits                                                                     */
/* ------------------------------------------------------------------------ */

export type Face = 'sans' | 'serif' | 'mono';
export type HighlightColor = 'yellow' | 'green' | 'pink' | 'blue';

type Placed = {
  id: string;
  /** One-based. */
  page: number;
  /** Where it is, in fractions of the page as shown. */
  mark: Mark;
};

export type TextNote = Placed & {
  kind: 'text';
  text: string;
  face: Face;
  /** Points. */
  size: number;
  bold: boolean;
  /** `#rrggbb`. */
  color: string;
  /** True until its width is set by hand: the box is as wide as its text, up to the page's edge. */
  auto: boolean;
};
export type Highlight = Placed & { kind: 'highlight'; color: HighlightColor };
export type Ink = Placed & {
  kind: 'ink';
  /** The line, in fractions of its own mark, so it moves and stretches with it. */
  points: readonly Point[];
  color: string;
  /** Points. */
  width: number;
};
export type Outline = Placed & {
  kind: 'rect' | 'ellipse';
  color: string;
  width: number;
  /** `#rrggbb`, or null for no fill. */
  fill: string | null;
};
export type Segment = Placed & {
  kind: 'line' | 'arrow';
  /** Its two ends, in fractions of its own mark. An arrow points at `to`. */
  from: Point;
  to: Point;
  color: string;
  width: number;
};
export type Whiteout = Placed & { kind: 'whiteout'; color: string };

export type Annotation = TextNote | Highlight | Ink | Outline | Segment | Whiteout;
export type Kind = Annotation['kind'];
/** An edit before it has a page and a name. */
export type Draft =
  | Omit<TextNote, 'id' | 'page'>
  | Omit<Highlight, 'id' | 'page'>
  | Omit<Ink, 'id' | 'page'>
  | Omit<Outline, 'id' | 'page'>
  | Omit<Segment, 'id' | 'page'>
  | Omit<Whiteout, 'id' | 'page'>;

/** Most edits on one document. */
export const MOST_EDITS = 2000;
/** Longest text in one box, in UTF-16 units. */
export const MOST_TEXT = 5000;
/** Points kept in one drawn line. */
export const MOST_INK_POINTS = 4000;

/** Highlighter inks. They are laid on with `HIGHLIGHT_OPACITY` and darken what is under them. */
export const HIGHLIGHTS: Record<HighlightColor, string> = {
  yellow: '#ffd400',
  green: '#35d45a',
  pink: '#ff5aa0',
  blue: '#33aaff',
};
export const HIGHLIGHT_OPACITY = 0.45;

/** The inks offered for text, lines and outlines. Any `#rrggbb` is taken. */
export const INKS = ['#111111', '#d92d20', '#1d4ed8', '#15803d', '#f59e0b'] as const;
/** The colours offered for covering and filling. */
export const COVERS = ['#ffffff', '#fffbeb', '#fde68a', '#111111'] as const;

const HEX = /^#[0-9a-f]{6}$/i;

const clamp = (value: number, low: number, high: number) =>
  Math.min(Math.max(value, low), Math.max(low, high));
const finite = (...values: number[]) => values.every((value) => Number.isFinite(value));

/* ------------------------------------------------------------------------ */
/* Fonts and measuring                                                       */
/* ------------------------------------------------------------------------ */

export type FontKey = Face | `${Face}-bold`;

/** One standard font's measures, in units of the text size (multiply by the size in points). */
export type FontMeasures = {
  /** The advance of every character the font can write. */
  widths: Record<string, number>;
};
export type FontTable = Record<FontKey, FontMeasures>;

/** PDF's names for the fonts every reader has; nothing is embedded but the name. */
const STANDARD_NAMES: Record<FontKey, string> = {
  sans: code`Helvetica`,
  'sans-bold': code`Helvetica-Bold`,
  serif: code`Times-Roman`,
  'serif-bold': code`Times-Bold`,
  mono: code`Courier`,
  'mono-bold': code`Courier-Bold`,
};
const FONT_KEYS = Object.keys(STANDARD_NAMES) as FontKey[];

export const fontKey = (face: Face, bold: boolean): FontKey => (bold ? `${face}-bold` : face);

/** The last code point Windows-1252, which the standard fonts are written in, reaches (™). */
const LAST_STANDARD = 0x2122;

/**
 * Reads, from pdf-lib itself, the advance of every character each standard
 * font can write. The same figures place the text in the saved file, so a line
 * measured with this table ends exactly where it will end in the PDF.
 */
export async function readFontTable(): Promise<FontTable> {
  const { PDFDocument } = await import('pdf-lib');
  const document = await PDFDocument.create();
  const table = {} as FontTable;
  for (const key of FONT_KEYS) {
    const font = document.embedStandardFont(STANDARD_NAMES[key] as never);
    const widths: Record<string, number> = {};
    for (let point = 0x20; point <= LAST_STANDARD; point += 1) {
      // Control codes between the two Latin blocks are not characters.
      if (point >= 0x7f && point <= 0x9f) continue;
      const char = String.fromCodePoint(point);
      try {
        widths[char] = font.widthOfTextAtSize(char, 1000) / 1000;
      } catch {
        // The font has no such character: it is drawn with a font of the device instead.
      }
    }
    table[key] = { widths };
  }
  return table;
}

export type Measure = {
  /** Whether the standard fonts can write this one character. */
  standard(char: string): boolean;
  /** Advance in points of text the standard fonts can write. */
  font(text: string, face: Face, bold: boolean, size: number): number;
  /** Advance in points of any other text, as a font of the device draws it. */
  device(text: string, face: Face, bold: boolean, size: number): number;
};

/** A measure from the fonts' table and a way to measure what they cannot write. */
export function measureWith(table: FontTable, device: Measure['device']): Measure {
  const all = table.sans.widths;
  return {
    standard: (char) => Object.hasOwn(all, char),
    font(text, face, bold, size) {
      const { widths } = table[fontKey(face, bold)];
      let total = 0;
      for (const char of text) total += widths[char] ?? 0;
      return total * size;
    },
    device,
  };
}

/* ------------------------------------------------------------------------ */
/* Text                                                                      */
/* ------------------------------------------------------------------------ */

/** Line height, as a multiple of the text size. */
export const LINE_HEIGHT = 1.2;
/** Space between a text box's edge and its text, in points. */
export const TEXT_PAD = { x: 3, y: 2 } as const;
export const MIN_TEXT_SIZE = 6;
export const MAX_TEXT_SIZE = 96;

/*
 * Where the first baseline sits under the top of its line, as a share of the
 * text size: where a browser puts it for the matching font at this line
 * height, so text does not jump when typing ends.
 */
const FIRST_BASELINE: Record<Face, number> = { sans: 0.95, serif: 0.94, mono: 0.87 };

const RTL = /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;
/** A character with the marks that belong to it. */
const CLUSTERS = /\P{M}\p{M}*|\p{M}+/gu;

/**
 * Text made ready to lay out: composed, with every kind of line break a plain
 * one, tabs as spaces and control characters gone.
 */
export function cleanText(text: string): string {
  return text
    .normalize('NFC')
    .replace(/\r\n?|[\u0085\u2028\u2029]/g, '\n')
    .replace(/\t/g, '    ')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, '');
}

export type TextStyle = Pick<TextNote, 'face' | 'size' | 'bold'>;
export type LaidRun = {
  text: string;
  /** From the box's left edge, in points. */
  x: number;
  width: number;
  /** Written with a standard font, or drawn as a picture with a font of the device. */
  drawn: 'font' | 'image';
};
export type LaidLine = {
  runs: LaidRun[];
  /** From the box's top edge, in points. */
  baseline: number;
  width: number;
};
export type TextLayout = { lines: LaidLine[]; width: number; height: number };

/** Splits one line into what the standard fonts write and what must be drawn as a picture. */
export function splitRuns(
  line: string,
  measure: Pick<Measure, 'standard'>,
): { text: string; drawn: LaidRun['drawn'] }[] {
  if (line === '') return [];
  // The browser orders a right-to-left line; cut into pieces it would read backwards.
  if (RTL.test(line)) return [{ text: line, drawn: 'image' }];
  const runs: { text: string; drawn: LaidRun['drawn'] }[] = [];
  for (const cluster of line.match(CLUSTERS) ?? []) {
    const drawn = [...cluster].every((char) => measure.standard(char)) ? 'font' : 'image';
    const last = runs[runs.length - 1];
    if (last?.drawn === drawn) last.text += cluster;
    else runs.push({ text: cluster, drawn });
  }
  return runs;
}

function widthOf(text: string, style: TextStyle, measure: Measure): number {
  let total = 0;
  for (const run of splitRuns(text, measure)) {
    total +=
      run.drawn === 'font'
        ? measure.font(run.text, style.face, style.bold, style.size)
        : measure.device(run.text, style.face, style.bold, style.size);
  }
  return total;
}

/** One paragraph as lines no wider than `room`. A word wider than the room is cut by characters. */
function wrapParagraph(paragraph: string, room: number, width: (text: string) => number): string[] {
  const lines: string[] = [];
  let line = '';
  let gap = '';
  const place = (word: string) => {
    if (width(word) <= room) {
      line = word;
      return;
    }
    let piece = '';
    for (const cluster of word.match(CLUSTERS) ?? []) {
      if (piece !== '' && width(piece + cluster) > room) {
        lines.push(piece);
        piece = cluster;
      } else {
        piece += cluster;
      }
    }
    line = piece;
  };
  for (const token of paragraph.match(/ +|[^ ]+/g) ?? []) {
    if (token.startsWith(' ')) {
      gap += token;
      continue;
    }
    if (line === '') {
      // Spaces that open a paragraph are an indent and stay; spaces at a wrap are dropped.
      place(lines.length === 0 && width(gap + token) <= room ? gap + token : token);
    } else if (width(line + gap + token) <= room) {
      line += gap + token;
    } else {
      lines.push(line);
      place(token);
    }
    gap = '';
  }
  lines.push(line);
  return lines;
}

/**
 * Lays text out in a box `room` points wide: wrapped at spaces, a line per
 * line break, each line cut into runs with where they start. Positions are
 * from the box's top left corner.
 */
export function layoutText(
  note: TextStyle & Pick<TextNote, 'text'>,
  room: number,
  measure: Measure,
): TextLayout {
  const inner = Math.max(1, room - 2 * TEXT_PAD.x);
  const leading = note.size * LINE_HEIGHT;
  const lines: LaidLine[] = [];
  for (const paragraph of cleanText(note.text).split('\n')) {
    for (const text of wrapParagraph(paragraph, inner, (part) => widthOf(part, note, measure))) {
      let x = TEXT_PAD.x;
      const runs = splitRuns(text, measure).map((run) => {
        const width =
          run.drawn === 'font'
            ? measure.font(run.text, note.face, note.bold, note.size)
            : measure.device(run.text, note.face, note.bold, note.size);
        const laid = { text: run.text, x, width, drawn: run.drawn };
        x += width;
        return laid;
      });
      lines.push({
        runs,
        baseline: TEXT_PAD.y + lines.length * leading + FIRST_BASELINE[note.face] * note.size,
        width: x - TEXT_PAD.x,
      });
    }
  }
  return {
    lines,
    width: 2 * TEXT_PAD.x + Math.max(0, ...lines.map((line) => line.width)),
    height: 2 * TEXT_PAD.y + lines.length * leading,
  };
}

/** The narrowest a text box may be, in points: room for one wide letter. */
export const minTextWidth = (size: number) => 2 * TEXT_PAD.x + size;

/** How wide the text of a box may run before it wraps, in points. */
export function textRoom(note: Pick<TextNote, 'mark' | 'auto' | 'size'>, shown: Size): number {
  const least = minTextWidth(note.size);
  return note.auto
    ? Math.max(least, (1 - note.mark.x) * shown.width)
    : Math.max(least, note.mark.width * shown.width);
}

/**
 * The text box made to fit its text: as tall as its lines, as wide as the
 * longest of them while its width is automatic, and inside the page.
 */
export function fitText(note: TextNote, shown: Size, measure: Measure): TextNote {
  if (!(shown.width > 0 && shown.height > 0) || !finite(note.mark.x, note.mark.y, note.size)) {
    throw new ToolError(s.badDrawing);
  }
  const least = minTextWidth(note.size);
  const x = clamp(note.mark.x, 0, 1 - least / shown.width);
  const placed = { ...note, mark: { ...note.mark, x } };
  const room = textRoom(placed, shown);
  const layout = layoutText(note, room, measure);
  const width = note.auto ? clamp(layout.width, least, room) : room;
  const height = Math.min(1, layout.height / shown.height);
  return {
    ...note,
    mark: {
      x,
      y: clamp(note.mark.y, 0, 1 - height),
      width: Math.min(1, width / shown.width),
      height,
    },
  };
}

/* ------------------------------------------------------------------------ */
/* What an edit draws                                                        */
/* ------------------------------------------------------------------------ */

export type PathStep =
  | readonly ['M' | 'L', number, number]
  | readonly ['C', number, number, number, number, number, number]
  | readonly ['Z'];

/** Coordinates are points on the page as shown, from its top left, y downwards. */
export type Shape = {
  type: 'path';
  steps: PathStep[];
  fill: string | null;
  stroke: string | null;
  strokeWidth: number;
  opacity: number;
  /** Darkens what is under it, as a highlighter does, where plain paint would hide it. */
  multiply: boolean;
};
export type Glyphs = {
  type: 'text';
  text: string;
  x: number;
  /** The baseline. */
  y: number;
  width: number;
  face: Face;
  bold: boolean;
  size: number;
  color: string;
  drawn: 'font' | 'image';
};
export type Picture = {
  type: 'image';
  /** Which picture: an index into the pictures handed over with the drawing. */
  image: number;
  x: number;
  /** The top edge. */
  y: number;
  width: number;
  height: number;
};
export type Primitive = Shape | Glyphs | Picture;

const round = (value: number, digits: number) => {
  const rounded = Number(value.toFixed(digits));
  return Object.is(rounded, -0) ? 0 : rounded;
};

/** SVG path data for a list of steps. The same string is the preview's `d` and pdf-lib's path. */
export function pathData(steps: readonly PathStep[], digits = 2): string {
  return steps
    .map(([command, ...numbers]) =>
      [command, ...numbers.map((value) => round(value, digits))].join(' '),
    )
    .join(' ');
}

const boxSteps = (x: number, y: number, width: number, height: number): PathStep[] => [
  ['M', x, y],
  ['L', x + width, y],
  ['L', x + width, y + height],
  ['L', x, y + height],
  ['Z'],
];

/** How far a control point sits from its end to make a quarter circle of a cubic curve. */
const KAPPA = 0.5522847498307936;

function ellipseSteps(cx: number, cy: number, rx: number, ry: number): PathStep[] {
  const ox = rx * KAPPA;
  const oy = ry * KAPPA;
  return [
    ['M', cx + rx, cy],
    ['C', cx + rx, cy + oy, cx + ox, cy + ry, cx, cy + ry],
    ['C', cx - ox, cy + ry, cx - rx, cy + oy, cx - rx, cy],
    ['C', cx - rx, cy - oy, cx - ox, cy - ry, cx, cy - ry],
    ['C', cx + ox, cy - ry, cx + rx, cy - oy, cx + rx, cy],
    ['Z'],
  ];
}

/**
 * A smooth line through points: straight to the first midpoint, a curve
 * around each point between, straight to the end. One point is a dot.
 */
export function inkSteps(points: readonly Point[]): PathStep[] {
  const first = points[0];
  if (!first) return [];
  const last = points[points.length - 1]!;
  if (points.length === 1) {
    // A line of no length is not painted by every reader; one too short to see is, as a dot.
    return [
      ['M', first.x, first.y],
      ['L', first.x + 0.01, first.y],
    ];
  }
  const steps: PathStep[] = [['M', first.x, first.y]];
  let from = first;
  for (let index = 1; index < points.length - 1; index += 1) {
    const corner = points[index]!;
    const next = points[index + 1]!;
    const start = { x: (from.x + corner.x) / 2, y: (from.y + corner.y) / 2 };
    const end = { x: (corner.x + next.x) / 2, y: (corner.y + next.y) / 2 };
    if (index === 1) steps.push(['L', start.x, start.y]);
    // The quadratic curve from `start` round `corner` to `end`, written as a cubic.
    steps.push([
      'C',
      start.x + ((corner.x - start.x) * 2) / 3,
      start.y + ((corner.y - start.y) * 2) / 3,
      end.x + ((corner.x - end.x) * 2) / 3,
      end.y + ((corner.y - end.y) * 2) / 3,
      end.x,
      end.y,
    ]);
    from = corner;
  }
  steps.push(['L', last.x, last.y]);
  return steps;
}

/** The length of an arrow's head for a line this thick, in points. */
export const arrowHead = (width: number) => 6 + 3 * width;
/** Half the width of the head's base, as a share of its length. */
const HEAD_SPREAD = 0.42;

const paint = (steps: PathStep[], style: Partial<Omit<Shape, 'type' | 'steps'>>): Shape => ({
  type: 'path',
  steps,
  fill: null,
  stroke: null,
  strokeWidth: 0,
  opacity: 1,
  multiply: false,
  ...style,
});

function colorOf(value: string): string {
  if (!HEX.test(value)) throw new ToolError(s.badColor(value));
  return value.toLowerCase();
}

/** The edit's mark as a box in points on the shown page. Refuses numbers that are not numbers. */
function boxOf(annotation: Pick<Annotation, 'mark'>, shown: Size): Mark {
  if (!(shown.width > 0 && shown.height > 0) || !finite(shown.width, shown.height)) {
    throw new ToolError(s.badDrawing);
  }
  try {
    return markToBox(checkMark(annotation.mark), shown);
  } catch {
    throw new ToolError(s.badDrawing);
  }
}

/**
 * What one edit draws, bottom first, in points on the page as shown (from the
 * top left, y downwards). The preview and the saved file both paint this list.
 */
export function drawingOf(
  annotation: Annotation | Draft,
  shown: Size,
  measure: Measure,
): Primitive[] {
  const box = boxOf(annotation, shown);
  switch (annotation.kind) {
    case 'text': {
      const color = colorOf(annotation.color);
      const layout = layoutText(annotation, textRoom(annotation, shown), measure);
      return layout.lines.flatMap((line) =>
        line.runs.map((run): Glyphs => ({
          type: 'text',
          text: run.text,
          x: box.x + run.x,
          y: box.y + line.baseline,
          width: run.width,
          face: annotation.face,
          bold: annotation.bold,
          size: annotation.size,
          color,
          drawn: run.drawn,
        })),
      );
    }
    case 'highlight':
      return [
        paint(boxSteps(box.x, box.y, box.width, box.height), {
          // An unknown name is yellow, not whatever an object happens to inherit under it.
          fill: Object.hasOwn(HIGHLIGHTS, annotation.color)
            ? HIGHLIGHTS[annotation.color]
            : HIGHLIGHTS.yellow,
          opacity: HIGHLIGHT_OPACITY,
          multiply: true,
        }),
      ];
    case 'whiteout':
      return [
        paint(boxSteps(box.x, box.y, box.width, box.height), { fill: colorOf(annotation.color) }),
      ];
    case 'rect':
    case 'ellipse': {
      // The outline is drawn inside the mark, so the edit ends where its frame does.
      const stroke = Math.max(0.1, Math.min(annotation.width, box.width, box.height));
      const inset = stroke / 2;
      const steps =
        annotation.kind === 'rect'
          ? boxSteps(box.x + inset, box.y + inset, box.width - stroke, box.height - stroke)
          : ellipseSteps(
              box.x + box.width / 2,
              box.y + box.height / 2,
              Math.max(0.01, (box.width - stroke) / 2),
              Math.max(0.01, (box.height - stroke) / 2),
            );
      return [
        paint(steps, {
          fill: annotation.fill === null ? null : colorOf(annotation.fill),
          stroke: colorOf(annotation.color),
          strokeWidth: stroke,
        }),
      ];
    }
    case 'line':
    case 'arrow': {
      const color = colorOf(annotation.color);
      const from = {
        x: box.x + annotation.from.x * box.width,
        y: box.y + annotation.from.y * box.height,
      };
      const tip = {
        x: box.x + annotation.to.x * box.width,
        y: box.y + annotation.to.y * box.height,
      };
      if (!finite(from.x, from.y, tip.x, tip.y, annotation.width)) {
        throw new ToolError(s.badDrawing);
      }
      const length = Math.hypot(tip.x - from.x, tip.y - from.y);
      const line = { stroke: color, strokeWidth: annotation.width };
      if (annotation.kind === 'line' || length < 0.5) {
        return [paint(inkSteps(length < 0.5 ? [from] : [from, tip]), line)];
      }
      const head = Math.min(arrowHead(annotation.width), length * 0.6);
      const ux = (tip.x - from.x) / length;
      const uy = (tip.y - from.y) / length;
      const base = { x: tip.x - ux * head, y: tip.y - uy * head };
      const spread = head * HEAD_SPREAD;
      // The shaft stops inside the head, so its round end never shows past the point.
      const neck = { x: tip.x - ux * head * 0.85, y: tip.y - uy * head * 0.85 };
      return [
        paint(inkSteps([from, neck]), line),
        paint(
          [
            ['M', tip.x, tip.y],
            ['L', base.x - uy * spread, base.y + ux * spread],
            ['L', base.x + uy * spread, base.y - ux * spread],
            ['Z'],
          ],
          { fill: color },
        ),
      ];
    }
    case 'ink': {
      const points = annotation.points.map((point) => ({
        x: box.x + point.x * box.width,
        y: box.y + point.y * box.height,
      }));
      if (!points.every((point) => finite(point.x, point.y)) || !finite(annotation.width)) {
        throw new ToolError(s.badDrawing);
      }
      return [
        paint(inkSteps(points), {
          stroke: colorOf(annotation.color),
          strokeWidth: annotation.width,
        }),
      ];
    }
  }
}

/* ------------------------------------------------------------------------ */
/* Making edits                                                              */
/* ------------------------------------------------------------------------ */

/** The kind of edit the tool in hand makes; null for the tool that only selects. */
export function kindFor(options: Pick<Options, 'tool' | 'shape'>): Kind | null {
  switch (options.tool) {
    case 'text':
      return 'text';
    case 'highlight':
      return 'highlight';
    case 'draw':
      return 'ink';
    case 'shape':
      return options.shape;
    case 'whiteout':
      return 'whiteout';
    default:
      return null;
  }
}

const textSize = (size: number) =>
  clamp(Number.isFinite(size) ? size : 12, MIN_TEXT_SIZE, MAX_TEXT_SIZE);
const strokeSize = (width: number) => clamp(Number.isFinite(width) ? width : 2, 0.5, 24);

/** A rectangle with the least size a mark may have, kept on the page. Edges are in points. */
function markAround(
  edges: { left: number; top: number; right: number; bottom: number },
  shown: Size,
): Mark {
  const least = { width: MIN_MARK * shown.width, height: MIN_MARK * shown.height };
  let { left, top, right, bottom } = edges;
  if (right - left < least.width) {
    const middle = (left + right) / 2;
    left = middle - least.width / 2;
    right = middle + least.width / 2;
  }
  if (bottom - top < least.height) {
    const middle = (top + bottom) / 2;
    top = middle - least.height / 2;
    bottom = middle + least.height / 2;
  }
  return clampMark({
    x: left / shown.width,
    y: top / shown.height,
    width: Math.min(1, (right - left) / shown.width),
    height: Math.min(1, (bottom - top) / shown.height),
  });
}

/** A point of the shown page (in points) as a fraction of a mark on it. */
function within(point: Point, mark: Mark, shown: Size): Point {
  const box = markToBox(mark, shown);
  return {
    x: round(clamp((point.x - box.x) / box.width, 0, 1), 5),
    y: round(clamp((point.y - box.y) / box.height, 0, 1), 5),
  };
}

/** An empty text box whose first line sits where the page was clicked. */
export function draftText(
  at: Point,
  shown: Size,
  options: Pick<Options, 'font' | 'fontSize' | 'bold' | 'textColor'>,
  measure: Measure,
  text = '',
): Draft {
  const size = textSize(options.fontSize);
  const note: TextNote = {
    id: '',
    page: 1,
    kind: 'text',
    text,
    face: options.font,
    size,
    bold: options.bold,
    color: colorOf(options.textColor),
    auto: true,
    mark: {
      x: (at.x * shown.width - TEXT_PAD.x) / shown.width,
      // The click lands on the middle of the first line, not on the box's corner.
      y: (at.y * shown.height - TEXT_PAD.y - (size * LINE_HEIGHT) / 2) / shown.height,
      width: minTextWidth(size) / shown.width,
      height: (size * LINE_HEIGHT + 2 * TEXT_PAD.y) / shown.height,
    },
  };
  const { id: _id, page: _page, ...draft } = fitText(note, shown, measure);
  return draft;
}

/** A highlight, a cover or an outline between the two ends of a drag; null when it is a slip. */
export function draftBox(
  kind: 'highlight' | 'whiteout' | 'rect' | 'ellipse',
  from: Point,
  to: Point,
  options: Pick<
    Options,
    'highlightColor' | 'whiteoutColor' | 'strokeColor' | 'strokeWidth' | 'fill' | 'fillColor'
  >,
): Draft | null {
  if (!finite(from.x, from.y, to.x, to.y)) return null;
  const mark = markBetween(from, to);
  if (!isUsable(mark, MIN_MARK / 2)) return null;
  if (kind === 'highlight') return { kind, mark, color: options.highlightColor };
  if (kind === 'whiteout') return { kind, mark, color: colorOf(options.whiteoutColor) };
  return {
    kind,
    mark,
    color: colorOf(options.strokeColor),
    width: strokeSize(options.strokeWidth),
    fill: options.fill ? colorOf(options.fillColor) : null,
  };
}

/** The end of a drag moved onto the nearest eighth of a turn from its start, as Shift asks. */
export function snapEnd(from: Point, to: Point, shown: Size): Point {
  const dx = (to.x - from.x) * shown.width;
  const dy = (to.y - from.y) * shown.height;
  const length = Math.hypot(dx, dy);
  if (!(length > 0)) return to;
  const step = Math.PI / 4;
  const angle = Math.round(Math.atan2(dy, dx) / step) * step;
  return {
    x: from.x + (Math.cos(angle) * length) / shown.width,
    y: from.y + (Math.sin(angle) * length) / shown.height,
  };
}

/** A line or an arrow from one end of a drag to the other; null when it is too short to be one. */
export function draftSegment(
  kind: 'line' | 'arrow',
  from: Point,
  to: Point,
  shown: Size,
  options: Pick<Options, 'strokeColor' | 'strokeWidth'>,
): Draft | null {
  if (!finite(from.x, from.y, to.x, to.y)) return null;
  const width = strokeSize(options.strokeWidth);
  const a = { x: clamp(from.x, 0, 1) * shown.width, y: clamp(from.y, 0, 1) * shown.height };
  const b = { x: clamp(to.x, 0, 1) * shown.width, y: clamp(to.y, 0, 1) * shown.height };
  if (Math.hypot(b.x - a.x, b.y - a.y) < 4) return null;
  // Room for the line's own thickness and, on an arrow, for the head's corners.
  const pad = kind === 'arrow' ? Math.max(width / 2, arrowHead(width) * HEAD_SPREAD) : width / 2;
  const mark = markAround(
    {
      left: Math.max(0, Math.min(a.x, b.x) - pad),
      top: Math.max(0, Math.min(a.y, b.y) - pad),
      right: Math.min(shown.width, Math.max(a.x, b.x) + pad),
      bottom: Math.min(shown.height, Math.max(a.y, b.y) + pad),
    },
    shown,
  );
  return {
    kind,
    mark,
    from: within(a, mark, shown),
    to: within(b, mark, shown),
    color: colorOf(options.strokeColor),
    width,
  };
}

/** One sample of a line being drawn: a position in fractions of the page, and when. */
export type InkSample = { x: number; y: number; time: number };

/**
 * A hand-drawn line made ready to keep: jitter evened out, points closer than
 * matter dropped, and held as fractions of the box around it. Null when
 * nothing usable was drawn.
 */
export function draftInk(
  samples: readonly InkSample[],
  shown: Size,
  options: Pick<Options, 'penColor' | 'penWidth'>,
): Draft | null {
  const width = strokeSize(options.penWidth);
  const drawn = samples
    .filter((sample) => finite(sample.x, sample.y, sample.time))
    .map((sample) => ({
      x: clamp(sample.x, 0, 1) * shown.width,
      y: clamp(sample.y, 0, 1) * shown.height,
      time: sample.time,
    }));
  if (drawn.length === 0) return null;
  let tolerance = Math.max(0.5, width * 0.25);
  let kept = thinPoints(drawn, tolerance);
  while (kept.length > MOST_INK_POINTS) {
    tolerance *= 2;
    kept = thinPoints(drawn, tolerance);
  }
  const points = smoothPoints(kept, 2, width);
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const mark = markAround(
    {
      left: Math.min(...xs) - width / 2,
      top: Math.min(...ys) - width / 2,
      right: Math.max(...xs) + width / 2,
      bottom: Math.max(...ys) + width / 2,
    },
    shown,
  );
  return {
    kind: 'ink',
    mark,
    points: points.map((point) => within(point, mark, shown)),
    color: colorOf(options.penColor),
    width,
  };
}

/**
 * An edit of the tool in hand placed in the middle of the page, for someone
 * who has no pointer to drag with: it is then moved and resized by keyboard.
 * A freehand line has no such form.
 */
export function draftDefault(
  kind: Exclude<Kind, 'ink'>,
  shown: Size,
  options: Options,
  measure: Measure,
): Draft | null {
  switch (kind) {
    case 'text':
      return draftText({ x: 0.36, y: 0.48 }, shown, options, measure);
    case 'highlight':
      return draftBox(kind, { x: 0.3, y: 0.48 }, { x: 0.7, y: 0.51 }, options);
    case 'whiteout':
      return draftBox(kind, { x: 0.35, y: 0.47 }, { x: 0.65, y: 0.52 }, options);
    case 'rect':
    case 'ellipse':
      return draftBox(kind, { x: 0.35, y: 0.42 }, { x: 0.65, y: 0.58 }, options);
    default:
      return draftSegment(kind, { x: 0.35, y: 0.5 }, { x: 0.65, y: 0.5 }, shown, options);
  }
}

/* ------------------------------------------------------------------------ */
/* Changing edits                                                            */
/* ------------------------------------------------------------------------ */

const SAME = 1e-9;

/**
 * An edit moved or resized to `mark`, as the page stage reports it. A text
 * box keeps the height its lines need: a resize sets only its width, and from
 * then on its text wraps at that width.
 */
export function withMark(
  annotation: Annotation,
  mark: Mark,
  shown: Size,
  measure: Measure,
): Annotation {
  if (annotation.kind !== 'text') return { ...annotation, mark: clampMark(mark) };
  const before = annotation.mark;
  const resized =
    Math.abs(mark.width - before.width) > SAME || Math.abs(mark.height - before.height) > SAME;
  if (!resized) {
    return fitText({ ...annotation, mark: { ...before, x: mark.x, y: mark.y } }, shown, measure);
  }
  const least = minTextWidth(annotation.size) / shown.width;
  const width = Math.max(least, mark.width);
  const right = before.x + before.width;
  // Dragged from the left, the right edge stays; from the right, the left edge does.
  const x = Math.abs(mark.x - before.x) > SAME ? Math.max(0, right - width) : before.x;
  return fitText({ ...annotation, auto: false, mark: { ...before, x, width } }, shown, measure);
}

/** A text box with new words. Longer than `MOST_TEXT` is refused. */
export function withText(note: TextNote, text: string, shown: Size, measure: Measure): TextNote {
  if (text.length > MOST_TEXT) throw new ToolError(s.textTooLong(MOST_TEXT));
  return fitText({ ...note, text }, shown, measure);
}

/** The style options an edit of this kind answers to, with the values it has now. */
export function styleOf(annotation: Annotation): Partial<Options> {
  switch (annotation.kind) {
    case 'text':
      return {
        font: annotation.face,
        fontSize: annotation.size,
        bold: annotation.bold,
        textColor: annotation.color,
      };
    case 'highlight':
      return { highlightColor: annotation.color };
    case 'ink':
      return { penColor: annotation.color, penWidth: annotation.width };
    case 'rect':
    case 'ellipse':
      return {
        shape: annotation.kind,
        strokeColor: annotation.color,
        strokeWidth: annotation.width,
        fill: annotation.fill !== null,
        ...(annotation.fill === null ? {} : { fillColor: annotation.fill }),
      };
    case 'line':
    case 'arrow':
      return {
        shape: annotation.kind,
        strokeColor: annotation.color,
        strokeWidth: annotation.width,
      };
    case 'whiteout':
      return { whiteoutColor: annotation.color };
  }
}

/**
 * An edit with one style option changed, where that option means something to
 * its kind; otherwise the edit as it was. `options` are the values after the
 * change, for what depends on two of them (a fill is a switch and a colour).
 */
export function restyle(
  annotation: Annotation,
  key: keyof Options,
  options: Options,
  shown: Size,
  measure: Measure,
): Annotation {
  switch (annotation.kind) {
    case 'text': {
      const next =
        key === 'font'
          ? { ...annotation, face: options.font }
          : key === 'fontSize'
            ? { ...annotation, size: textSize(options.fontSize) }
            : key === 'bold'
              ? { ...annotation, bold: options.bold }
              : key === 'textColor'
                ? { ...annotation, color: colorOf(options.textColor) }
                : annotation;
      return next === annotation ? annotation : fitText(next, shown, measure);
    }
    case 'highlight':
      return key === 'highlightColor'
        ? { ...annotation, color: options.highlightColor }
        : annotation;
    case 'ink':
      if (key === 'penColor') return { ...annotation, color: colorOf(options.penColor) };
      if (key === 'penWidth') return { ...annotation, width: strokeSize(options.penWidth) };
      return annotation;
    case 'rect':
    case 'ellipse':
      if (key === 'shape' && (options.shape === 'rect' || options.shape === 'ellipse')) {
        return { ...annotation, kind: options.shape };
      }
      if (key === 'strokeColor') return { ...annotation, color: colorOf(options.strokeColor) };
      if (key === 'strokeWidth') return { ...annotation, width: strokeSize(options.strokeWidth) };
      if (key === 'fill' || (key === 'fillColor' && options.fill)) {
        return { ...annotation, fill: options.fill ? colorOf(options.fillColor) : null };
      }
      return annotation;
    case 'line':
    case 'arrow':
      if (key === 'shape' && (options.shape === 'line' || options.shape === 'arrow')) {
        return { ...annotation, kind: options.shape };
      }
      if (key === 'strokeColor') return { ...annotation, color: colorOf(options.strokeColor) };
      if (key === 'strokeWidth') return { ...annotation, width: strokeSize(options.strokeWidth) };
      return annotation;
    case 'whiteout':
      return key === 'whiteoutColor'
        ? { ...annotation, color: colorOf(options.whiteoutColor) }
        : annotation;
  }
}

const LABELS: Record<Kind, (n: number) => string> = {
  text: s.labelText,
  highlight: s.labelHighlight,
  ink: s.labelInk,
  rect: s.labelRect,
  ellipse: s.labelEllipse,
  line: s.labelLine,
  arrow: s.labelArrow,
  whiteout: s.labelWhiteout,
};

/** Each edit's name, numbered within its kind in the order they were made: "Highlight 2". */
export function labelAll(annotations: readonly Annotation[]): Map<string, string> {
  const counts = new Map<Kind, number>();
  const labels = new Map<string, string>();
  for (const annotation of annotations) {
    const count = (counts.get(annotation.kind) ?? 0) + 1;
    counts.set(annotation.kind, count);
    labels.set(annotation.id, LABELS[annotation.kind](count));
  }
  return labels;
}

/**
 * The text box under a point of the page, the one made last where several
 * overlap. Other kinds of edit are not in the way: text is typed over a cover.
 */
export function textAt(annotations: readonly Annotation[], at: Point): TextNote | null {
  for (let index = annotations.length - 1; index >= 0; index -= 1) {
    const item = annotations[index]!;
    if (item.kind !== 'text') continue;
    const { x, y, width, height } = item.mark;
    if (at.x >= x && at.x <= x + width && at.y >= y && at.y <= y + height) return item;
  }
  return null;
}

/** How many edits each page holds. */
export function countByPage(annotations: readonly Pick<Annotation, 'page'>[]): Map<number, number> {
  const counts = new Map<number, number>();
  for (const { page } of annotations) counts.set(page, (counts.get(page) ?? 0) + 1);
  return counts;
}

/** How much is on the document, for the line under it. */
export function summarize(annotations: readonly Pick<Annotation, 'page'>[]): {
  edits: number;
  pages: number;
} {
  return { edits: annotations.length, pages: countByPage(annotations).size };
}

/** "Lease.PDF" to "Lease-edited.pdf". */
export function editedName(original: string): string {
  return pdfFileName(original, s.suffix);
}

/* ------------------------------------------------------------------------ */
/* Undo and redo                                                             */
/* ------------------------------------------------------------------------ */

/** Steps kept; older ones are forgotten. */
export const MOST_UNDO = 200;

export type History<T> = {
  readonly past: readonly T[];
  readonly present: T;
  readonly future: readonly T[];
  /** What made the last step, when more of the same should join it: a drag, a run of typing. */
  readonly tag: string | null;
};

export function startHistory<T>(present: T): History<T> {
  return { past: [], present, future: [], tag: null };
}

/**
 * A new state as a step that can be undone. A step with the same `tag` as the
 * one before it replaces it, so a whole drag, or a whole run of typing, is
 * undone at once.
 */
export function commit<T>(history: History<T>, present: T, tag: string | null = null): History<T> {
  if (present === history.present) return history;
  if (tag !== null && tag === history.tag) return { ...history, present, future: [] };
  return {
    past: [...history.past, history.present].slice(-MOST_UNDO),
    present,
    future: [],
    tag,
  };
}

export const canUndo = (history: History<unknown>) => history.past.length > 0;
export const canRedo = (history: History<unknown>) => history.future.length > 0;

export function undo<T>(history: History<T>): History<T> {
  const previous = history.past[history.past.length - 1];
  if (previous === undefined) return history;
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
    tag: null,
  };
}

export function redo<T>(history: History<T>): History<T> {
  const [next, ...rest] = history.future;
  if (next === undefined) return history;
  return { past: [...history.past, history.present], present: next, future: rest, tag: null };
}

/** Takes the last step back as if it had never been made: it cannot be redone. */
export function discard<T>(history: History<T>): History<T> {
  return { ...undo(history), future: history.future };
}

/* ------------------------------------------------------------------------ */
/* Zoom                                                                      */
/* ------------------------------------------------------------------------ */

/** CSS pixels in a point: at 100% a page is as large as it prints. */
export const PIXELS_PER_POINT = 96 / 72;
export const ZOOM_STEPS = [50, 75, 100, 125, 150, 200, 300, 400] as const;
/** The widest a page is drawn to fit, in CSS pixels: wider is harder to read, not easier. */
export const FIT_WIDEST = 880;

export type Zoom = 'fit' | number;

/** How wide the page is drawn, in CSS pixels, in a column `room` pixels wide. */
export function stageWidth(zoom: Zoom, shown: Size, room: number): number {
  if (zoom === 'fit') return Math.max(1, Math.min(room, FIT_WIDEST));
  return Math.max(1, (shown.width * PIXELS_PER_POINT * clamp(zoom, 10, 800)) / 100);
}

/** The zoom a drawn width amounts to, in percent of the page's printed size. */
export function zoomPercent(width: number, shown: Size): number {
  if (!(shown.width > 0) || !(width > 0)) return 100;
  return Math.round((width / (shown.width * PIXELS_PER_POINT)) * 100);
}

/** The next zoom step above or below the zoom on show. */
export function stepZoom(percent: number, direction: 1 | -1): number {
  if (direction > 0) {
    return ZOOM_STEPS.find((step) => step > percent + 0.5) ?? ZOOM_STEPS[ZOOM_STEPS.length - 1]!;
  }
  return [...ZOOM_STEPS].reverse().find((step) => step < percent - 0.5) ?? ZOOM_STEPS[0];
}

/* ------------------------------------------------------------------------ */
/* Writing into the PDF                                                      */
/* ------------------------------------------------------------------------ */

/** Everything drawn on one page, with the size the page was shown at when it was laid out. */
export type PageDrawing = { page: number; shown: Size; items: Primitive[] };

/** The drawings of every page that has edits, in page order, each page's edits oldest first. */
export function drawPages(
  annotations: readonly Annotation[],
  sizes: ReadonlyMap<number, Size>,
  measure: Measure,
): PageDrawing[] {
  if (annotations.length === 0) throw new ToolError(s.nothingToSave);
  if (annotations.length > MOST_EDITS) throw new ToolError(s.tooManyEdits(MOST_EDITS));
  const pages = new Map<number, PageDrawing>();
  for (const annotation of annotations) {
    const shown = sizes.get(annotation.page);
    if (!shown) throw new ToolError(s.badDrawing);
    let drawing = pages.get(annotation.page);
    if (!drawing) {
      drawing = { page: annotation.page, shown, items: [] };
      pages.set(annotation.page, drawing);
    }
    drawing.items.push(...drawingOf(annotation, shown, measure));
  }
  return [...pages.values()].sort((a, b) => a.page - b.page);
}

function channels(hex: string): { r: number; g: number; b: number } {
  const value = colorOf(hex);
  const channel = (at: number) => parseInt(value.slice(at, at + 2), 16) / 255;
  return { r: channel(1), g: channel(3), b: channel(5) };
}

/**
 * Turns every run of text the standard fonts cannot write into a picture of
 * it, drawn by `rasterize` (the browser's canvas) on the same baseline. Each
 * distinct run is drawn once. Returns the drawings with pictures in place of
 * those runs, the pictures, and how many runs went that way.
 */
export async function rasterizeRuns(
  drawings: readonly PageDrawing[],
  rasterize: TextRasterizer,
  signal?: AbortSignal,
): Promise<{ drawings: PageDrawing[]; images: Uint8Array[]; imageRuns: number }> {
  const images: Uint8Array[] = [];
  const made = new Map<string, { index: number; raster: RasterText }>();
  let imageRuns = 0;
  const out: PageDrawing[] = [];
  for (const drawing of drawings) {
    const items: Primitive[] = [];
    for (const item of drawing.items) {
      if (item.type !== 'text' || item.drawn !== 'image') {
        items.push(item);
        continue;
      }
      signal?.throwIfAborted();
      const key = JSON.stringify([item.text, item.size, item.face, item.bold, item.color]);
      let entry = made.get(key);
      if (!entry) {
        const raster = await rasterize(item.text, {
          size: item.size,
          font: item.face,
          bold: item.bold,
          color: channels(item.color),
        });
        entry = { index: images.length, raster };
        images.push(raster.png);
        made.set(key, entry);
      }
      imageRuns += 1;
      items.push({
        type: 'image',
        image: entry.index,
        x: item.x,
        y: item.y - entry.raster.ascent,
        width: entry.raster.width,
        height: entry.raster.height,
      });
    }
    out.push({ ...drawing, items });
  }
  return { drawings: out, images, imageRuns };
}

export type Matrix = readonly [number, number, number, number, number, number];

/**
 * The transformation that takes a point of the page as shown (`u` across and
 * `v` up from its bottom left corner, in the units of `shown`) to the page's
 * own coordinates: the crop box need not start at the origin, a page the file
 * turns is shown turned, and the reader that measured `shown` may count the
 * page's size in other units than the file does.
 */
export function displayMatrix(frame: PageBox, shown: Size): Matrix {
  const size = displaySize(frame);
  const sx = size.width / shown.width;
  const sy = size.height / shown.height;
  if (!finite(sx, sy) || !(sx > 0 && sy > 0)) throw new ToolError(s.badDrawing);
  const origin = toPageSpace(frame, 0, 0);
  const across = toPageSpace(frame, 1, 0);
  const up = toPageSpace(frame, 0, 1);
  return [
    (across.x - origin.x) * sx,
    (across.y - origin.y) * sx,
    (up.x - origin.x) * sy,
    (up.y - origin.y) * sy,
    origin.x,
    origin.y,
  ];
}

function checkItem(item: Primitive, imageCount: number): void {
  if (item.type === 'path') {
    const numbers = item.steps.flatMap(([, ...rest]) => rest);
    if (!finite(item.strokeWidth, item.opacity, ...numbers)) throw new ToolError(s.badDrawing);
    return;
  }
  if (item.type === 'text') {
    if (!finite(item.x, item.y, item.size) || !(item.size > 0)) throw new ToolError(s.badDrawing);
    // A run that needs a picture must have been given one before the file is written.
    if (item.drawn !== 'font') throw new ToolError(s.missingImage);
    return;
  }
  if (!finite(item.x, item.y, item.width, item.height)) throw new ToolError(s.badDrawing);
  if (!Number.isInteger(item.image) || item.image < 0 || item.image >= imageCount) {
    throw new ToolError(s.missingImage);
  }
}

/** Refuses drawings that cannot be written: none, too much, or a page the document lacks. */
export function checkDrawings(
  drawings: readonly PageDrawing[],
  pageCount: number,
  imageCount: number,
): void {
  const total = drawings.reduce((sum, drawing) => sum + drawing.items.length, 0);
  if (total === 0) throw new ToolError(s.nothingToSave);
  for (const drawing of drawings) {
    if (!Number.isInteger(drawing.page) || drawing.page < 1 || drawing.page > pageCount) {
      throw new ToolError(s.noSuchPage(drawing.page, pageCount));
    }
    if (!(drawing.shown.width > 0 && drawing.shown.height > 0)) throw new ToolError(s.badDrawing);
    for (const item of drawing.items) checkItem(item, imageCount);
  }
}

export type EditResult = {
  bytes: Uint8Array<ArrayBuffer>;
  /** Pages that were drawn on. */
  pages: number;
  /** The file carried a digital signature, which a rewritten copy no longer verifies. */
  hadDigitalSignature: boolean;
};

/**
 * Writes the drawings onto their pages, on top of what is there. Nothing else
 * in the file is touched: its text stays text, its links stay links, the
 * other pages are as they were. Text is written with the standard PDF fonts,
 * shapes and lines as vector paths, a highlight as a see-through fill that
 * darkens what is under it.
 *
 * Everything is drawn inside one transformation per page that makes the
 * page's own coordinates those of the page as shown, so a turned page or a
 * shifted crop box needs no arithmetic of its own for any edit.
 *
 * An encrypted file is refused by the page engine in words that say what to
 * do; the caller draws such a file as pictures first.
 */
export async function editPdf(
  data: Uint8Array | ArrayBuffer,
  drawings: readonly PageDrawing[],
  images: readonly Uint8Array[] = [],
  hooks: { signal?: AbortSignal } = {},
): Promise<EditResult> {
  const document = await openPdf(data);
  hooks.signal?.throwIfAborted();
  checkDrawings(drawings, document.getPageCount(), images.length);
  const lib = await import('pdf-lib');
  hooks.signal?.throwIfAborted();

  const form = document.catalog.lookup(lib.PDFName.of(code`AcroForm`));
  const flags = form instanceof lib.PDFDict ? form.lookup(lib.PDFName.of(code`SigFlags`)) : null;
  // Bit 1 of SigFlags: the document holds at least one signature.
  const hadDigitalSignature = flags instanceof lib.PDFNumber && (flags.asNumber() & 1) === 1;

  const fonts = new Map<FontKey, ReturnType<typeof document.embedStandardFont>>();
  const fontFor = (key: FontKey) => {
    let font = fonts.get(key);
    if (!font) {
      font = document.embedStandardFont(STANDARD_NAMES[key] as never);
      fonts.set(key, font);
    }
    return font;
  };
  const pictures = new Map<number, Awaited<ReturnType<typeof document.embedPng>>>();
  const paintOf = (hex: string) => {
    const { r, g, b } = channels(hex);
    return lib.rgb(r, g, b);
  };

  const pages = document.getPages();
  const touched = new Set<number>();
  for (const drawing of drawings) {
    if (drawing.items.length === 0) continue;
    hooks.signal?.throwIfAborted();
    const page = pages[drawing.page - 1]!;
    if (!touched.has(drawing.page)) {
      // A contents array shared with another page would carry these edits onto that page too.
      // pdf-lib then wraps the page's own streams in q … Q before the first thing is drawn, so
      // a transformation the page left open cannot move what is written after it.
      const contents = page.node.get(lib.PDFName.of(code`Contents`));
      const shared = contents instanceof lib.PDFRef ? document.context.lookup(contents) : undefined;
      if (shared instanceof lib.PDFArray) {
        page.node.set(lib.PDFName.of(code`Contents`), shared.clone());
      }
      touched.add(drawing.page);
    }
    const geometry = readGeometry(page);
    const matrix = displayMatrix(
      { ...geometry.visible, rotation: geometry.rotation },
      drawing.shown,
    );
    const top = drawing.shown.height;
    page.pushOperators(
      lib.pushGraphicsState(),
      lib.concatTransformationMatrix(...matrix),
      // Round ends and corners, as the preview draws every line.
      lib.setLineCap(lib.LineCapStyle.Round),
      lib.setLineJoin(lib.LineJoinStyle.Round),
    );
    for (const item of drawing.items) {
      if (item.type === 'path') {
        if (item.steps.length === 0 || (item.fill === null && item.stroke === null)) continue;
        const clear = item.opacity < 1 ? clamp(item.opacity, 0, 1) : undefined;
        // pdf-lib reads SVG path data with y downwards from the point it is given: the top left.
        page.drawSvgPath(pathData(item.steps), {
          x: 0,
          y: top,
          ...(item.fill === null ? {} : { color: paintOf(item.fill) }),
          ...(item.stroke === null
            ? {}
            : { borderColor: paintOf(item.stroke), borderWidth: Math.max(0.1, item.strokeWidth) }),
          ...(clear === undefined ? {} : { opacity: clear, borderOpacity: clear }),
          ...(item.multiply ? { blendMode: lib.BlendMode.Multiply } : {}),
        });
      } else if (item.type === 'text') {
        if (item.text.trim() === '') continue;
        const color = paintOf(item.color);
        try {
          page.drawText(item.text, {
            x: item.x,
            y: top - item.y,
            size: item.size,
            font: fontFor(fontKey(item.face, item.bold)),
            color,
          });
        } catch (cause) {
          throw new ToolError(s.badDrawing, { cause });
        }
      } else {
        let picture = pictures.get(item.image);
        if (!picture) {
          picture = await document.embedPng(images[item.image]!);
          pictures.set(item.image, picture);
        }
        page.drawImage(picture, {
          x: item.x,
          y: top - item.y - item.height,
          width: item.width,
          height: item.height,
        });
      }
    }
    page.pushOperators(lib.popGraphicsState());
  }
  hooks.signal?.throwIfAborted();
  return { bytes: await savePdf(document), pages: touched.size, hadDigitalSignature };
}
