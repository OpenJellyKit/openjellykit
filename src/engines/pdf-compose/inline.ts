/**
 * Line breaking: styled runs in, measured lines out. Breaks at spaces and
 * after hyphens, keeps the line breaks the source asked for, and splits a
 * word only when it is wider than the line on its own.
 */
import { allWinAnsi, cleanText, splitByFace, type Face, type FontMetrics } from './fonts';
import type { Alignment, Inline } from './model';

export type Color =
  'ink' | 'muted' | 'link' | 'codeBackground' | 'quoteBar' | 'rule' | 'border' | 'headerBackground';

/** A measured piece of one line, drawn in one face, size and colour. */
export type Piece = {
  text: string;
  face: Face;
  size: number;
  width: number;
  color: Color;
  strike?: boolean;
  link?: string;
  /** Inline code: drawn on a light background. */
  code?: boolean;
};

export type Line = {
  pieces: Piece[];
  /** Sum of the piece widths, trailing spaces excluded. */
  width: number;
  /** Line box height. */
  height: number;
  /** Largest font size on the line, for placing the baseline. */
  size: number;
};

export type FlowStyle = {
  size: number;
  lineHeight: number;
  color: Color;
  bold?: boolean;
  italic?: boolean;
  /** Monospace body: used when every character of the text fits the standard Courier fonts. */
  mono?: boolean;
  /** With `mono`, one choice for the whole text, not one per line: a code block, whose columns line up. */
  monoWhole?: boolean;
  /** Keep spaces at the start of a line the source broke (code). */
  preserveSpaces?: boolean;
};

/** Inline code is set a little smaller than the text around it. */
export const CODE_SCALE = 0.9;

const LINK_SCHEMES = /^(?:https?:|mailto:)/i;

/** The address a link run may carry into the PDF: http, https and mailto only. */
export function safeLink(url: string | undefined): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  return LINK_SCHEMES.test(trimmed) ? trimmed : undefined;
}

type Unit =
  | { kind: 'word'; pieces: Piece[]; width: number }
  | { kind: 'space'; pieces: Piece[]; width: number }
  | { kind: 'newline' };

/** Words, spaces and line breaks, measured. Prepared once, broken at any width. */
export type Prepared = { units: Unit[]; size: number; lineHeight: number };

function measurePieces(
  text: string,
  run: Inline,
  style: FlowStyle,
  mono: boolean,
  metrics: FontMetrics,
  missing: (character: string) => void,
): Piece[] {
  const size = run.code && !style.mono ? style.size * CODE_SCALE : style.size;
  const link = safeLink(run.link);
  const color: Color = link ? 'link' : style.color;
  const textStyle = {
    bold: style.bold || run.bold,
    italic: style.italic || run.italic,
    mono,
  };
  return splitByFace(text, textStyle, metrics, missing).map((part) => {
    const piece: Piece = {
      text: part.text,
      face: part.face,
      size,
      width: metrics.widthOf(part.text, part.face, size),
      color,
    };
    if (run.strike) piece.strike = true;
    if (link) piece.link = link;
    if (run.code) piece.code = true;
    return piece;
  });
}

/** True when this fragment of a word may be followed by a line break: it ends a hyphenated part. */
function breaksAfter(fragment: string): boolean {
  return fragment.endsWith('-') && /[^-]/.test(fragment);
}

/** Measures the runs into units that `breakLines` can fit to any width. */
export function prepareInlines(
  inlines: readonly Inline[],
  style: FlowStyle,
  metrics: FontMetrics,
  missing: (character: string) => void = () => {},
): Prepared {
  const units: Unit[] = [];
  let word: Extract<Unit, { kind: 'word' }> | null = null;
  const endWord = () => {
    word = null;
  };
  // Monospace text is set in Courier line by line: a line with a character
  // Courier lacks is set in Liberation Sans, and the lines around it are not.
  // A code block is one font throughout, or its indentation would not line up.
  const cleaned = inlines.map((run) => cleanText(run.text));
  const whole = style.mono ? cleaned.join('') : '';
  const lineMono = !style.mono
    ? []
    : style.monoWhole
      ? [allWinAnsi(whole)]
      : whole.split('\n').map(allWinAnsi);
  let line = 0;

  for (const [index, run] of inlines.entries()) {
    const text = cleaned[index] ?? '';
    if (text === '') continue;
    const codeMono = Boolean(run.code) && allWinAnsi(text);
    for (const match of text.matchAll(/\n| +|[^ \n]+/g)) {
      const token = match[0];
      const mono = run.code ? codeMono : (lineMono[style.monoWhole ? 0 : line] ?? false);
      if (token === '\n') {
        line += 1;
        endWord();
        units.push({ kind: 'newline' });
      } else if (token.startsWith(' ')) {
        endWord();
        const pieces = measurePieces(token, run, style, mono, metrics, missing);
        units.push({ kind: 'space', pieces, width: sum(pieces) });
      } else {
        for (const fragment of token.match(/[^-]*-+|[^-]+/g) ?? []) {
          const pieces = measurePieces(fragment, run, style, mono, metrics, missing);
          if (!word) {
            word = { kind: 'word', pieces: [], width: 0 };
            units.push(word);
          }
          const current: Extract<Unit, { kind: 'word' }> = word;
          current.pieces.push(...pieces);
          current.width += sum(pieces);
          if (breaksAfter(fragment)) endWord();
        }
      }
    }
  }
  return { units, size: style.size, lineHeight: style.lineHeight };
}

function sum(pieces: readonly Piece[]): number {
  let total = 0;
  for (const piece of pieces) total += piece.width;
  return total;
}

/** The narrowest a column can be without splitting a word, and the width of its longest line. */
export function naturalWidths(prepared: Prepared): { min: number; max: number } {
  let min = 0;
  let max = 0;
  let line = 0;
  for (const unit of prepared.units) {
    if (unit.kind === 'newline') {
      max = Math.max(max, line);
      line = 0;
      continue;
    }
    if (unit.kind === 'word') min = Math.max(min, unit.width);
    line += unit.width;
  }
  return { min, max: Math.max(max, line) };
}

/** Splits pieces into grapheme-sized pieces (a letter with its accents stays whole). */
function clusters(pieces: readonly Piece[], metrics: FontMetrics): Piece[] {
  const out: Piece[] = [];
  for (const piece of pieces) {
    for (const match of piece.text.matchAll(/\P{M}\p{M}*|\p{M}+/gu)) {
      const text = match[0];
      out.push({ ...piece, text, width: metrics.widthOf(text, piece.face, piece.size) });
    }
  }
  return out;
}

function samePieceStyle(a: Piece, b: Piece): boolean {
  return (
    a.face === b.face &&
    a.size === b.size &&
    a.color === b.color &&
    a.strike === b.strike &&
    a.link === b.link &&
    a.code === b.code
  );
}

class LineBuilder {
  lines: Line[] = [];
  private pieces: Piece[] = [];
  private width = 0;
  private trailing = 0;

  constructor(
    private readonly prepared: Prepared,
    private readonly metrics: FontMetrics,
  ) {}

  get empty(): boolean {
    return this.pieces.length === 0;
  }

  get contentWidth(): number {
    return this.width;
  }

  add(pieces: readonly Piece[], width: number, isSpace: boolean): void {
    for (const piece of pieces) {
      const last = this.pieces[this.pieces.length - 1];
      if (last && samePieceStyle(last, piece)) {
        this.pieces[this.pieces.length - 1] = {
          ...last,
          text: last.text + piece.text,
          width: last.width + piece.width,
        };
      } else this.pieces.push({ ...piece });
    }
    if (isSpace) this.trailing += width;
    else {
      this.width += this.trailing + width;
      this.trailing = 0;
    }
  }

  finish(): void {
    // Spaces at the end of a line are not drawn and take no room.
    while (this.trailing > 0 && this.pieces.length > 0) {
      const last = this.pieces[this.pieces.length - 1] as Piece;
      const trimmed = last.text.replace(/ +$/, '');
      if (trimmed === last.text) break;
      if (trimmed === '') this.pieces.pop();
      else {
        this.pieces[this.pieces.length - 1] = {
          ...last,
          text: trimmed,
          width: this.metrics.widthOf(trimmed, last.face, last.size),
        };
        break;
      }
    }
    let size = 0;
    for (const piece of this.pieces) size = Math.max(size, piece.size);
    if (size === 0) size = this.prepared.size;
    this.lines.push({
      pieces: this.pieces,
      width: this.width,
      height: size * this.prepared.lineHeight,
      size,
    });
    this.pieces = [];
    this.width = 0;
    this.trailing = 0;
  }
}

/** Greedy line breaking of prepared units into lines no wider than `width` (when any word allows). */
export function breakLines(
  prepared: Prepared,
  width: number,
  metrics: FontMetrics,
  options: { preserveSpaces?: boolean } = {},
): Line[] {
  const builder = new LineBuilder(prepared, metrics);
  let pendingSpace: Extract<Unit, { kind: 'space' }> | null = null;
  let hardStart = true;
  // Widths are sums of fractions: a line measured to fit exactly must not wrap on a rounding error.
  const limit = width + 1e-6;

  const placeLong = (pieces: Piece[]) => {
    for (const cluster of clusters(pieces, metrics)) {
      if (!builder.empty && builder.contentWidth + cluster.width > limit) builder.finish();
      builder.add([cluster], cluster.width, false);
    }
  };

  for (const unit of prepared.units) {
    if (unit.kind === 'newline') {
      builder.finish();
      pendingSpace = null;
      hardStart = true;
      continue;
    }
    if (unit.kind === 'space') {
      if (hardStart && options.preserveSpaces) {
        // Indentation the source wrote: it is content, not a place to break.
        if (unit.width > limit) placeLong(unit.pieces);
        else builder.add(unit.pieces, unit.width, false);
      } else if (!builder.empty) pendingSpace = unit;
      continue;
    }
    hardStart = false;
    const spaceWidth = pendingSpace?.width ?? 0;
    if (!builder.empty && builder.contentWidth + spaceWidth + unit.width > limit) {
      builder.finish();
      pendingSpace = null;
    }
    if (builder.empty && unit.width > limit) {
      placeLong(unit.pieces);
      continue;
    }
    if (pendingSpace && !builder.empty) builder.add(pendingSpace.pieces, pendingSpace.width, true);
    pendingSpace = null;
    builder.add(unit.pieces, unit.width, false);
  }
  builder.finish();
  return builder.lines;
}

/** Horizontal offset of a line within a box of `width`. */
export function alignOffset(line: Line, width: number, align: Alignment = 'left'): number {
  const room = Math.max(0, width - line.width);
  if (align === 'right') return room;
  if (align === 'center') return room / 2;
  return 0;
}

/** Plain text of runs, for outline titles and alt text. */
export function plainText(inlines: readonly Inline[]): string {
  return cleanText(inlines.map((run) => run.text).join(''))
    .replace(/\s+/g, ' ')
    .trim();
}
