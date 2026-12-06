import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** Most columns, and most rows, the painter draws. */
export const MAX_TRACKS = 12;

/** A grid of area names, row by row; null is an empty cell (a dot in CSS). */
export type AreaGrid = (string | null)[][];

export type Area = {
  name: string;
  /** 1-based grid lines, end exclusive, as grid-area uses them. */
  rowStart: number;
  rowEnd: number;
  columnStart: number;
  columnEnd: number;
};

export type Grid = {
  columns: string;
  rows: string;
  columnCount: number;
  rowCount: number;
  cells: AreaGrid;
  areas: Area[];
};

const NUMBER = String.raw`(?:\d+(?:\.\d+)?|\.\d+)`;
const LENGTH = new RegExp(
  String.raw`^(?:0|${NUMBER}(?:px|em|rem|%|vw|vh|vmin|vmax|svh|lvh|dvh|ch|ex|cm|mm|in|pt|pc))$`,
  'i',
);
const FLEX = new RegExp(String.raw`^${NUMBER}fr$`, 'i');
const KEYWORD = /^(?:auto|min-content|max-content)$/i;
const NAME = /^[\p{L}_][\p{L}\p{N}_-]*$/u;
const CLASS = /^[A-Za-z_][\w-]*$/;
/** Words grid-area reads as keywords, never as an area name. */
const RESERVED = new Set([
  'auto',
  'span',
  'inherit',
  'initial',
  'unset',
  'revert',
  'revert-layer',
  'default',
]);

function checkAreaName(name: string): string {
  if (!NAME.test(name)) throw new ToolError(s.badAreaName(name));
  if (RESERVED.has(name.toLowerCase())) throw new ToolError(s.reservedAreaName(name));
  return name;
}

/** Splits on whitespace (or on a separator) outside parentheses. */
function splitTopLevel(text: string, separator: 'space' | 'comma'): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const char of text) {
    if (char === '(') depth++;
    if (char === ')') depth--;
    if (depth < 0) throw new ToolError(s.badTrack(text), { detail: s.badTrackDetail });
    const splits = separator === 'space' ? /\s/.test(char) : char === ',';
    if (depth === 0 && splits) {
      if (current.trim()) parts.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  if (depth !== 0) throw new ToolError(s.badTrack(text), { detail: s.badTrackDetail });
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function call(token: string, name: string): string | null {
  const lower = token.toLowerCase();
  if (!lower.startsWith(`${name}(`) || !lower.endsWith(')')) return null;
  return token.slice(name.length + 1, -1);
}

function isBreadth(token: string, flexAllowed: boolean): boolean {
  return LENGTH.test(token) || KEYWORD.test(token) || (flexAllowed && FLEX.test(token));
}

function isTrackSize(token: string): boolean {
  if (isBreadth(token, true)) return true;
  const minmax = call(token, 'minmax');
  if (minmax !== null) {
    const args = splitTopLevel(minmax, 'comma');
    return (
      args.length === 2 &&
      isBreadth(args[0] ?? '', false) &&
      isBreadth(args[1] ?? '', true) &&
      !minmax.endsWith(',')
    );
  }
  const fit = call(token, 'fit-content');
  if (fit !== null) return LENGTH.test(fit.trim());
  return false;
}

/**
 * Reads a grid-template-columns or -rows value and counts its tracks. Takes
 * fixed lengths, fr, the content keywords, minmax(), fit-content() and
 * repeat() with a fixed count; refuses what has no fixed number of tracks.
 */
export function parseTracks(text: string): { css: string; count: number } {
  const tokens = splitTopLevel(text.trim(), 'space');
  if (tokens.length === 0) throw new ToolError(s.noTracks);
  let count = 0;
  for (const token of tokens) {
    if (token.startsWith('[')) throw new ToolError(s.lineNames);
    const repeat = call(token, 'repeat');
    if (repeat !== null) {
      const [times, ...rest] = splitTopLevel(repeat, 'comma');
      if (/^auto-(?:fill|fit)$/i.test(times ?? '')) throw new ToolError(s.autoRepeat);
      if (!/^\d{1,2}$/.test(times ?? '') || Number(times) < 1 || Number(times) > MAX_TRACKS) {
        throw new ToolError(s.badRepeatCount);
      }
      if (rest.length !== 1) throw new ToolError(s.badTrack(token), { detail: s.badTrackDetail });
      const inner = splitTopLevel(rest[0] ?? '', 'space');
      for (const part of inner) {
        if (part.startsWith('[')) throw new ToolError(s.lineNames);
        if (!isTrackSize(part)) {
          throw new ToolError(s.badTrack(part), { detail: s.badTrackDetail });
        }
      }
      count += Number(times) * inner.length;
    } else if (isTrackSize(token)) {
      count += 1;
    } else {
      throw new ToolError(s.badTrack(token), { detail: s.badTrackDetail });
    }
    if (count > MAX_TRACKS) throw new ToolError(s.tooManyTracks(MAX_TRACKS));
  }
  return { css: tokens.join(' '), count };
}

/** Reads grid-template-areas text: one line per row, quotes optional, dots for empty cells. */
export function parseAreaText(text: string): AreaGrid {
  return text
    .split(/\r?\n/)
    .map((line) =>
      line
        .trim()
        .replace(/^["']|["'],?;?$/g, '')
        .trim(),
    )
    .filter((line) => line !== '')
    .map((line) =>
      line.split(/\s+/).map((token) => {
        if (/^\.+$/.test(token)) return null;
        return checkAreaName(token);
      }),
    );
}

/** The named areas of a grid of cells, in reading order, or the first one that is not a rectangle. */
export function areasOf(cells: AreaGrid): { areas: Area[]; broken: string[] } {
  const found = new Map<string, Area & { cells: number }>();
  cells.forEach((row, r) =>
    row.forEach((name, c) => {
      if (name === null) return;
      const area = found.get(name);
      if (!area) {
        found.set(name, {
          name,
          rowStart: r + 1,
          rowEnd: r + 2,
          columnStart: c + 1,
          columnEnd: c + 2,
          cells: 1,
        });
        return;
      }
      area.rowStart = Math.min(area.rowStart, r + 1);
      area.rowEnd = Math.max(area.rowEnd, r + 2);
      area.columnStart = Math.min(area.columnStart, c + 1);
      area.columnEnd = Math.max(area.columnEnd, c + 2);
      area.cells++;
    }),
  );
  const areas: Area[] = [];
  const broken: string[] = [];
  for (const { cells: filled, ...area } of found.values()) {
    const box = (area.rowEnd - area.rowStart) * (area.columnEnd - area.columnStart);
    if (box === filled) areas.push(area);
    else broken.push(area.name);
  }
  return { areas, broken };
}

/** Checks the areas against the tracks and returns the whole grid, or throws what is wrong. */
export function readGrid(options: Pick<Options, 'columns' | 'rows' | 'areas'>): Grid {
  const columns = parseTracks(options.columns);
  const rows = parseTracks(options.rows);
  let cells = parseAreaText(options.areas);
  if (cells.length === 0) {
    cells = emptyCells(rows.count, columns.count);
  } else {
    if (cells.length !== rows.count) throw new ToolError(s.areaRowCount(cells.length, rows.count));
    cells.forEach((row, index) => {
      if (row.length !== columns.count) {
        throw new ToolError(s.areaColumnCount(index + 1, row.length, columns.count));
      }
    });
  }
  const { areas, broken } = areasOf(cells);
  if (broken[0] !== undefined) throw new ToolError(s.notRectangle(broken[0]));
  return {
    columns: columns.css,
    rows: rows.css,
    columnCount: columns.count,
    rowCount: rows.count,
    cells,
    areas,
  };
}

export function emptyCells(rows: number, columns: number): AreaGrid {
  return Array.from({ length: rows }, () => Array.from({ length: columns }, () => null));
}

/** Pads with empty cells or trims so the cells fit a new number of rows and columns. */
export function fitCells(cells: AreaGrid, rows: number, columns: number): AreaGrid {
  const fitted = Array.from({ length: rows }, (_, r) =>
    Array.from({ length: columns }, (_, c) => cells[r]?.[c] ?? null),
  );
  return dropBroken(fitted).cells;
}

function dropBroken(cells: AreaGrid): { cells: AreaGrid; removed: string[] } {
  const { broken } = areasOf(cells);
  if (broken.length === 0) return { cells, removed: [] };
  const gone = new Set(broken);
  return {
    cells: cells.map((row) => row.map((name) => (name !== null && gone.has(name) ? null : name))),
    removed: broken,
  };
}

/**
 * Fills the rectangle between two corners with a name (or empties it with null).
 * An area that the paint cuts into a shape other than a rectangle is removed,
 * and its name is reported, because CSS cannot express it.
 */
export function paintCells(
  cells: AreaGrid,
  from: { row: number; column: number },
  to: { row: number; column: number },
  name: string | null,
): { cells: AreaGrid; removed: string[] } {
  if (name !== null) checkAreaName(name);
  const top = Math.min(from.row, to.row);
  const bottom = Math.max(from.row, to.row);
  const left = Math.min(from.column, to.column);
  const right = Math.max(from.column, to.column);
  // A name painted elsewhere first leaves its old place, so it stays one rectangle.
  const painted = cells.map((row, r) =>
    row.map((cell, c) => {
      if (r >= top && r <= bottom && c >= left && c <= right) return name;
      return name !== null && cell === name ? null : cell;
    }),
  );
  return dropBroken(painted);
}

/** grid-template-areas text from cells: one line per row, names padded into columns. */
export function areaText(cells: AreaGrid): string {
  const widths: number[] = [];
  for (const row of cells) {
    row.forEach((name, c) => {
      widths[c] = Math.max(widths[c] ?? 1, (name ?? '.').length);
    });
  }
  return cells
    .map((row) =>
      row
        .map((name, c) => (name ?? '.').padEnd(widths[c] ?? 1))
        .join(' ')
        .trimEnd(),
    )
    .join('\n');
}

export function checkSelector(selector: string): string {
  const trimmed = selector.trim();
  if (!CLASS.test(trimmed)) throw new ToolError(s.badSelector);
  return trimmed;
}

/** The container rule and one rule per named area. */
export function buildCss(grid: Grid, options: Pick<Options, 'columnGap' | 'rowGap' | 'selector'>) {
  const selector = checkSelector(options.selector);
  const gap =
    options.columnGap === options.rowGap
      ? code`${options.rowGap}px`
      : code`${options.rowGap}px ${options.columnGap}px`;
  const lines = [
    code`.${selector} {`,
    code`  display: grid;`,
    code`  grid-template-columns: ${grid.columns};`,
    code`  grid-template-rows: ${grid.rows};`,
  ];
  if (grid.areas.length > 0) {
    lines.push(code`  grid-template-areas:`);
    const rows = areaText(grid.cells).split('\n');
    rows.forEach((row, index) => {
      lines.push(code`    "${row}"${index === rows.length - 1 ? ';' : ''}`);
    });
  }
  lines.push(code`  gap: ${gap};`, '}');
  const areaRules = grid.areas.map((area) => code`.${area.name} { grid-area: ${area.name}; }`);
  return areaRules.length > 0 ? `${lines.join('\n')}\n\n${areaRules.join('\n')}` : lines.join('\n');
}

/** Markup to go with the CSS: one element per area, or one per cell when no area is named. */
export function buildHtml(grid: Grid, selectorText: string): string {
  const selector = checkSelector(selectorText);
  const children =
    grid.areas.length > 0
      ? grid.areas.map((area) => code`  <div class="${area.name}">${area.name}</div>`)
      : Array.from(
          { length: grid.rowCount * grid.columnCount },
          (_, index) => code`  <div>${index + 1}</div>`,
        );
  return [code`<div class="${selector}">`, ...children, '</div>'].join('\n');
}

/**
 * When the tracks are readable but the area lines do not match their counts,
 * the area text padded or trimmed to fit; otherwise null.
 */
export function fitAreaText(options: Pick<Options, 'columns' | 'rows' | 'areas'>): string | null {
  try {
    const columns = parseTracks(options.columns).count;
    const rows = parseTracks(options.rows).count;
    const cells = parseAreaText(options.areas);
    if (cells.length === 0) return null;
    if (cells.length === rows && cells.every((row) => row.length === columns)) return null;
    return areaText(fitCells(cells, rows, columns));
  } catch {
    return null;
  }
}

/** A light fill for an area, the same for the same position on every render. */
export function areaHue(index: number): number {
  return (index * 67 + 170) % 360;
}
