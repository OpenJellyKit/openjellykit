/**
 * The neutral slide model: what the reader makes of a .pptx and what a
 * renderer draws. Plain data in points (1/72 inch), top-left origin, y down,
 * with every inherited style, placeholder position and theme colour already
 * resolved.
 */

/** sRGB, each channel 0 to 1. */
export type Rgb = readonly [number, number, number];

export type Paint = { readonly rgb: Rgb; readonly alpha: number };

export type Box = { x: number; y: number; width: number; height: number };

/** A box, turned clockwise by `rotation` degrees about its centre, then mirrored. */
export type Placement = Box & { rotation: number; flipH: boolean; flipV: boolean };

export type PathCommand =
  | { op: 'M' | 'L'; x: number; y: number }
  | { op: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
  | { op: 'Z' };

/** A shape's outline in its own box, in points from its top-left corner. */
export type ShapePath = { commands: PathCommand[]; fill: boolean; stroke: boolean };

export type ArrowEnd = 'none' | 'triangle' | 'oval' | 'diamond';

export type Stroke = {
  paint: Paint;
  width: number;
  head: ArrowEnd;
  tail: ArrowEnd;
};

export type ImageFormat =
  'png' | 'jpeg' | 'gif' | 'bmp' | 'tiff' | 'webp' | 'emf' | 'wmf' | 'svg' | 'unknown';

/** A picture from the package. Same `key`, same bytes: renderers embed it once. */
export type ImageRef = {
  key: string;
  bytes: Uint8Array;
  format: ImageFormat;
};

/** Fractions of the picture cut from each side (negative values pad). */
export type Crop = { left: number; top: number; right: number; bottom: number };

export type TextRun = {
  text: string;
  /** Points, before any autofit scale. */
  size: number;
  bold: boolean;
  italic: boolean;
  /** Set in a monospaced face (the run asked for Courier, Consolas and the like). */
  mono: boolean;
  underline: boolean;
  strike: boolean;
  paint: Paint;
  /** Superscript (positive) or subscript (negative), as a fraction of the size. */
  baseline: number;
};

export type Bullet = { text: string; paint: Paint; size: number; bold: boolean };

/** Spacing in points, or as a fraction of the line (1 = single). */
export type Spacing = { points: number } | { lines: number };

export type Alignment = 'left' | 'center' | 'right' | 'justify';

export type TextParagraph = {
  runs: TextRun[];
  align: Alignment;
  /** Left margin of every line, points. */
  marginLeft: number;
  /** First line's offset from the margin (negative: a hanging bullet), points. */
  indent: number;
  bullet: Bullet | null;
  lineSpacing: Spacing;
  spaceBefore: Spacing;
  spaceAfter: Spacing;
  /** Font size of an empty paragraph, which still takes a line. */
  endSize: number;
};

export type TextFrame = {
  paragraphs: TextParagraph[];
  insets: { left: number; top: number; right: number; bottom: number };
  anchor: 'top' | 'middle' | 'bottom';
  /** Wrap at the box width, or keep each line whole. */
  wrap: boolean;
  /** `normAutofit` font scale, 0 to 1. */
  fontScale: number;
  /** `normAutofit` line spacing reduction, 0 to 1. */
  spacingReduction: number;
  /** Text turned with its box: 0, or 90 / 270 for vertical text. */
  rotation: 0 | 90 | 270;
};

export type ShapeItem = {
  kind: 'shape';
  placement: Placement;
  /** Null when the geometry is not one this model can draw: then only the text is drawn. */
  paths: ShapePath[] | null;
  fill: Paint | null;
  /** A picture filling the shape, stretched to its box and clipped to its outline. */
  imageFill: ImageRef | null;
  stroke: Stroke | null;
  text: TextFrame | null;
};

export type PictureItem = {
  kind: 'picture';
  placement: Placement;
  image: ImageRef;
  crop: Crop;
  /** The picture's outline when it is not a rectangle (a picture cropped to a circle). */
  clip: ShapePath[] | null;
  stroke: Stroke | null;
};

export type TableCell = {
  /** First grid column, and how many columns and rows the cell covers. */
  column: number;
  columnSpan: number;
  rowSpan: number;
  text: TextFrame;
  fill: Paint | null;
  borders: { left: Stroke | null; top: Stroke | null; right: Stroke | null; bottom: Stroke | null };
};

export type TableRow = { height: number; cells: TableCell[] };

export type TableItem = {
  kind: 'table';
  placement: Placement;
  columns: number[];
  rows: TableRow[];
};

export type SlideItem = ShapeItem | PictureItem | TableItem;

/**
 * What a slide holds that is not drawn, or not drawn as it is. Each is
 * counted, per slide, so the person can be told.
 */
export const FEATURES = [
  'chart',
  'smartArt',
  'gradientFill',
  'patternFill',
  'wordArt',
  'shadow',
  'effect',
  'animation',
  'transition',
  'video',
  'audio',
  'equation',
  'vectorPicture',
  'otherPicture',
  'linkedPicture',
  'damagedPicture',
  'embeddedObject',
  'unsupportedShape',
  'tableStyle',
  'embeddedFont',
] as const;

export type Feature = (typeof FEATURES)[number];

export type FeatureCounts = Partial<Record<Feature, number>>;

export type Background = { paint: Paint } | { image: ImageRef } | null;

export type Slide = {
  /** Position in the presentation, from 0. */
  index: number;
  hidden: boolean;
  background: Background;
  /** Back to front: the master's and layout's own shapes first, then the slide's. */
  items: SlideItem[];
  /** Speaker notes, one string per paragraph. */
  notes: string[];
  features: FeatureCounts;
};
