/**
 * Finding tables on a page from where its text and lines are. A PDF has no
 * tables, only strings and strokes at coordinates, so all of this is
 * heuristic. It aims to be right for the common cases (a grid of ruled
 * cells; columns aligned by whitespace, with or without a few horizontal
 * rules) and predictable otherwise, because the person sees the grid it
 * proposes and can correct it before anything is exported.
 *
 * Everything works in display space (see `@/engines/pdf-text`): points, origin
 * at the top left, y growing downwards. Every step sorts or sweeps, so a page
 * with tens of thousands of strings costs milliseconds, not minutes.
 */
import type { PageLayout, PlacedRun, Rule } from '@/engines/pdf-text';

/** A table's cells, as boundaries: its outer edges and the lines between columns and rows. */
export type Grid = {
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** x of each boundary between two columns, ascending, strictly inside left..right. */
  columns: number[];
  /** y of each boundary between two rows, ascending, strictly inside top..bottom. */
  rows: number[];
};

export type Table = {
  grid: Grid;
  /** Found from drawn lines rather than from whitespace. */
  ruled: boolean;
  /** The first row looks like column headings. */
  header: boolean;
  /**
   * Set when more columns were found than a table may have: how many. The
   * grid keeps the first MAX_COLUMNS boundaries, so the last column holds the
   * rest, and the person is told.
   */
  columnsFound?: number;
};

/** A piece of one string, after splitting at wide runs of spaces. */
export type Piece = {
  text: string;
  x0: number;
  x1: number;
  size: number;
  baseline: number;
  top: number;
  bottom: number;
};

/** Pieces of one line that sit close enough together to read as one cell's text. */
export type Fragment = { text: string; x0: number; x1: number; parts: Piece[] };

export type Line = {
  top: number;
  bottom: number;
  baseline: number;
  size: number;
  /** Left to right. */
  fragments: Fragment[];
};

export type PageText = {
  /** Top to bottom. */
  lines: Line[];
  /** Strings left out because their position or size is unusable (not finite, no size). */
  dropped: number;
  /** Strings a reader sees turned (not left to right); they are not read into tables. */
  turned: number;
  /** Strings past MAX_RUNS, not read. */
  skipped: number;
};

/** The most strings of one page that are read. */
export const MAX_RUNS = 50_000;
/** The most column boundaries a table may have; more are cut, with a note (see Table). */
export const MAX_COLUMNS = 60;
/**
 * Past this many column boundaries a grid is a drawing (graph paper, a
 * chart), not a table: it is not read at all, which costs nothing.
 */
const DENSE_COLUMNS = 300;
/** The most horizontal or vertical lines considered when looking for ruled grids. */
const MAX_LINES_PER_AXIS = 3_000;

// Distances in units of the font size.
/** Pieces of a line closer than this read as one fragment of text. */
const JOIN_GAP = 0.45;
/** A gap wider than this inside a fragment becomes a space. */
const SPACE_GAP = 0.12;
/** About how wide a space is. */
const SPACE_WIDTH = 0.25;
/** Baselines this close share a line (so superscripts stay). */
const SAME_LINE = 0.45;
/** More vertical space than this between lines ends a whitespace table. */
const BLANK_GAP = 2;
/** A wrapped line is at most this far below the line above it. */
const WRAP_GAP = 1;

// Distances in points.
/** Rules this close along their axis are one rule. */
const RULE_MERGE = 1;
/** Rules may stop this short of each other and still meet. */
const RULE_REACH = 2.5;
/** Rule positions this close are one grid line (a double rule is one line). */
const GRID_SNAP = 3;
/** Rules thicker than this are shapes, not lines. */
const MAX_RULE_THICKNESS = 6;

const WIDE_SPACES = /\s{2,}/gu;
const SPACE_AT_END = /\s$/u;
const SPACE_AT_START = /^\s/u;
const STARTS_LOWER = /^\p{Ll}/u;
const NUMERIC = /^[-+−(]?[$€£¥]?\s?\d[\d.,'   ]*%?\)?$/u;

/** A cell that reads as a number: amounts, percentages, (negatives) and thousands. */
export function isNumeric(text: string): boolean {
  return NUMERIC.test(text.trim());
}

function finite(...values: number[]): boolean {
  return values.every((value) => Number.isFinite(value));
}

/** Splits a run at wide runs of spaces, which some programs use to align columns inside one string. */
function piecesOf(run: PlacedRun, x0: number, x1: number): Piece[] {
  const text = run.text;
  const length = text.length;
  const width = x1 - x0;
  const at = (index: number) => x0 + (width * index) / length;
  const pieces: Piece[] = [];
  const push = (start: number, end: number) => {
    const slice = text.slice(start, end);
    const lead = slice.length - slice.trimStart().length;
    const trail = slice.length - slice.trimEnd().length;
    const trimmed = slice.trim();
    if (trimmed === '') return;
    pieces.push({
      text: trimmed,
      x0: at(start + lead),
      x1: at(end - trail),
      size: run.size,
      baseline: run.baseline,
      top: run.top,
      bottom: run.bottom,
    });
  };
  let start = 0;
  for (const match of text.matchAll(WIDE_SPACES)) {
    push(start, match.index);
    start = match.index + match[0].length;
  }
  push(start, length);
  return pieces;
}

/**
 * The page's upright text as lines of fragments. Strings with unusable
 * positions are counted and left out; a string with no width is given one
 * from its length, so it still lands in a cell.
 */
export function readText(runs: readonly PlacedRun[]): PageText {
  let dropped = 0;
  let turned = 0;
  const skipped = Math.max(0, runs.length - MAX_RUNS);
  const pieces: Piece[] = [];
  for (let i = 0; i < runs.length && i < MAX_RUNS; i += 1) {
    const run = runs[i]!;
    if (typeof run.text !== 'string' || run.text.trim() === '') continue;
    if (!finite(run.x0, run.x1, run.top, run.bottom, run.baseline, run.size) || !(run.size > 0)) {
      dropped += 1;
      continue;
    }
    if (!run.horizontal) {
      turned += 1;
      continue;
    }
    let x0 = Math.min(run.x0, run.x1);
    let x1 = Math.max(run.x0, run.x1);
    if (x1 - x0 < 1e-6) {
      x1 = x0 + run.text.length * run.size * 0.5;
      x0 = Math.min(x0, x1);
    }
    pieces.push(...piecesOf(run, x0, x1));
  }
  return { lines: buildLines(pieces), dropped, turned, skipped };
}

function buildLines(pieces: Piece[]): Line[] {
  const sorted = [...pieces].sort((p, q) => p.baseline - q.baseline || p.x0 - q.x0);
  const groups: Piece[][] = [];
  let current: Piece[] = [];
  let baseline = 0;
  let size = 0;
  for (const piece of sorted) {
    if (
      current.length > 0 &&
      Math.abs(piece.baseline - baseline) <= SAME_LINE * Math.max(size, piece.size)
    ) {
      current.push(piece);
      size = Math.max(size, piece.size);
    } else {
      if (current.length > 0) groups.push(current);
      current = [piece];
      baseline = piece.baseline;
      size = piece.size;
    }
  }
  if (current.length > 0) groups.push(current);
  return groups.map(lineOf);
}

function lineOf(pieces: Piece[]): Line {
  const ordered = [...pieces].sort((p, q) => p.x0 - q.x0);
  const fragments: Fragment[] = [];
  let open: Fragment | null = null;
  let last: Piece | null = null;
  let top = Infinity;
  let bottom = -Infinity;
  let size = 0;
  // The baseline most of the line's text sits on.
  let baseline = ordered[0]?.baseline ?? 0;
  let longest = -1;
  for (const piece of ordered) {
    top = Math.min(top, piece.top);
    bottom = Math.max(bottom, piece.bottom);
    size = Math.max(size, piece.size);
    if (piece.text.length > longest) {
      longest = piece.text.length;
      baseline = piece.baseline;
    }
    if (open && last) {
      // Fake bold draws the same string twice, a hair apart.
      if (piece.text === last.text && Math.abs(piece.x0 - last.x0) < piece.size * 0.2) continue;
      const gap = piece.x0 - open.x1;
      const em = Math.max(piece.size, last.size);
      if (gap < JOIN_GAP * em) {
        const spaced =
          gap > SPACE_GAP * em && !SPACE_AT_END.test(open.text) && !SPACE_AT_START.test(piece.text);
        open.text += (spaced ? ' ' : '') + piece.text;
        open.x1 = Math.max(open.x1, piece.x1);
        open.parts.push(piece);
        last = piece;
        continue;
      }
    }
    open = { text: piece.text, x0: piece.x0, x1: piece.x1, parts: [piece] };
    fragments.push(open);
    last = piece;
  }
  return { top, bottom, baseline, size, fragments };
}

/** The visual middle of a line, used to place it in a row. */
export function lineMiddle(line: Line): number {
  return line.baseline - line.size * 0.3;
}

type Segment = { at: number; from: number; to: number };

/** Collinear, overlapping or touching rules of one axis become one. */
function mergeRules(rules: readonly Rule[], axis: 'h' | 'v'): Segment[] {
  const list = rules
    .filter(
      (rule) =>
        rule.axis === axis &&
        finite(rule.at, rule.from, rule.to) &&
        rule.thickness <= MAX_RULE_THICKNESS,
    )
    .map((rule) => ({
      at: rule.at,
      from: Math.min(rule.from, rule.to),
      to: Math.max(rule.from, rule.to),
    }))
    .sort((p, q) => p.at - q.at);
  const merged: Segment[] = [];
  let group: Segment[] = [];
  const flush = () => {
    group.sort((p, q) => p.from - q.from);
    let open: Segment | null = null;
    for (const rule of group) {
      if (open && rule.from <= open.to + RULE_REACH) {
        open.to = Math.max(open.to, rule.to);
      } else {
        open = { ...rule };
        merged.push(open);
      }
    }
    group = [];
  };
  for (const rule of list) {
    if (group.length > 0 && rule.at - group[0]!.at > RULE_MERGE) flush();
    group.push(rule);
  }
  flush();
  return merged;
}

/** Positions closer than GRID_SNAP become one: their mean. */
function snap(values: number[]): number[] {
  const sorted = [...values].sort((p, q) => p - q);
  const result: number[] = [];
  let group: number[] = [];
  for (const value of sorted) {
    if (group.length > 0 && value - group[group.length - 1]! > GRID_SNAP) {
      result.push(group.reduce((sum, v) => sum + v, 0) / group.length);
      group = [];
    }
    group.push(value);
  }
  if (group.length > 0) result.push(group.reduce((sum, v) => sum + v, 0) / group.length);
  return result;
}

type Box = { left: number; right: number; top: number; bottom: number; xs: number[]; ys: number[] };

/** Groups of horizontal and vertical rules that meet, as boxes with their inner lines. */
function ruledBoxes(rules: readonly Rule[]): Box[] {
  const hs = mergeRules(rules, 'h');
  const vs = mergeRules(rules, 'v');
  if (hs.length === 0 || vs.length === 0) return [];
  if (hs.length > MAX_LINES_PER_AXIS || vs.length > MAX_LINES_PER_AXIS) return [];
  const parent = Array.from({ length: hs.length + vs.length }, (_, i) => i);
  const find = (i: number): number => {
    let root = i;
    while (parent[root] !== root) root = parent[root]!;
    while (parent[i] !== root) {
      const next = parent[i]!;
      parent[i] = root;
      i = next;
    }
    return root;
  };
  // Vertical rules by x, so each horizontal rule looks only at those within its reach.
  const order = vs.map((_, i) => i).sort((p, q) => vs[p]!.at - vs[q]!.at);
  const xs = order.map((i) => vs[i]!.at);
  hs.forEach((h, hi) => {
    let lo = 0;
    let hi2 = xs.length;
    const start = h.from - RULE_REACH;
    while (lo < hi2) {
      const mid = (lo + hi2) >> 1;
      if (xs[mid]! < start) lo = mid + 1;
      else hi2 = mid;
    }
    for (let k = lo; k < xs.length && xs[k]! <= h.to + RULE_REACH; k += 1) {
      const vi = order[k]!;
      const v = vs[vi]!;
      if (h.at >= v.from - RULE_REACH && h.at <= v.to + RULE_REACH) {
        parent[find(hi)] = find(hs.length + vi);
      }
    }
  });
  const groups = new Map<number, { h: Segment[]; v: Segment[] }>();
  hs.forEach((h, i) => {
    const root = find(i);
    const group = groups.get(root) ?? { h: [], v: [] };
    group.h.push(h);
    groups.set(root, group);
  });
  vs.forEach((v, i) => {
    const root = find(hs.length + i);
    const group = groups.get(root) ?? { h: [], v: [] };
    group.v.push(v);
    groups.set(root, group);
  });
  const boxes: Box[] = [];
  for (const group of groups.values()) {
    const ys = snap(group.h.map((h) => h.at));
    const xs2 = snap(group.v.map((v) => v.at));
    if (ys.length < 2 || xs2.length < 2) continue;
    const left = xs2[0]!;
    const right = xs2[xs2.length - 1]!;
    const top = ys[0]!;
    const bottom = ys[ys.length - 1]!;
    if (right - left < 10 || bottom - top < 5) continue;
    boxes.push({ left, right, top, bottom, xs: xs2.slice(1, -1), ys: ys.slice(1, -1) });
  }
  return boxes.sort(
    (p, q) => (p.right - p.left) * (p.bottom - p.top) - (q.right - q.left) * (q.bottom - q.top),
  );
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((p, q) => p - q);
  return sorted[sorted.length >> 1]!;
}

/**
 * Column boundaries from whitespace: x positions that no fragment (or at most
 * `tolerance` of them, for headings that span columns) covers, at least
 * `minGap` wide, between the leftmost and rightmost text. Each boundary sits
 * in the middle of the widest least-covered stretch of its gap.
 */
export function whitespaceColumns(
  fragments: readonly Fragment[],
  tolerance: number,
  minGap: number,
): number[] {
  if (fragments.length === 0) return [];
  const events: [number, number][] = [];
  for (const fragment of fragments) events.push([fragment.x0, 1], [fragment.x1, -1]);
  events.sort((p, q) => p[0] - q[0]);
  // Stretches of constant coverage between consecutive distinct positions.
  const stretches: { from: number; to: number; cover: number }[] = [];
  let cover = 0;
  for (let i = 0; i < events.length;) {
    const x = events[i]![0];
    while (i < events.length && events[i]![0] === x) {
      cover += events[i]![1];
      i += 1;
    }
    const next = events[i];
    if (next) stretches.push({ from: x, to: next[0], cover });
  }
  const boundaries: number[] = [];
  let gap: typeof stretches = [];
  const close = () => {
    if (gap.length === 0) return;
    const width = gap[gap.length - 1]!.to - gap[0]!.from;
    if (width >= minGap) {
      let best = gap[0]!;
      for (const stretch of gap) {
        if (
          stretch.cover < best.cover ||
          (stretch.cover === best.cover && stretch.to - stretch.from > best.to - best.from)
        ) {
          best = stretch;
        }
      }
      boundaries.push((best.from + best.to) / 2);
    }
    gap = [];
  };
  // Low stretches before the first well-covered one, or after the last, are
  // ragged edges of the text, not gaps between columns.
  let started = false;
  for (const stretch of stretches) {
    if (stretch.cover <= tolerance) {
      if (started) gap.push(stretch);
    } else {
      close();
      started = true;
    }
  }
  return boundaries;
}

/** The column index of x, given ascending boundaries. */
export function slot(boundaries: readonly number[], x: number): number {
  let lo = 0;
  let hi = boundaries.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (boundaries[mid]! <= x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Which columns a line puts text in, and whether all its text reads as numbers. */
function lineCells(
  line: Line,
  columns: readonly number[],
): { filled: Set<number>; numeric: boolean; text: string[] } {
  const filled = new Set<number>();
  const text: string[] = [];
  for (const fragment of line.fragments) {
    const column = slot(columns, fragment.x0);
    filled.add(column);
    text.push(fragment.text);
  }
  return { filled, numeric: text.some(isNumeric), text };
}

/**
 * Row boundaries for lines already split into columns. Each line starts a
 * row unless it continues the row above: a line with nothing in the first
 * column, no numbers, fewer cells than the row's first line and close below
 * the line before it is wrapped text. A `forced` boundary (a drawn rule)
 * always separates rows.
 */
export function groupRows(
  lines: readonly Line[],
  columns: readonly number[],
  forced: readonly number[] = [],
): number[] {
  const sorted = [...lines].sort((p, q) => p.baseline - q.baseline);
  const rows: number[] = [];
  let first: ReturnType<typeof lineCells> | null = null;
  let previous: Line | null = null;
  for (const line of sorted) {
    const cells = lineCells(line, columns);
    if (previous && first) {
      const between = forced.some((y) => y > lineMiddle(previous!) && y < lineMiddle(line));
      const wraps =
        !between &&
        !cells.filled.has(0) &&
        first.filled.has(0) &&
        !cells.numeric &&
        cells.filled.size < first.filled.size &&
        line.top - previous.bottom <= WRAP_GAP * line.size;
      if (!wraps) {
        rows.push((previous.bottom + line.top) / 2);
        first = cells;
      }
    } else {
      first = cells;
    }
    previous = line;
  }
  return rows;
}

function inside(
  line: Line,
  box: { left: number; right: number; top: number; bottom: number },
): boolean {
  const middle = lineMiddle(line);
  if (middle < box.top || middle > box.bottom) return false;
  return line.fragments.some(
    (f) => (f.x0 + f.x1) / 2 >= box.left && (f.x0 + f.x1) / 2 <= box.right,
  );
}

/** Lines' fragments clipped to a box's sides (whole fragments whose middle is inside). */
function clipped(lines: readonly Line[], box: { left: number; right: number }): Line[] {
  return lines
    .map((line) => ({
      ...line,
      fragments: line.fragments.filter(
        (f) => (f.x0 + f.x1) / 2 >= box.left && (f.x0 + f.x1) / 2 <= box.right,
      ),
    }))
    .filter((line) => line.fragments.length > 0);
}

/** The text of every cell, by row and column, for header and plausibility checks. */
function quickCells(lines: readonly Line[], grid: Grid): string[][] {
  const cells = Array.from({ length: grid.rows.length + 1 }, () =>
    Array.from({ length: grid.columns.length + 1 }, () => ''),
  );
  for (const line of lines) {
    const row = cells[slot(grid.rows, lineMiddle(line))];
    if (!row) continue;
    for (const fragment of line.fragments) {
      const column = slot(grid.columns, fragment.x0);
      row[column] = row[column] ? `${row[column]} ${fragment.text}` : fragment.text;
    }
  }
  return cells;
}

/**
 * The first row is headings when its cells hold no numbers and either a rule
 * is drawn under it or the rows below have numbers in some column.
 */
function looksLikeHeader(cells: string[][], ruleUnder: boolean): boolean {
  const [first, ...rest] = cells;
  if (!first || rest.length === 0) return false;
  const filled = first.filter((cell) => cell !== '');
  if (filled.length < 2 || filled.some(isNumeric)) return false;
  if (ruleUnder) return true;
  return first.some((_, column) => {
    const below = rest.map((row) => row[column] ?? '').filter((cell) => cell !== '');
    return below.length > 0 && below.filter(isNumeric).length * 2 >= below.length;
  });
}

/** Two or more rows that each have text in two or more columns, and not just prose side by side. */
function plausible(cells: string[][]): boolean {
  const busy = cells.filter((row) => row.filter((cell) => cell !== '').length >= 2).length;
  if (busy < 2) return false;
  const filled = cells.flat().filter((cell) => cell !== '');
  const words = median(filled.map((cell) => cell.split(/\s+/u).length));
  const long = median(filled.map((cell) => cell.length)) > 35;
  // Lines of running text mostly carry on a sentence from the line above, so
  // they start in lower case; table cells start afresh.
  const continuing = filled.filter((cell) => STARTS_LOWER.test(cell)).length * 2 >= filled.length;
  // Columns of running text (a page in two or three columns) are many-word
  // fragments: long ones, or narrow ones that carry on from line to line.
  return !((long && words > 5) || (words >= 5 && continuing));
}

/** Drops columns that hold nothing in any row. */
function dropEmptyColumns(grid: Grid, cells: string[][]): Grid {
  const keep: number[] = [];
  const count = grid.columns.length + 1;
  const used = Array.from({ length: count }, (_, column) =>
    cells.some((row) => (row[column] ?? '') !== ''),
  );
  for (let boundary = 0; boundary < grid.columns.length; boundary += 1) {
    // A boundary stays when the columns on both sides of it hold text.
    if (used[boundary] && used.slice(boundary + 1).some(Boolean))
      keep.push(grid.columns[boundary]!);
  }
  return { ...grid, columns: keep };
}

function boundsOf(
  lines: readonly Line[],
  pad: number,
): Pick<Grid, 'left' | 'right' | 'top' | 'bottom'> {
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (const line of lines) {
    top = Math.min(top, line.top);
    bottom = Math.max(bottom, line.bottom);
    for (const fragment of line.fragments) {
      left = Math.min(left, fragment.x0);
      right = Math.max(right, fragment.x1);
    }
  }
  return { left: left - pad, right: right + pad, top: top - pad, bottom: bottom + pad };
}

function sizeOf(lines: readonly Line[]): number {
  return median(lines.map((line) => line.size)) || 10;
}

/** A table from lines that whitespace may split into columns, or null. */
function whitespaceTable(block: readonly Line[], hRules: readonly Segment[]): Table | null {
  let lines = [...block];
  // Titles above and notes below a table are single fragments.
  while (lines.length > 0 && lines[0]!.fragments.length < 2) lines = lines.slice(1);
  let end = lines.length;
  while (end > 0 && lines[end - 1]!.fragments.length < 2) end -= 1;
  const after = lines.slice(end);
  lines = lines.slice(0, end);
  const multi = lines.filter((line) => line.fragments.length >= 2);
  if (multi.length < 2) return null;
  const size = sizeOf(lines);
  const columns = whitespaceColumns(
    multi.flatMap((line) => line.fragments),
    Math.floor(multi.length * 0.2),
    size * 0.3,
  );
  if (columns.length === 0 || columns.length > DENSE_COLUMNS) return null;
  // The last row's cells may wrap onto lines of one fragment. Such a line is
  // the wrap only when it sits under the row no further than the table's own
  // lines sit apart, and each fragment lies in one column the row already
  // fills with text (not the first column, not a number), starting where that
  // cell starts, and the cell's line above could not have held its first
  // word: that line, a space and the word reach past the widest text in the
  // column. A caption, a total or a note below the table stays out.
  const last = new Map<number, Fragment>();
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i]!;
    for (const fragment of line.fragments) {
      const column = slot(columns, fragment.x0);
      if (!last.has(column)) last.set(column, fragment);
    }
    if (lineCells(line, columns).filled.has(0)) break;
  }
  const widest = new Map<number, number>();
  for (const line of lines) {
    for (const fragment of line.fragments) {
      const column = slot(columns, fragment.x0);
      widest.set(column, Math.max(widest.get(column) ?? -Infinity, fragment.x1));
    }
  }
  const gaps = lines.slice(1).map((line, i) => line.top - lines[i]!.bottom);
  const ownGap = median(gaps) + 0.5;
  const textRight = boundsOf(lines, 0).right;
  for (const line of after) {
    const above = lines[lines.length - 1]!;
    const tolerance = line.size * 0.5;
    const gap = line.top - above.bottom;
    const wraps =
      gap <= WRAP_GAP * line.size &&
      gap <= ownGap &&
      !lineCells(line, columns).numeric &&
      line.fragments.every((fragment) => {
        const column = slot(columns, fragment.x0);
        const cell = last.get(column);
        const end = columns[column] ?? textRight;
        const word = fragment.text.split(/\s/u)[0] ?? '';
        const wordWidth = ((fragment.x1 - fragment.x0) * word.length) / fragment.text.length;
        return (
          column > 0 &&
          cell !== undefined &&
          !isNumeric(cell.text) &&
          Math.abs(fragment.x0 - cell.x0) <= tolerance &&
          fragment.x1 <= end + tolerance &&
          cell.x1 + SPACE_WIDTH * line.size + wordWidth > (widest.get(column) ?? -Infinity)
        );
      });
    if (!wraps) break;
    lines.push(line);
    for (const fragment of line.fragments) last.set(slot(columns, fragment.x0), fragment);
  }
  const bounds = boundsOf(lines, 1);
  const forced = hRules
    .filter(
      (rule) =>
        rule.at > bounds.top &&
        rule.at < bounds.bottom &&
        rule.to - rule.from >= (bounds.right - bounds.left) * 0.6,
    )
    .map((rule) => rule.at);
  let grid: Grid = { ...bounds, columns, rows: groupRows(lines, columns, forced) };
  let cells = quickCells(lines, grid);
  grid = dropEmptyColumns(grid, cells);
  if (grid.columns.length === 0) return null;
  const found = grid.columns.length + 1;
  if (grid.columns.length > MAX_COLUMNS)
    grid = { ...grid, columns: grid.columns.slice(0, MAX_COLUMNS) };
  cells = quickCells(lines, grid);
  if (!plausible(cells)) return null;
  const firstBoundary = grid.rows[0];
  const ruleUnder =
    firstBoundary !== undefined &&
    forced.some((y) => {
      const firstLine = lines[0]!;
      return y > lineMiddle(firstLine) && y <= firstBoundary + size;
    });
  return {
    grid,
    ruled: false,
    header: looksLikeHeader(cells, ruleUnder),
    ...(found > MAX_COLUMNS + 1 ? { columnsFound: found } : {}),
  };
}

function ruledTable(box: Box, lines: readonly Line[]): Table | null {
  const within = clipped(
    lines.filter((line) => inside(line, box)),
    box,
  );
  if (within.length === 0) return null;
  const size = sizeOf(within);
  let columns = box.xs;
  if (columns.length === 0) {
    const multi = within.filter((line) => line.fragments.length >= 2);
    columns = whitespaceColumns(
      multi.flatMap((line) => line.fragments),
      Math.floor(multi.length * 0.2),
      size * 0.3,
    );
  }
  if (columns.length === 0 || columns.length > DENSE_COLUMNS) return null;
  const found = columns.length + 1;
  if (columns.length > MAX_COLUMNS) columns = columns.slice(0, MAX_COLUMNS);
  // A grid ruled both ways: each band between rules is a row, wrapped text and all.
  const rows = box.xs.length > 0 && box.ys.length > 0 ? box.ys : groupRows(within, columns, box.ys);
  const grid: Grid = {
    left: box.left,
    right: box.right,
    top: box.top,
    bottom: box.bottom,
    columns,
    rows,
  };
  const cells = quickCells(within, grid);
  if (cells.length < 2 || cells.flat().filter((cell) => cell !== '').length < 2) return null;
  return {
    grid,
    ruled: true,
    header: looksLikeHeader(cells, box.ys.length > 0),
    ...(found > MAX_COLUMNS + 1 ? { columnsFound: found } : {}),
  };
}

export type Detection = { tables: Table[]; text: PageText };

/**
 * Every table found on a page, top to bottom: ruled grids first (from drawn
 * lines), then tables aligned by whitespace among the remaining lines. A page
 * with no table gives none; nothing is invented to fill it.
 */
export function detectTables(page: Pick<PageLayout, 'runs' | 'rules'>): Detection {
  const text = readText(page.runs);
  const tables: Table[] = [];
  for (const box of ruledBoxes(page.rules)) {
    // A frame drawn around a table that was already found is not another table.
    const overlaps = tables.some(
      (table) =>
        table.grid.left < box.right &&
        box.left < table.grid.right &&
        table.grid.top < box.bottom &&
        box.top < table.grid.bottom,
    );
    if (overlaps) continue;
    const table = ruledTable(box, text.lines);
    if (table) tables.push(table);
  }
  // Only the text inside a ruled table is taken: what sits beside it on the
  // same lines (another table, a note) is still free.
  const free = text.lines.flatMap((line) => {
    const holding = tables.filter((table) => inside(line, table.grid));
    if (holding.length === 0) return [line];
    const fragments = line.fragments.filter((f) =>
      holding.every(
        (table) => (f.x0 + f.x1) / 2 < table.grid.left || (f.x0 + f.x1) / 2 > table.grid.right,
      ),
    );
    return fragments.length > 0 ? [{ ...line, fragments }] : [];
  });
  const hRules = mergeRules(page.rules, 'h');
  let pageLeft = Infinity;
  let pageRight = -Infinity;
  for (const line of free) {
    for (const fragment of line.fragments) {
      pageLeft = Math.min(pageLeft, fragment.x0);
      pageRight = Math.max(pageRight, fragment.x1);
    }
  }
  const wide = (pageRight - pageLeft) * 0.5;
  const blocks: Line[][] = [];
  let block: Line[] = [];
  let previous: Line | null = null;
  for (const line of free) {
    const prose =
      line.fragments.length === 1 && line.fragments[0]!.x1 - line.fragments[0]!.x0 > wide;
    const apart =
      previous !== null &&
      line.top - previous.bottom > BLANK_GAP * Math.max(line.size, previous.size);
    if (prose || apart) {
      if (block.length > 0) blocks.push(block);
      block = [];
    }
    if (!prose) block.push(line);
    previous = line;
  }
  if (block.length > 0) blocks.push(block);
  for (const lines of blocks) {
    const table = whitespaceTable(lines, hRules);
    if (table) tables.push(table);
  }
  tables.sort((p, q) => p.grid.top - q.grid.top || p.grid.left - q.grid.left);
  return { tables, text };
}
