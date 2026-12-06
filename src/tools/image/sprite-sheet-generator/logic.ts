import { ToolError } from '@/lib/errors';
import { baseName, uniqueNames } from '@/lib/files';
import { code } from '@/lib/strings';
import { MAX_PADDING, type Options } from './options';
import { s } from './strings';

export type Size = { width: number; height: number };
export type Frame = { x: number; y: number; width: number; height: number };
export type Sheet = Size & { frames: Frame[] };

/** iOS Safari draws nothing on a canvas over 4096 × 4096; keep every sheet within it. */
export const MAX_SHEET_SIDE = 4096;

type Rect = { x: number; y: number; w: number; h: number };

function checkPadding(padding: number): number {
  if (!Number.isInteger(padding) || padding < 0 || padding > MAX_PADDING) {
    throw new ToolError(s.badPadding(MAX_PADDING));
  }
  return padding;
}

/** The next power of two at or above `value` (1 for anything up to 1). */
export function nextPowerOfTwo(value: number): number {
  let result = 1;
  while (result < value) result *= 2;
  return result;
}

function contains(outer: Rect, inner: Rect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.w <= outer.x + outer.w &&
    inner.y + inner.h <= outer.y + outer.h
  );
}

/** Splits every free rectangle that `used` overlaps into the parts of it left free. */
function splitFree(free: Rect[], used: Rect): Rect[] {
  const kept: Rect[] = [];
  const added: Rect[] = [];
  for (const rect of free) {
    const overlaps =
      used.x < rect.x + rect.w &&
      used.x + used.w > rect.x &&
      used.y < rect.y + rect.h &&
      used.y + used.h > rect.y;
    if (!overlaps) {
      kept.push(rect);
      continue;
    }
    if (used.x > rect.x) added.push({ x: rect.x, y: rect.y, w: used.x - rect.x, h: rect.h });
    if (used.x + used.w < rect.x + rect.w) {
      const x = used.x + used.w;
      added.push({ x, y: rect.y, w: rect.x + rect.w - x, h: rect.h });
    }
    if (used.y > rect.y) added.push({ x: rect.x, y: rect.y, w: rect.w, h: used.y - rect.y });
    if (used.y + used.h < rect.y + rect.h) {
      const y = used.y + used.h;
      added.push({ x: rect.x, y, w: rect.w, h: rect.y + rect.h - y });
    }
  }
  // Drop rectangles wholly inside another: they add nothing and slow every later search. The
  // kept ones were already pruned against each other, so only the new ones need comparing.
  const fresh = added.filter(
    (rect, index) =>
      !kept.some((other) => contains(other, rect)) &&
      !added.some(
        (other, j) => j !== index && contains(other, rect) && (j < index || !contains(rect, other)),
      ),
  );
  return [...kept.filter((rect) => !fresh.some((other) => contains(other, rect))), ...fresh];
}

/**
 * MaxRects packing (best short side fit) into a strip `binWidth` wide and unbounded in height.
 * Returns each size's top-left corner, in the order given.
 */
export function maxRects(
  sizes: readonly Size[],
  binWidth: number,
): { x: number; y: number }[] | null {
  const order = sizes
    .map((size, index) => ({ ...size, index }))
    .sort(
      (a, b) =>
        Math.max(b.width, b.height) - Math.max(a.width, a.height) ||
        b.width * b.height - a.width * a.height ||
        a.index - b.index,
    );
  let free: Rect[] = [{ x: 0, y: 0, w: binWidth, h: Number.POSITIVE_INFINITY }];
  const placed: { x: number; y: number }[] = new Array<{ x: number; y: number }>(sizes.length);
  for (const item of order) {
    let best: Rect | null = null;
    let bestShort = Number.POSITIVE_INFINITY;
    let bestLong = Number.POSITIVE_INFINITY;
    let bestY = Number.POSITIVE_INFINITY;
    for (const rect of free) {
      if (item.width > rect.w || item.height > rect.h) continue;
      const leftW = rect.w - item.width;
      const leftH = rect.h - item.height;
      const short = Math.min(leftW, leftH);
      const long = Math.max(leftW, leftH);
      // In an endless strip the height left over is infinite, so prefer the lowest spot first.
      if (
        rect.y < bestY ||
        (rect.y === bestY && (short < bestShort || (short === bestShort && long < bestLong)))
      ) {
        best = rect;
        bestShort = short;
        bestLong = long;
        bestY = rect.y;
      }
    }
    if (!best) return null;
    placed[item.index] = { x: best.x, y: best.y };
    free = splitFree(free, { x: best.x, y: best.y, w: item.width, h: item.height });
  }
  return placed;
}

function packed(sizes: readonly Size[], padding: number): Sheet {
  // Each image takes its own size plus the padding after it; the sheet adds padding before.
  const inflated = sizes.map((size) => ({
    width: size.width + padding,
    height: size.height + padding,
  }));
  const widest = Math.max(...inflated.map((size) => size.width));
  const area = inflated.reduce((sum, size) => sum + size.width * size.height, 0);
  const total = inflated.reduce((sum, size) => sum + size.width, 0);
  // A sheet wider than the limit is refused anyway, so no wider strip is worth trying.
  const widestUseful = Math.max(widest, Math.min(total, MAX_SHEET_SIDE));
  const candidates = new Set<number>([widest, widestUseful]);
  for (
    let width = Math.max(widest, Math.floor(Math.sqrt(area)));
    width < widestUseful && candidates.size < 14;
    width = Math.ceil(width * 1.2)
  ) {
    candidates.add(width);
  }
  let best: Sheet | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const binWidth of candidates) {
    if (binWidth < widest) continue;
    const corners = maxRects(inflated, binWidth);
    if (!corners) continue;
    const frames = corners.map((corner, index) => ({
      x: corner.x + padding,
      y: corner.y + padding,
      width: sizes[index]?.width ?? 0,
      height: sizes[index]?.height ?? 0,
    }));
    const width = Math.max(...frames.map((frame) => frame.x + frame.width)) + padding;
    const height = Math.max(...frames.map((frame) => frame.y + frame.height)) + padding;
    const fits = width <= MAX_SHEET_SIDE && height <= MAX_SHEET_SIDE;
    // A sheet that fits always beats one that does not; then the smaller area, then squarer.
    const score = (fits ? 0 : 1e15) + width * height + Math.max(width, height) * 1e-6;
    if (score < bestScore) {
      bestScore = score;
      best = { width, height, frames };
    }
  }
  // The widest candidate always fits every image, so a result exists.
  return best ?? { width: 0, height: 0, frames: [] };
}

function inLine(sizes: readonly Size[], padding: number, across: boolean): Sheet {
  let cursor = padding;
  const frames = sizes.map((size) => {
    const frame = across ? { x: cursor, y: padding, ...size } : { x: padding, y: cursor, ...size };
    cursor += (across ? size.width : size.height) + padding;
    return frame;
  });
  const thickest = Math.max(...sizes.map((size) => (across ? size.height : size.width)));
  return across
    ? { width: cursor, height: thickest + 2 * padding, frames }
    : { width: thickest + 2 * padding, height: cursor, frames };
}

function grid(sizes: readonly Size[], padding: number): Sheet {
  const columns = Math.ceil(Math.sqrt(sizes.length));
  const rows = Math.ceil(sizes.length / columns);
  const cellWidth = Math.max(...sizes.map((size) => size.width));
  const cellHeight = Math.max(...sizes.map((size) => size.height));
  const frames = sizes.map((size, index) => ({
    x: padding + (index % columns) * (cellWidth + padding),
    y: padding + Math.floor(index / columns) * (cellHeight + padding),
    ...size,
  }));
  return {
    width: padding + columns * (cellWidth + padding),
    height: padding + rows * (cellHeight + padding),
    frames,
  };
}

/**
 * Where each image goes on the sheet, and the sheet's size. Throws a `ToolError` when the sheet
 * would pass 4096 pixels a side, or for padding outside 0 to 64.
 */
export function layoutSheet(
  sizes: readonly Size[],
  options: Pick<Options, 'layout' | 'padding' | 'powerOfTwo'>,
): Sheet {
  const padding = checkPadding(options.padding);
  if (sizes.length === 0) return { width: 0, height: 0, frames: [] };
  const sheet =
    options.layout === 'row'
      ? inLine(sizes, padding, true)
      : options.layout === 'column'
        ? inLine(sizes, padding, false)
        : options.layout === 'grid'
          ? grid(sizes, padding)
          : packed(sizes, padding);
  const width = options.powerOfTwo ? nextPowerOfTwo(sheet.width) : sheet.width;
  const height = options.powerOfTwo ? nextPowerOfTwo(sheet.height) : sheet.height;
  if (width > MAX_SHEET_SIDE || height > MAX_SHEET_SIDE) {
    throw new ToolError(s.tooLarge(width, height, MAX_SHEET_SIDE));
  }
  return { ...sheet, width, height };
}

/**
 * Throws a `ToolError` as soon as the images can no longer fit on one sheet, by side or by total
 * pixels, so a pile of photos is refused before every one of them is decoded and held in memory.
 */
export function checkArea(sizes: readonly Size[]): void {
  let area = 0;
  for (const size of sizes) {
    if (size.width > MAX_SHEET_SIDE || size.height > MAX_SHEET_SIDE) {
      throw new ToolError(s.tooLarge(size.width, size.height, MAX_SHEET_SIDE));
    }
    area += size.width * size.height;
  }
  if (area > MAX_SHEET_SIDE * MAX_SHEET_SIDE) throw new ToolError(s.tooManyPixels(MAX_SHEET_SIDE));
}

/** A safe CSS identifier fragment: lower case ASCII letters, digits, `-` and `_`. */
function slug(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** The class prefix and base file name, made safe; `sprite` when nothing usable is left. */
export function sheetPrefix(prefix: string): string {
  const safe = slug(prefix);
  return /^[a-z_]/.test(safe) ? safe : code`sprite${safe ? `-${safe}` : ''}`;
}

/** One CSS class per file, from its name, unique, in the order given. */
export function classNames(fileNames: readonly string[], prefix: string): string[] {
  const head = sheetPrefix(prefix);
  const used = new Set<string>();
  return fileNames.map((name, index) => {
    const base = code`${head}-${slug(baseName(name)) || String(index + 1)}`;
    let candidate = base;
    for (let n = 2; used.has(candidate); n += 1) candidate = code`${base}-${n}`;
    used.add(candidate);
    return candidate;
  });
}

/** The stylesheet: one shared rule for the sheet, then one rule per sprite. */
export function spriteCss(sheet: Sheet, classes: readonly string[], prefix: string): string {
  const head = sheetPrefix(prefix);
  const lines = [
    code`.${head} {`,
    code`  display: inline-block;`,
    code`  background-image: url("${head}.png");`,
    code`  background-repeat: no-repeat;`,
    code`}`,
  ];
  sheet.frames.forEach((frame, index) => {
    const position = code`${frame.x === 0 ? '0' : `-${frame.x}px`} ${frame.y === 0 ? '0' : `-${frame.y}px`}`;
    lines.push(
      '',
      code`.${classes[index] ?? head} {`,
      code`  width: ${frame.width}px;`,
      code`  height: ${frame.height}px;`,
      code`  background-position: ${position};`,
      code`}`,
    );
  });
  return `${lines.join('\n')}\n`;
}

/** The frame map, keyed by file name, in the hash layout most game engines and tools read. */
export function spriteJson(sheet: Sheet, fileNames: readonly string[], prefix: string): string {
  const keys = uniqueNames([...fileNames]);
  // File names come from the person: a file called __proto__ must stay an ordinary key.
  const frames: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  sheet.frames.forEach((frame, index) => {
    Object.defineProperty(frames, keys[index] ?? String(index), {
      value: {
        frame: { x: frame.x, y: frame.y, w: frame.width, h: frame.height },
        rotated: false,
        trimmed: false,
        spriteSourceSize: { x: 0, y: 0, w: frame.width, h: frame.height },
        sourceSize: { w: frame.width, h: frame.height },
      },
      enumerable: true,
    });
  });
  const map = {
    frames,
    meta: {
      image: code`${sheetPrefix(prefix)}.png`,
      size: { w: sheet.width, h: sheet.height },
      scale: '1',
    },
  };
  return `${JSON.stringify(map, null, 2)}\n`;
}
