/**
 * A .pptx as the neutral slide model. Pure: it runs in Node, in a worker or
 * on the page. Positions and styles of placeholders are resolved through the
 * slide's layout and master; colours through the master's theme and colour
 * map; groups are flattened into slide coordinates.
 */
import { formatNumber } from '@/lib/format';
import { ToolError } from '@/lib/errors';
import {
  colorIn,
  colorMap,
  firstGradientStop,
  themeColors,
  WHITE,
  type ColorContext,
} from './color';
import { adjustments, customPaths, presetPaths, rectPath } from './geometry';
import type {
  ArrowEnd,
  Background,
  Crop,
  FeatureCounts,
  ImageFormat,
  ImageRef,
  Paint,
  Placement,
  ShapePath,
  Slide,
  SlideItem,
  Stroke,
  TableCell,
  TableRow,
  TextFrame,
} from './model';
import { openPackage, relOfType, type Package, type Relationship } from './package';
import { s } from './strings';
import {
  count,
  EMU_PER_POINT,
  levelStyles,
  notesText,
  readTextFrame,
  type LevelStyles,
  type TextContext,
} from './text-read';
import { attr, boolAttr, child, children, hasDescendant, intAttr, path, type El } from './xml';

/** Most slides a presentation may list. */
export const MAX_LISTED_SLIDES = 10_000;
/** Most shapes, at any depth, on one slide (with its layout and master). */
export const MAX_SHAPES = 10_000;
/** Deepest nesting of groups. */
export const MAX_GROUP_DEPTH = 32;

const pt = (emu: number) => emu / EMU_PER_POINT;

export type Presentation = {
  /** Slide size in points. */
  width: number;
  height: number;
  slideCount: number;
  /** The document title from its properties, when it has one. */
  title: string | null;
  /** Features that apply to the whole deck (embedded fonts). */
  features: FeatureCounts;
  /** True when the slide is hidden in a slide show. */
  isHidden(index: number): boolean;
  /** Reads one slide, by its position from 0. */
  readSlide(index: number, options?: { notes?: boolean }): Slide;
};

type Placeholder = { type: string; idx: string | undefined; element: El };

type MasterInfo = {
  part: string;
  element: El;
  rels: Map<string, Relationship>;
  theme: El | undefined;
  colors: ColorContext['theme'];
  map: Map<string, string>;
  placeholders: Placeholder[];
  title: LevelStyles;
  body: LevelStyles;
  other: LevelStyles;
};

type LayoutInfo = {
  part: string;
  element: El;
  rels: Map<string, Relationship>;
  placeholders: Placeholder[];
  master: MasterInfo;
};

type Source = { part: string; rels: Map<string, Relationship> };

type ReadState = {
  features: FeatureCounts;
  items: SlideItem[];
  shapes: number;
  slideNumber: number;
  colors: ColorContext;
  layout: LayoutInfo | null;
  master: MasterInfo | null;
};

/** A group's mapping from its child coordinates (EMU) to its parent's. */
type Frame = {
  offX: number;
  offY: number;
  chOffX: number;
  chOffY: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  flipH: boolean;
  flipV: boolean;
  centerX: number;
  centerY: number;
};

const PLACEHOLDER_HOLDERS = [
  'p:nvSpPr',
  'p:nvPicPr',
  'p:nvGraphicFramePr',
  'p:nvCxnSpPr',
  'p:nvGrpSpPr',
];

function nonVisual(shape: El): El | undefined {
  for (const name of PLACEHOLDER_HOLDERS) {
    const found = child(shape, name);
    if (found) return found;
  }
  return undefined;
}

function placeholderOf(shape: El): { type: string; idx: string | undefined } | null {
  const ph = child(child(nonVisual(shape), 'p:nvPr'), 'p:ph');
  if (!ph) return null;
  return { type: attr(ph, 'type') ?? 'obj', idx: attr(ph, 'idx') };
}

function placeholdersIn(root: El | undefined): Placeholder[] {
  const tree = path(root, 'p:cSld', 'p:spTree');
  const list: Placeholder[] = [];
  for (const shape of tree?.children ?? []) {
    const ph = placeholderOf(shape);
    if (ph) list.push({ ...ph, element: shape });
  }
  return list;
}

const TITLE_TYPES = new Set(['title', 'ctrTitle']);
const BODY_TYPES = new Set(['body', 'subTitle', 'obj']);

function sameFamily(a: string, b: string): boolean {
  return (
    a === b ||
    (TITLE_TYPES.has(a) && TITLE_TYPES.has(b)) ||
    (BODY_TYPES.has(a) && BODY_TYPES.has(b))
  );
}

/** The layout placeholder a slide placeholder inherits from: by index, then by type. */
export function matchLayoutPlaceholder(
  list: readonly Placeholder[],
  ph: { type: string; idx: string | undefined },
): Placeholder | undefined {
  if (ph.idx !== undefined) {
    const byIndex = list.find((item) => item.idx === ph.idx);
    if (byIndex) return byIndex;
  }
  return (
    list.find((item) => item.type === ph.type) ??
    list.find((item) => sameFamily(item.type, ph.type))
  );
}

/** The master placeholder for a type: titles to the title, dates, footers and numbers to theirs, the rest to the body. */
export function matchMasterPlaceholder(
  list: readonly Placeholder[],
  type: string,
): Placeholder | undefined {
  const wanted = TITLE_TYPES.has(type)
    ? 'title'
    : ['dt', 'ftr', 'sldNum', 'hdr'].includes(type)
      ? type
      : 'body';
  return list.find((item) => item.type === wanted);
}

function spPr(shape: El | undefined): El | undefined {
  return child(shape, 'p:spPr');
}

function xfrmOf(shape: El | undefined): El | undefined {
  if (!shape) return undefined;
  if (shape.name === 'p:graphicFrame') return child(shape, 'p:xfrm');
  if (shape.name === 'p:grpSp') return child(child(shape, 'p:grpSpPr'), 'a:xfrm');
  return child(spPr(shape), 'a:xfrm');
}

type RawBox = {
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  flipH: boolean;
  flipV: boolean;
};

function rawBox(xfrm: El | undefined): RawBox | null {
  const off = child(xfrm, 'a:off');
  const ext = child(xfrm, 'a:ext');
  const x = intAttr(off, 'x');
  const y = intAttr(off, 'y');
  const w = intAttr(ext, 'cx');
  const h = intAttr(ext, 'cy');
  if (x === undefined || y === undefined || w === undefined || h === undefined) return null;
  return {
    x,
    y,
    w: Math.max(0, w),
    h: Math.max(0, h),
    rotation: (intAttr(xfrm, 'rot') ?? 0) / 60_000,
    flipH: boolAttr(xfrm, 'flipH') === true,
    flipV: boolAttr(xfrm, 'flipV') === true,
  };
}

/** Maps a box from a group's child space out through every enclosing group, to points. */
export function place(box: RawBox, frames: readonly Frame[]): Placement {
  let { x, y, w, h, rotation, flipH, flipV } = box;
  for (const frame of frames) {
    x = frame.offX + (x - frame.chOffX) * frame.scaleX;
    y = frame.offY + (y - frame.chOffY) * frame.scaleY;
    w *= frame.scaleX;
    h *= frame.scaleY;
    let cx = x + w / 2;
    let cy = y + h / 2;
    if (frame.flipH) {
      cx = 2 * frame.centerX - cx;
      flipH = !flipH;
      rotation = -rotation;
    }
    if (frame.flipV) {
      cy = 2 * frame.centerY - cy;
      flipV = !flipV;
      rotation = -rotation;
    }
    if (frame.rotation !== 0) {
      const radians = (frame.rotation * Math.PI) / 180;
      const dx = cx - frame.centerX;
      const dy = cy - frame.centerY;
      cx = frame.centerX + dx * Math.cos(radians) - dy * Math.sin(radians);
      cy = frame.centerY + dx * Math.sin(radians) + dy * Math.cos(radians);
      rotation += frame.rotation;
    }
    x = cx - w / 2;
    y = cy - h / 2;
  }
  return {
    x: pt(x),
    y: pt(y),
    width: pt(w),
    height: pt(h),
    rotation: ((rotation % 360) + 360) % 360,
    flipH,
    flipV,
  };
}

function groupFrame(group: El): Frame | null {
  const xfrm = xfrmOf(group);
  const box = rawBox(xfrm);
  if (!box) return null;
  const chOff = child(xfrm, 'a:chOff');
  const chExt = child(xfrm, 'a:chExt');
  const chW = intAttr(chExt, 'cx') ?? box.w;
  const chH = intAttr(chExt, 'cy') ?? box.h;
  return {
    offX: box.x,
    offY: box.y,
    chOffX: intAttr(chOff, 'x') ?? box.x,
    chOffY: intAttr(chOff, 'y') ?? box.y,
    scaleX: chW > 0 ? box.w / chW : 1,
    scaleY: chH > 0 ? box.h / chH : 1,
    rotation: box.rotation,
    flipH: box.flipH,
    flipV: box.flipV,
    centerX: box.x + box.w / 2,
    centerY: box.y + box.h / 2,
  };
}

/* Fills and lines */

const FILL_NAMES = [
  'a:noFill',
  'a:solidFill',
  'a:gradFill',
  'a:pattFill',
  'a:blipFill',
  'a:grpFill',
];

type Fill = { paint: Paint | null; image: El | null };

function fillOf(element: El, colors: ColorContext, features: FeatureCounts): Fill {
  switch (element.name) {
    case 'a:solidFill':
      return { paint: colorIn(element, colors), image: null };
    case 'a:gradFill':
      count(features, 'gradientFill');
      return { paint: firstGradientStop(element, colors), image: null };
    case 'a:pattFill':
      count(features, 'patternFill');
      return { paint: colorIn(child(element, 'a:fgClr'), colors), image: null };
    case 'a:blipFill':
      return { paint: null, image: element };
    default:
      return { paint: null, image: null };
  }
}

function firstOf(element: El | undefined, names: readonly string[]): El | undefined {
  return element?.children.find((item) => names.includes(item.name));
}

/** A theme style list entry (`a:fillStyleLst`, `a:lnStyleLst`, `a:bgFillStyleLst`) by 1-based index. */
function themeStyle(theme: El | undefined, list: string, index: number): El | undefined {
  const entries =
    child(child(child(theme, 'a:themeElements'), 'a:fmtScheme'), list)?.children ?? [];
  return entries[index - 1];
}

function arrow(end: El | undefined): ArrowEnd {
  const type = attr(end, 'type') ?? 'none';
  if (type === 'none') return 'none';
  if (type === 'oval') return 'oval';
  if (type === 'diamond') return 'diamond';
  return 'triangle';
}

function strokeOf(
  lines: readonly (El | undefined)[],
  style: El | undefined,
  context: { colors: ColorContext; theme: El | undefined; features: FeatureCounts },
): Stroke | null {
  const ln = lines.find((line) => line !== undefined);
  const lnRef = child(style, 'a:lnRef');
  const refIndex = intAttr(lnRef, 'idx') ?? 0;
  const themeLine = refIndex > 0 ? themeStyle(context.theme, 'a:lnStyleLst', refIndex) : undefined;
  const refPaint = colorIn(lnRef, context.colors);

  let paint: Paint | null = null;
  const ownFill = firstOf(ln, FILL_NAMES);
  if (ownFill) {
    if (ownFill.name === 'a:noFill') return null;
    paint = fillOf(ownFill, context.colors, context.features).paint;
  } else if (refIndex > 0) {
    const themeFill = firstOf(themeLine, FILL_NAMES);
    if (themeFill?.name === 'a:noFill') return null;
    paint = themeFill
      ? fillOf(themeFill, { ...context.colors, placeholder: refPaint ?? undefined }, {}).paint
      : refPaint;
  } else return null;
  if (!paint) return null;
  const width = intAttr(ln, 'w') ?? intAttr(themeLine, 'w') ?? 9_525;
  return {
    paint,
    width: Math.max(0.1, Math.min(pt(width), 200)),
    head: arrow(child(ln, 'a:headEnd') ?? child(themeLine, 'a:headEnd')),
    tail: arrow(child(ln, 'a:tailEnd') ?? child(themeLine, 'a:tailEnd')),
  };
}

function countEffects(properties: El | undefined, features: FeatureCounts): void {
  const effects = child(properties, 'a:effectLst');
  if (effects) {
    if (
      effects.children.some((item) =>
        ['a:outerShdw', 'a:innerShdw', 'a:prstShdw'].includes(item.name),
      )
    ) {
      count(features, 'shadow');
    }
    if (
      effects.children.some((item) =>
        ['a:glow', 'a:reflection', 'a:softEdge', 'a:blur'].includes(item.name),
      )
    ) {
      count(features, 'effect');
    }
  }
  if (child(properties, 'a:scene3d') || child(properties, 'a:sp3d')) count(features, 'effect');
}

/* Pictures */

export function sniffImage(bytes: Uint8Array, name: string): ImageFormat {
  const b = bytes;
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'gif';
  if (b[0] === 0x42 && b[1] === 0x4d) return 'bmp';
  if (
    (b[0] === 0x49 && b[1] === 0x49 && b[2] === 0x2a) ||
    (b[0] === 0x4d && b[1] === 0x4d && b[3] === 0x2a)
  ) {
    return 'tiff';
  }
  if (
    b[0] === 0x52 &&
    b[1] === 0x49 &&
    b[2] === 0x46 &&
    b[3] === 0x46 &&
    b[8] === 0x57 &&
    b[9] === 0x45
  )
    return 'webp';
  if (
    b[0] === 0x01 &&
    b[1] === 0x00 &&
    b[2] === 0x00 &&
    b[3] === 0x00 &&
    b[40] === 0x20 &&
    b[41] === 0x45
  )
    return 'emf';
  if (b[0] === 0xd7 && b[1] === 0xcd && b[2] === 0xc6 && b[3] === 0x9a) return 'wmf';
  const extension = name.toLowerCase().split('.').pop() ?? '';
  if (extension === 'emf' || extension === 'emz') return 'emf';
  if (extension === 'wmf' || extension === 'wmz') return 'wmf';
  if (extension === 'svg') return 'svg';
  return 'unknown';
}

/**
 * The picture a blip points to. Null (and counted) when it is linked from
 * outside the file, missing, or in a vector format no browser draws.
 */
function imageOf(
  blipFill: El | undefined,
  source: Source,
  pkg: Package,
  features: FeatureCounts,
): ImageRef | null {
  const blip = child(blipFill, 'a:blip');
  if (!blip) return null;
  const embed = attr(blip, 'r:embed');
  const link = attr(blip, 'r:link');
  if (!embed) {
    if (link) count(features, 'linkedPicture');
    return null;
  }
  const rel = source.rels.get(embed);
  if (!rel || rel.external || !rel.target) {
    count(features, rel?.external ? 'linkedPicture' : 'damagedPicture');
    return null;
  }
  const bytes = pkg.bytes(rel.target);
  if (!bytes) {
    count(features, 'damagedPicture');
    return null;
  }
  const format = sniffImage(bytes, rel.target);
  if (format === 'emf' || format === 'wmf') {
    count(features, 'vectorPicture');
    return null;
  }
  return { key: rel.target, bytes, format };
}

function cropOf(blipFill: El | undefined): Crop {
  const rect = child(blipFill, 'a:srcRect');
  const side = (name: string) =>
    Math.max(-10, Math.min(0.99, (intAttr(rect, name) ?? 0) / 100_000));
  return { left: side('l'), top: side('t'), right: side('r'), bottom: side('b') };
}

/* The reader */

function geometryOf(
  properties: readonly (El | undefined)[],
  width: number,
  height: number,
): ShapePath[] | null | 'none' {
  for (const element of properties) {
    const preset = child(element, 'a:prstGeom');
    if (preset)
      return presetPaths(
        attr(preset, 'prst') ?? 'rect',
        width,
        height,
        adjustments(child(preset, 'a:avLst')),
      );
    const custom = child(element, 'a:custGeom');
    if (custom) return customPaths(custom, width, height);
  }
  return 'none';
}

type SlideParts = {
  pkg: Package;
  theme: El | undefined;
  defaults: LevelStyles;
  tableStyles: El | undefined;
};

function textContext(
  state: ReadState,
  near: LevelStyles[],
  far: LevelStyles[],
  bodies: (El | undefined)[],
  fontColor: Paint | null,
): TextContext {
  return {
    colors: state.colors,
    near,
    far,
    fontColor,
    bodies,
    slideNumber: state.slideNumber,
    features: state.features,
  };
}

function readShape(
  shape: El,
  source: Source,
  frames: readonly Frame[],
  state: ReadState,
  parts: SlideParts,
  isSlide: boolean,
): void {
  const ph = isSlide ? placeholderOf(shape) : null;
  const layoutPh =
    ph && state.layout ? matchLayoutPlaceholder(state.layout.placeholders, ph) : undefined;
  const effectiveType = layoutPh?.type ?? ph?.type;
  const masterPh =
    ph && state.master && effectiveType
      ? matchMasterPlaceholder(state.master.placeholders, effectiveType)
      : undefined;
  const chain = [shape, layoutPh?.element, masterPh?.element];

  let box: RawBox | null = null;
  for (const element of chain) {
    box = rawBox(xfrmOf(element));
    if (box) break;
  }
  if (!box) return;
  const placement = place(box, frames);
  const properties = chain.map(spPr);
  const style = child(shape, 'p:style');
  countEffects(spPr(shape), state.features);

  // Fill: the first shape properties that say anything, then the shape style.
  let fill: Fill = { paint: null, image: null };
  const ownFill = properties
    .map((element) => firstOf(element, FILL_NAMES))
    .find((element) => element !== undefined);
  if (ownFill) fill = fillOf(ownFill, state.colors, state.features);
  else {
    const fillRef = child(style, 'a:fillRef');
    const index = intAttr(fillRef, 'idx') ?? 0;
    if (index > 0) {
      const refPaint = colorIn(fillRef, state.colors);
      const themeFill = firstOf(themeStyle(parts.theme, 'a:fillStyleLst', index), FILL_NAMES);
      fill = themeFill
        ? fillOf(themeFill, { ...state.colors, placeholder: refPaint ?? undefined }, state.features)
        : { paint: refPaint, image: null };
      if (themeFill?.name === 'a:blipFill') fill = { paint: refPaint, image: null };
    }
  }
  const stroke = strokeOf(
    properties.map((element) => child(element, 'a:ln')),
    style,
    { colors: state.colors, theme: parts.theme, features: state.features },
  );

  const geometry = geometryOf(properties, placement.width, placement.height);
  const paths: ShapePath[] | null =
    geometry === 'none' ? [rectPath(placement.width, placement.height)] : geometry;
  const imageFill = fill.image ? imageOf(fill.image, source, parts.pkg, state.features) : null;

  const kind = !effectiveType
    ? 'other'
    : TITLE_TYPES.has(effectiveType)
      ? 'title'
      : ['dt', 'ftr', 'sldNum', 'hdr'].includes(effectiveType)
        ? 'other'
        : 'body';
  const master = state.master;
  const far: LevelStyles[] = master
    ? kind === 'title'
      ? [master.title]
      : kind === 'body'
        ? [master.body]
        : [parts.defaults, master.other]
    : [parts.defaults];
  const near = [layoutPh?.element, masterPh?.element].map((element) =>
    levelStyles(child(child(element, 'p:txBody'), 'a:lstStyle')),
  );
  const bodies = [layoutPh?.element, masterPh?.element].map((element) =>
    child(child(element, 'p:txBody'), 'a:bodyPr'),
  );
  const fontColor = colorIn(child(style, 'a:fontRef'), state.colors);
  const text = readTextFrame(
    child(shape, 'p:txBody'),
    textContext(state, near, far, bodies, fontColor),
  );

  const visible = fill.paint !== null || imageFill !== null || stroke !== null;
  if (paths === null && visible) count(state.features, 'unsupportedShape');
  if (!visible && text === null) return;
  state.items.push({ kind: 'shape', placement, paths, fill: fill.paint, imageFill, stroke, text });
}

function mediaKind(picture: El, source: Source): 'video' | 'audio' | null {
  const nvPr = child(child(picture, 'p:nvPicPr'), 'p:nvPr');
  if (!nvPr) return null;
  if (child(nvPr, 'a:videoFile') || child(nvPr, 'a:quickTimeFile')) return 'video';
  if (child(nvPr, 'a:audioFile') || child(nvPr, 'a:wavAudioFile') || child(nvPr, 'a:audioCd'))
    return 'audio';
  const stack = [...nvPr.children];
  while (stack.length > 0) {
    const item = stack.pop() as El;
    if (item.name === 'p14:media') {
      const rel = source.rels.get(attr(item, 'r:embed') ?? '');
      return rel?.type.includes('audio') ? 'audio' : 'video';
    }
    stack.push(...item.children);
  }
  return null;
}

function readPicture(
  picture: El,
  source: Source,
  frames: readonly Frame[],
  state: ReadState,
  parts: SlideParts,
  isSlide: boolean,
): void {
  const media = mediaKind(picture, source);
  if (media) count(state.features, media);
  const ph = isSlide ? placeholderOf(picture) : null;
  const layoutPh =
    ph && state.layout ? matchLayoutPlaceholder(state.layout.placeholders, ph) : undefined;
  let box: RawBox | null = null;
  for (const element of [picture, layoutPh?.element]) {
    box = rawBox(xfrmOf(element));
    if (box) break;
  }
  if (!box) return;
  const blipFill = child(picture, 'p:blipFill');
  countEffects(spPr(picture), state.features);
  const image = imageOf(blipFill, source, parts.pkg, state.features);
  if (!image) return;
  const placement = place(box, frames);
  const geometry = geometryOf([spPr(picture)], placement.width, placement.height);
  const stroke = strokeOf([child(spPr(picture), 'a:ln')], child(picture, 'p:style'), {
    colors: state.colors,
    theme: parts.theme,
    features: state.features,
  });
  const preset = attr(child(spPr(picture), 'a:prstGeom'), 'prst') ?? 'rect';
  state.items.push({
    kind: 'picture',
    placement,
    image,
    crop: cropOf(blipFill),
    clip: geometry === 'none' || preset === 'rect' ? null : geometry,
    stroke,
  });
}

/* Tables */

type TableStyle = { parts: Map<string, El> } | null;

function tableStyleFor(
  tableStyles: El | undefined,
  id: string | undefined,
): TableStyle | 'missing' {
  if (!id) return null;
  for (const style of children(tableStyles, 'a:tblStyle')) {
    if (attr(style, 'styleId') === id) {
      const parts = new Map<string, El>();
      for (const part of style.children) parts.set(part.name.replace(/^a:/, ''), part);
      return { parts };
    }
  }
  return 'missing';
}

const GREY_GRID: Stroke = {
  paint: { rgb: [0.55, 0.55, 0.55], alpha: 1 },
  width: 0.75,
  head: 'none',
  tail: 'none',
};

function readTable(
  frame: El,
  table: El,
  frames: readonly Frame[],
  state: ReadState,
  parts: SlideParts,
): void {
  const box = rawBox(xfrmOf(frame));
  if (!box) return;
  const placement = place(box, frames);
  const scaleX = box.w > 0 ? placement.width / pt(box.w) : 1;
  const scaleY = box.h > 0 ? placement.height / pt(box.h) : 1;
  const tblPr = child(table, 'a:tblPr');
  const firstRow = boolAttr(tblPr, 'firstRow') === true;
  const bandRow = boolAttr(tblPr, 'bandRow') === true;
  const found = tableStyleFor(parts.tableStyles, child(tblPr, 'a:tableStyleId')?.text.trim());
  if (found === 'missing') count(state.features, 'tableStyle');
  const style = found === 'missing' ? null : found;
  const columns = children(child(table, 'a:tblGrid'), 'a:gridCol').map(
    (column) => pt(Math.max(0, intAttr(column, 'w') ?? 0)) * scaleX,
  );
  if (columns.length === 0) return;
  const tableFill = colorIn(child(tblPr, 'a:solidFill'), state.colors);
  const rowsXml = children(table, 'a:tr');
  const rows: TableRow[] = [];
  const master = state.master;

  const styleParts = (rowIndex: number): El[] => {
    if (!style) return [];
    const list: El[] = [];
    const add = (name: string) => {
      const part = style.parts.get(name);
      if (part) list.push(part);
    };
    if (firstRow && rowIndex === 0) add('firstRow');
    else if (bandRow && (rowIndex - (firstRow ? 1 : 0)) % 2 === 0) add('band1H');
    add('wholeTbl');
    return list;
  };

  const styleBorder = (partsList: El[], side: string): Stroke | null | undefined => {
    for (const part of partsList) {
      const ln = child(child(child(child(part, 'a:tcStyle'), 'a:tcBdr'), `a:${side}`), 'a:ln');
      if (!ln) continue;
      return strokeOf([ln], undefined, { colors: state.colors, theme: parts.theme, features: {} });
    }
    return undefined;
  };

  rowsXml.forEach((row, rowIndex) => {
    const cells: TableCell[] = [];
    let column = 0;
    const partsList = styleParts(rowIndex);
    for (const cell of children(row, 'a:tc')) {
      const span = Math.max(1, Math.min(intAttr(cell, 'gridSpan') ?? 1, columns.length));
      const rowSpan = Math.max(
        1,
        Math.min(intAttr(cell, 'rowSpan') ?? 1, rowsXml.length - rowIndex),
      );
      const merged = boolAttr(cell, 'hMerge') === true || boolAttr(cell, 'vMerge') === true;
      // Every grid column has its own a:tc; a spanned one is followed by hMerge cells.
      const at = column;
      column += 1;
      if (merged || at >= columns.length) continue;
      const tcPr = child(cell, 'a:tcPr');

      let fill: Paint | null = null;
      const ownFill = firstOf(tcPr, FILL_NAMES);
      if (ownFill) fill = fillOf(ownFill, state.colors, state.features).paint;
      else {
        for (const part of partsList) {
          const styleFill = child(child(part, 'a:tcStyle'), 'a:fill');
          const solid = firstOf(styleFill, FILL_NAMES);
          if (solid) {
            fill = fillOf(solid, state.colors, {}).paint;
            break;
          }
          const ref = child(child(part, 'a:tcStyle'), 'a:fillRef');
          if (ref) {
            fill = colorIn(ref, state.colors);
            break;
          }
        }
        fill ??= tableFill;
      }

      let textPaint: Paint | null = null;
      let textBold: boolean | undefined;
      for (const part of partsList) {
        const txStyle = child(part, 'a:tcTxStyle');
        if (!txStyle) continue;
        textPaint ??=
          colorIn(txStyle, state.colors) ?? colorIn(child(txStyle, 'a:fontRef'), state.colors);
        if (textBold === undefined && attr(txStyle, 'b') !== undefined)
          textBold = attr(txStyle, 'b') === 'on';
      }

      const lastColumn = at + span >= columns.length;
      const lastRow = rowIndex + rowSpan >= rowsXml.length;
      const border = (own: string, styleSide: string): Stroke | null => {
        const ln = child(tcPr, own);
        if (ln)
          return strokeOf([ln], undefined, {
            colors: state.colors,
            theme: parts.theme,
            features: {},
          });
        if (style) return styleBorder(partsList, styleSide) ?? null;
        return found === 'missing' ? GREY_GRID : null;
      };

      const far: LevelStyles[] = master ? [parts.defaults, master.other] : [parts.defaults];
      const context = {
        ...textContext(state, [], far, [], textPaint),
        ...(textBold !== undefined ? { styleBold: textBold } : {}),
      };
      const inset = (name: string, fallback: number) =>
        Math.max(0, pt(intAttr(tcPr, name) ?? fallback));
      const anchor = attr(tcPr, 'anchor');
      const text =
        readTextFrame(
          child(cell, 'a:txBody'),
          context,
          {
            left: inset('marL', 91_440),
            right: inset('marR', 91_440),
            top: inset('marT', 45_720),
            bottom: inset('marB', 45_720),
          },
          anchor === 'ctr' ? 'middle' : anchor === 'b' ? 'bottom' : 'top',
        ) ?? emptyFrame();
      cells.push({
        column: at,
        columnSpan: Math.min(span, columns.length - at),
        rowSpan,
        text,
        fill,
        borders: {
          left: border('a:lnL', at === 0 ? 'left' : 'insideV'),
          right: border('a:lnR', lastColumn ? 'right' : 'insideV'),
          top: border('a:lnT', rowIndex === 0 ? 'top' : 'insideH'),
          bottom: border('a:lnB', lastRow ? 'bottom' : 'insideH'),
        },
      });
    }
    rows.push({ height: pt(Math.max(0, intAttr(row, 'h') ?? 0)) * scaleY, cells });
  });
  state.items.push({ kind: 'table', placement, columns, rows });
}

function emptyFrame(): TextFrame {
  return {
    paragraphs: [],
    insets: { left: 0, top: 0, right: 0, bottom: 0 },
    anchor: 'top',
    wrap: true,
    fontScale: 1,
    spacingReduction: 0,
    rotation: 0,
  };
}

function readGraphicFrame(
  frame: El,
  source: Source,
  frames: readonly Frame[],
  state: ReadState,
  parts: SlideParts,
): void {
  const data = path(frame, 'a:graphic', 'a:graphicData');
  const uri = attr(data, 'uri') ?? '';
  const table = child(data, 'a:tbl');
  if (table) readTable(frame, table, frames, state, parts);
  else if (/\/chart(?:ex)?$|chartex/i.test(uri)) count(state.features, 'chart');
  else if (/\/diagram$/i.test(uri)) count(state.features, 'smartArt');
  else if (/\/ole$/i.test(uri)) {
    count(state.features, 'embeddedObject');
    // An embedded object carries a picture of itself; draw it when the browser can.
    const queue = [...(data?.children ?? [])];
    let head = 0;
    while (head < queue.length) {
      const item = queue[head++] as El;
      if (item.name === 'p:pic') {
        const box = rawBox(xfrmOf(frame));
        const image = imageOf(child(item, 'p:blipFill'), source, parts.pkg, {});
        if (box && image) {
          state.items.push({
            kind: 'picture',
            placement: place(box, frames),
            image,
            crop: cropOf(child(item, 'p:blipFill')),
            clip: null,
            stroke: null,
          });
        }
        return;
      }
      if (item.name !== 'mc:Choice') queue.push(...item.children);
    }
  } else count(state.features, 'unsupportedShape');
}

const SHAPE_ELEMENTS = new Set(['p:sp', 'p:pic', 'p:grpSp', 'p:graphicFrame', 'p:cxnSp']);
const EQUATION = new Set(['a14:m']);

function readTree(
  tree: El,
  source: Source,
  frames: readonly Frame[],
  state: ReadState,
  parts: SlideParts,
  isSlide: boolean,
): void {
  if (frames.length > MAX_GROUP_DEPTH) throw new ToolError(s.tooDeep(state.slideNumber));
  for (const element of tree.children) {
    state.shapes += 1;
    if (state.shapes > MAX_SHAPES) {
      throw new ToolError(s.tooManyShapes(state.slideNumber, formatNumber(MAX_SHAPES, 0)));
    }
    if (boolAttr(child(nonVisual(element), 'p:cNvPr'), 'hidden') === true) continue;
    // A master's or layout's placeholders are prompts for the slide, never drawn themselves.
    if (!isSlide && placeholderOf(element)) continue;
    switch (element.name) {
      case 'p:sp':
      case 'p:cxnSp':
        readShape(element, source, frames, state, parts, isSlide);
        break;
      case 'p:pic':
        readPicture(element, source, frames, state, parts, isSlide);
        break;
      case 'p:graphicFrame':
        readGraphicFrame(element, source, frames, state, parts);
        break;
      case 'p:grpSp': {
        const frame = groupFrame(element);
        if (frame) readTree(element, source, [frame, ...frames], state, parts, isSlide);
        break;
      }
      case 'p:contentPart':
        count(state.features, 'unsupportedShape');
        break;
      case 'mc:AlternateContent': {
        const choice = child(element, 'mc:Choice');
        const fallback = child(element, 'mc:Fallback');
        const equation = hasDescendant(choice, EQUATION);
        if (equation) count(state.features, 'equation');
        const usable = !equation && choice?.children.some((item) => SHAPE_ELEMENTS.has(item.name));
        const branch = usable ? choice : fallback;
        if (branch) readTree(branch, source, frames, state, parts, isSlide);
        break;
      }
      default:
        break;
    }
  }
}

function backgroundOf(
  owners: readonly { element: El | undefined; source: Source }[],
  state: ReadState,
  parts: SlideParts,
): Background {
  for (const owner of owners) {
    const bg = path(owner.element, 'p:cSld', 'p:bg');
    if (!bg) continue;
    const bgPr = child(bg, 'p:bgPr');
    if (bgPr) {
      const fill = firstOf(bgPr, FILL_NAMES);
      if (!fill || fill.name === 'a:noFill') return { paint: WHITE };
      const result = fillOf(fill, state.colors, state.features);
      if (result.image) {
        const image = imageOf(result.image, owner.source, parts.pkg, state.features);
        return image ? { image } : { paint: WHITE };
      }
      return result.paint ? { paint: result.paint } : { paint: WHITE };
    }
    const bgRef = child(bg, 'p:bgRef');
    if (bgRef) {
      const refPaint = colorIn(bgRef, state.colors);
      const index = intAttr(bgRef, 'idx') ?? 0;
      const themeFill =
        index >= 1001
          ? firstOf(themeStyle(parts.theme, 'a:bgFillStyleLst', index - 1000), FILL_NAMES)
          : undefined;
      if (themeFill && themeFill.name !== 'a:blipFill') {
        const result = fillOf(
          themeFill,
          { ...state.colors, placeholder: refPaint ?? undefined },
          state.features,
        );
        if (result.paint) return { paint: result.paint };
      }
      return refPaint ? { paint: refPaint } : { paint: WHITE };
    }
  }
  return { paint: WHITE };
}

function countAnimations(slide: El, features: FeatureCounts): void {
  const timing = child(slide, 'p:timing');
  if (timing && hasDescendant(timing, new Set(['p:par', 'p:anim', 'p:animEffect', 'p:set']))) {
    const targets = new Set<string>();
    const stack = [...timing.children];
    while (stack.length > 0) {
      const item = stack.pop() as El;
      if (item.name === 'p:spTgt') targets.add(attr(item, 'spid') ?? '');
      stack.push(...item.children);
    }
    count(features, 'animation', Math.max(1, targets.size));
  }
  const transition =
    child(slide, 'p:transition') ??
    children(slide, 'mc:AlternateContent')
      .flatMap((alternate) => alternate.children)
      .flatMap((branch) => children(branch, 'p:transition'))[0];
  if (transition && transition.children.length + Object.keys(transition.attrs).length > 0) {
    count(features, 'transition');
  }
}

/**
 * Opens a .pptx: unpacks it within the caps, reads the slide list, size and
 * title. Slides are read one at a time with `readSlide`, so a long deck
 * never sits in memory as a model all at once.
 */
export async function openPptx(data: Uint8Array): Promise<Presentation> {
  const pkg = await openPackage(data);
  const office = relOfType(pkg.rels(''), 'officeDocument');
  const presentationPart = office?.target ?? 'ppt/presentation.xml';
  const presentation = pkg.has(presentationPart) ? pkg.xml(presentationPart) : undefined;
  if (!presentation || presentation.name !== 'p:presentation') throw new ToolError(s.notAPptx);

  const size = child(presentation, 'p:sldSz');
  const cx = intAttr(size, 'cx') ?? 9_144_000;
  const cy = intAttr(size, 'cy') ?? 6_858_000;
  // PowerPoint allows 1 to 56 inches a side.
  const valid = (value: number) => value >= 914_400 / 2 && value <= 51_206_400;
  if (!valid(cx) || !valid(cy)) throw new ToolError(s.slideSize);

  const presentationRels = pkg.rels(presentationPart);
  const ids = children(child(presentation, 'p:sldIdLst'), 'p:sldId');
  if (ids.length > MAX_LISTED_SLIDES) {
    throw new ToolError(
      s.tooManySlides(formatNumber(ids.length, 0), formatNumber(MAX_LISTED_SLIDES, 0)),
    );
  }
  const slideParts = ids
    .map((id) => presentationRels.get(attr(id, 'r:id') ?? ''))
    .filter(
      (rel): rel is Relationship => rel !== undefined && rel.target !== null && pkg.has(rel.target),
    )
    .map((rel) => rel.target as string);
  if (slideParts.length === 0) throw new ToolError(s.noSlides);

  const tableStylesRel = relOfType(presentationRels, 'tableStyles');
  const parts: Omit<SlideParts, 'theme'> = {
    pkg,
    defaults: levelStyles(child(presentation, 'p:defaultTextStyle')),
    tableStyles: tableStylesRel?.target ? pkg.xml(tableStylesRel.target) : undefined,
  };

  const features: FeatureCounts = {};
  const embedded = children(child(presentation, 'p:embeddedFontLst'), 'p:embeddedFont').length;
  if (embedded > 0) features.embeddedFont = embedded;

  let title: string | null = null;
  const core = relOfType(pkg.rels(''), 'core-properties');
  if (core?.target && pkg.has(core.target)) {
    const text = child(pkg.xml(core.target), 'dc:title')?.text.replace(/\s+/g, ' ').trim();
    if (text) title = text.slice(0, 300);
  }

  const masters = new Map<string, MasterInfo>();
  const layouts = new Map<string, LayoutInfo>();

  const masterInfo = (part: string): MasterInfo | null => {
    const cached = masters.get(part);
    if (cached) return cached;
    const element = pkg.xml(part);
    if (!element) return null;
    const rels = pkg.rels(part);
    const themeRel = relOfType(rels, 'theme');
    const theme = themeRel?.target ? pkg.xml(themeRel.target) : undefined;
    const styles = child(element, 'p:txStyles');
    const info: MasterInfo = {
      part,
      element,
      rels,
      theme,
      colors: themeColors(theme),
      map: colorMap(child(element, 'p:clrMap')),
      placeholders: placeholdersIn(element),
      title: levelStyles(child(styles, 'p:titleStyle')),
      body: levelStyles(child(styles, 'p:bodyStyle')),
      other: levelStyles(child(styles, 'p:otherStyle')),
    };
    masters.set(part, info);
    return info;
  };

  const layoutInfo = (part: string): LayoutInfo | null => {
    const cached = layouts.get(part);
    if (cached) return cached;
    const element = pkg.xml(part);
    if (!element) return null;
    const rels = pkg.rels(part);
    const masterRel = relOfType(rels, 'slideMaster');
    const master = masterRel?.target ? masterInfo(masterRel.target) : null;
    if (!master) return null;
    const info: LayoutInfo = { part, element, rels, placeholders: placeholdersIn(element), master };
    layouts.set(part, info);
    return info;
  };

  const isHidden = (index: number): boolean => {
    const part = slideParts[index];
    if (part === undefined) return false;
    // Only the root element's attributes matter: read them from the start of the part, unparsed.
    const head = new TextDecoder().decode((pkg.bytes(part) ?? new Uint8Array()).subarray(0, 4096));
    const root = /<p:sld\b[^>]*>/.exec(head)?.[0] ?? '';
    return /\sshow=["'](?:0|false)["']/.test(root);
  };

  const readSlide = (index: number, options: { notes?: boolean } = {}): Slide => {
    const part = slideParts[index];
    if (part === undefined) throw new RangeError(`No slide ${index}`);
    const slide = pkg.xml(part, false);
    if (!slide) throw new ToolError(s.damagedPart(part));
    const rels = pkg.rels(part);
    const layoutRel = relOfType(rels, 'slideLayout');
    const layout = layoutRel?.target ? layoutInfo(layoutRel.target) : null;
    const master = layout?.master ?? null;

    let map = master?.map ?? colorMap(undefined);
    for (const owner of [layout?.element, slide]) {
      const override = path(owner, 'p:clrMapOvr', 'a:overrideClrMapping');
      if (override) map = colorMap(override, map);
    }
    const features: FeatureCounts = {};
    const state: ReadState = {
      features,
      items: [],
      shapes: 0,
      slideNumber: index + 1,
      colors: { theme: master?.colors ?? new Map(), map },
      layout,
      master,
    };
    const partsForSlide: SlideParts = { ...parts, theme: master?.theme };

    const showMaster = (element: El | undefined) =>
      attr(element, 'showMasterSp') !== '0' && attr(element, 'showMasterSp') !== 'false';
    if (master && layout && showMaster(slide) && showMaster(layout.element)) {
      const tree = path(master.element, 'p:cSld', 'p:spTree');
      if (tree)
        readTree(tree, { part: master.part, rels: master.rels }, [], state, partsForSlide, false);
    }
    if (layout && showMaster(slide)) {
      const tree = path(layout.element, 'p:cSld', 'p:spTree');
      if (tree)
        readTree(tree, { part: layout.part, rels: layout.rels }, [], state, partsForSlide, false);
    }
    const tree = path(slide, 'p:cSld', 'p:spTree');
    if (tree) readTree(tree, { part, rels }, [], state, partsForSlide, true);

    const background = backgroundOf(
      [
        { element: slide, source: { part, rels } },
        ...(layout
          ? [{ element: layout.element, source: { part: layout.part, rels: layout.rels } }]
          : []),
        ...(master
          ? [{ element: master.element, source: { part: master.part, rels: master.rels } }]
          : []),
      ],
      state,
      partsForSlide,
    );
    countAnimations(slide, features);

    let notes: string[] = [];
    if (options.notes) {
      const notesRel = relOfType(rels, 'notesSlide');
      if (notesRel?.target && pkg.has(notesRel.target))
        notes = notesText(pkg.xml(notesRel.target, false));
    }
    const show = attr(slide, 'show');
    const hidden = show === '0' || show === 'false';
    return { index, hidden, background, items: state.items, notes, features };
  };

  return {
    width: pt(cx),
    height: pt(cy),
    slideCount: slideParts.length,
    title,
    features,
    isHidden,
    readSlide,
  };
}
