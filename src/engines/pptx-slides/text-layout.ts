/**
 * Lays a text frame out in its box: bullets and numbers, margins and hanging
 * indents, wrapping at spaces (a word wider than the line is split between
 * characters), alignment, line spacing, paragraph spacing, vertical anchoring
 * and autofit. Pure: measured through `FontMetrics`, so tests can use a
 * fixed-width fake and the renderer the real Liberation Sans widths.
 */
import { cleanText, type Face, type FontMetrics } from '@/engines/pdf-compose';
import type { Paint, TextFrame, TextParagraph, TextRun } from './model';

/** Single line spacing, as a multiple of the font size (Arial and Liberation Sans). */
export const LINE_HEIGHT = 1.2;
/** Distance from the top of a single-spaced line to its baseline, as a multiple of the size. */
const ASCENT = 0.905;
/** Smallest share of its size that overflowing text is shrunk to. */
export const MIN_SHRINK = 0.4;

export type PlacedPiece = {
  x: number;
  /** Baseline, from the top of the box. */
  y: number;
  text: string;
  face: Face;
  size: number;
  width: number;
  paint: Paint;
  underline: boolean;
  strike: boolean;
};

export type TextLayout = {
  pieces: PlacedPiece[];
  /** Height of the laid-out text, insets excluded. */
  contentHeight: number;
  /** The font scale used: the frame's own, times any shrink needed to fit. */
  scale: number;
  /** Characters no font could draw; they are left out. */
  missing: string[];
};

type Chunk = { text: string; face: Face; width: number };
type Token = {
  kind: 'word' | 'space' | 'newline';
  chunks: Chunk[];
  width: number;
  run: TextRun;
  size: number;
};

type LineItem = { token: Token; x: number };
type Line = { items: LineItem[]; start: number; avail: number; maxSize: number; forced: boolean };

function measure(
  text: string,
  run: TextRun,
  size: number,
  metrics: FontMetrics,
  missing: Set<string>,
): Chunk[] {
  const chunks: Chunk[] = [];
  const style = { bold: run.bold, italic: run.italic, mono: run.mono };
  for (const character of text) {
    const face = metrics.faceFor(character, style);
    if (face === null) {
      missing.add(character);
      continue;
    }
    const last = chunks[chunks.length - 1];
    if (last && last.face === face) last.text += character;
    else chunks.push({ text: character, face, width: 0 });
  }
  for (const chunk of chunks) chunk.width = metrics.widthOf(chunk.text, chunk.face, size);
  return chunks;
}

const sizeOf = (run: TextRun, scale: number) => run.size * scale * (run.baseline !== 0 ? 0.67 : 1);

function tokenize(
  paragraph: TextParagraph,
  scale: number,
  metrics: FontMetrics,
  missing: Set<string>,
): Token[] {
  const tokens: Token[] = [];
  for (const run of paragraph.runs) {
    const size = sizeOf(run, scale);
    const text = cleanText(run.text.replace(/\u000B/g, '\n'));
    for (const part of text.split(/(\n| +)/)) {
      if (part === '') continue;
      const kind = part === '\n' ? 'newline' : part.startsWith(' ') ? 'space' : 'word';
      const chunks = kind === 'newline' ? [] : measure(part, run, size, metrics, missing);
      const width = chunks.reduce((total, chunk) => total + chunk.width, 0);
      if (kind !== 'newline' && chunks.length === 0) continue;
      tokens.push({ kind, chunks, width, run, size });
    }
  }
  return tokens;
}

/** Splits a word that is wider than the line into pieces that fit, between characters. */
function splitWord(token: Token, avail: number, metrics: FontMetrics): Token[] {
  const pieces: Token[] = [];
  let current: Chunk[] = [];
  let width = 0;
  const flush = () => {
    if (current.length > 0) pieces.push({ ...token, chunks: current, width });
    current = [];
    width = 0;
  };
  for (const chunk of token.chunks) {
    for (const character of chunk.text) {
      const w = metrics.widthOf(character, chunk.face, token.size);
      if (width + w > avail && width > 0) flush();
      const last = current[current.length - 1];
      if (last && last.face === chunk.face) {
        last.text += character;
        last.width += w;
      } else current.push({ text: character, face: chunk.face, width: w });
      width += w;
    }
  }
  flush();
  return pieces;
}

type ParagraphLines = {
  lines: Line[];
  bullet: { chunks: Chunk[]; x: number; size: number } | null;
};

function breakParagraph(
  paragraph: TextParagraph,
  frame: TextFrame,
  width: number,
  scale: number,
  metrics: FontMetrics,
  missing: Set<string>,
): ParagraphLines {
  const left = frame.insets.left + paragraph.marginLeft;
  const right = width - frame.insets.right;
  const firstLeft = Math.max(frame.insets.left, left + paragraph.indent);
  const tokens = tokenize(paragraph, scale, metrics, missing);
  const emptySize = paragraph.endSize * scale;

  let bullet: ParagraphLines['bullet'] = null;
  let firstStart = firstLeft;
  if (paragraph.bullet && tokens.some((token) => token.kind === 'word')) {
    const size = paragraph.bullet.size * scale;
    const run: TextRun = {
      text: paragraph.bullet.text,
      size,
      bold: paragraph.bullet.bold,
      italic: false,
      mono: false,
      underline: false,
      strike: false,
      paint: paragraph.bullet.paint,
      baseline: 0,
    };
    let chunks = measure(paragraph.bullet.text, run, size, metrics, new Set());
    if (chunks.length === 0) chunks = measure('•', run, size, metrics, missing);
    const bulletWidth = chunks.reduce((total, chunk) => total + chunk.width, 0);
    bullet = { chunks, x: firstLeft, size };
    const after = firstLeft + bulletWidth;
    firstStart = left > after ? left : after + size * 0.3;
  }

  const lines: Line[] = [];
  const wrap = frame.wrap;
  const newLine = (first: boolean): Line => {
    const start = first ? firstStart : left;
    return { items: [], start, avail: Math.max(1, right - start), maxSize: 0, forced: false };
  };
  let line = newLine(true);
  let cursor = 0;
  const pushLine = (forced: boolean) => {
    // Spaces at the end of a line take no room.
    while (
      line.items.length > 0 &&
      (line.items[line.items.length - 1] as LineItem).token.kind === 'space'
    ) {
      line.items.pop();
    }
    line.forced = forced;
    lines.push(line);
    line = newLine(false);
    cursor = 0;
  };
  const place = (token: Token) => {
    line.items.push({ token, x: cursor });
    cursor += token.width;
    line.maxSize = Math.max(line.maxSize, token.size);
  };

  for (const token of tokens) {
    if (token.kind === 'newline') {
      if (line.items.length === 0) line.maxSize = Math.max(line.maxSize, token.size);
      pushLine(true);
      continue;
    }
    if (token.kind === 'space') {
      // A wrapped line does not start with the space it broke at.
      if (line.items.length === 0 && lines.length > 0 && !lines[lines.length - 1]?.forced) continue;
      place(token);
      continue;
    }
    if (
      wrap &&
      cursor + token.width > line.avail &&
      line.items.some((item) => item.token.kind === 'word')
    ) {
      pushLine(false);
    }
    if (wrap && token.width > line.avail) {
      const parts = splitWord(token, line.avail, metrics);
      parts.forEach((part, index) => {
        if (index > 0) pushLine(false);
        place(part);
      });
      continue;
    }
    place(token);
  }
  if (line.items.length > 0 || lines.length === 0 || lines[lines.length - 1]?.forced) {
    if (line.maxSize === 0) line.maxSize = emptySize;
    lines.push(line);
  }
  for (const each of lines) if (each.maxSize === 0) each.maxSize = emptySize;
  return { lines, bullet };
}

function lineHeight(
  paragraph: TextParagraph,
  maxSize: number,
  scale: number,
  reduction: number,
): number {
  if ('points' in paragraph.lineSpacing) return paragraph.lineSpacing.points * scale;
  return LINE_HEIGHT * maxSize * paragraph.lineSpacing.lines * (1 - reduction);
}

function spacingOf(spacing: TextParagraph['spaceBefore'], size: number, scale: number): number {
  return 'points' in spacing ? spacing.points * scale : spacing.lines * LINE_HEIGHT * size;
}

type Attempt = { pieces: PlacedPiece[]; height: number };

function attempt(
  frame: TextFrame,
  width: number,
  scale: number,
  reduction: number,
  metrics: FontMetrics,
  missing: Set<string>,
): Attempt {
  const pieces: PlacedPiece[] = [];
  let y = 0;
  frame.paragraphs.forEach((paragraph, index) => {
    const { lines, bullet } = breakParagraph(paragraph, frame, width, scale, metrics, missing);
    const firstSize = lines[0]?.maxSize ?? paragraph.endSize * scale;
    if (index > 0) y += spacingOf(paragraph.spaceBefore, firstSize, scale);
    lines.forEach((line, lineIndex) => {
      const height = lineHeight(paragraph, line.maxSize, scale, reduction);
      const baseline =
        y + Math.max(height - (LINE_HEIGHT - ASCENT) * line.maxSize, ASCENT * line.maxSize * 0.5);
      const used = line.items.reduce((total, item) => total + item.token.width, 0);
      const last = lineIndex === lines.length - 1 || line.forced;
      const spaces = line.items.filter((item) => item.token.kind === 'space').length;
      let offset = 0;
      let stretch = 0;
      if (paragraph.align === 'center') offset = (line.avail - used) / 2;
      else if (paragraph.align === 'right') offset = line.avail - used;
      else if (paragraph.align === 'justify' && !last && spaces > 0 && frame.wrap) {
        stretch = Math.max(0, line.avail - used) / spaces;
      }
      if (lineIndex === 0 && bullet) {
        let x = bullet.x;
        for (const chunk of bullet.chunks) {
          pieces.push({
            x,
            y: baseline,
            text: chunk.text,
            face: chunk.face,
            size: bullet.size,
            width: chunk.width,
            paint: paragraph.bullet?.paint ?? { rgb: [0, 0, 0], alpha: 1 },
            underline: false,
            strike: false,
          });
          x += chunk.width;
        }
      }
      let x = line.start + offset;
      for (const item of line.items) {
        const { token } = item;
        const shift = token.run.baseline * token.run.size * scale;
        for (const chunk of token.chunks) {
          pieces.push({
            x,
            y: baseline - shift,
            text: chunk.text,
            face: chunk.face,
            size: token.size,
            width: chunk.width,
            paint: token.run.paint,
            underline: token.run.underline,
            strike: token.run.strike,
          });
          x += chunk.width;
        }
        if (token.kind === 'space') x += stretch;
      }
      y += height;
    });
    if (index < frame.paragraphs.length - 1)
      y += spacingOf(paragraph.spaceAfter, lines[lines.length - 1]?.maxSize ?? firstSize, scale);
  });
  return { pieces: mergePieces(pieces), height: y };
}

/** Joins neighbouring pieces drawn alike, so the PDF holds words and lines rather than fragments. */
function mergePieces(pieces: PlacedPiece[]): PlacedPiece[] {
  const merged: PlacedPiece[] = [];
  for (const piece of pieces) {
    const last = merged[merged.length - 1];
    if (
      last &&
      last.y === piece.y &&
      last.face === piece.face &&
      last.size === piece.size &&
      last.underline === piece.underline &&
      last.strike === piece.strike &&
      last.paint.alpha === piece.paint.alpha &&
      last.paint.rgb.every((channel, index) => channel === piece.paint.rgb[index]) &&
      Math.abs(last.x + last.width - piece.x) < 0.01
    ) {
      last.text += piece.text;
      last.width += piece.width;
    } else merged.push({ ...piece });
  }
  return merged;
}

/**
 * Lays a frame out in a box `width` × `height` points. Text that overflows
 * a wrapping box is shrunk (to no less than MIN_SHRINK of its size) until it
 * fits, as PowerPoint's own autofit would have done with its fonts; the
 * frame's `normAutofit` scale is applied first.
 */
export function layoutText(
  frame: TextFrame,
  width: number,
  height: number,
  metrics: FontMetrics,
): TextLayout {
  const missing = new Set<string>();
  const available = Math.max(0, height - frame.insets.top - frame.insets.bottom);
  let scale = frame.fontScale;
  let result = attempt(frame, width, scale, frame.spacingReduction, metrics, missing);
  if (frame.wrap && result.height > available + 0.5 && available > 0) {
    let low = MIN_SHRINK;
    let high = 1;
    let best: { scale: number; result: Attempt } | null = null;
    for (let step = 0; step < 9; step += 1) {
      const factor = (low + high) / 2;
      const tried = attempt(
        frame,
        width,
        frame.fontScale * factor,
        frame.spacingReduction,
        metrics,
        new Set(),
      );
      if (tried.height <= available + 0.5) {
        best = { scale: frame.fontScale * factor, result: tried };
        low = factor;
      } else high = factor;
    }
    if (best) {
      scale = best.scale;
      result = best.result;
    } else {
      scale = frame.fontScale * MIN_SHRINK;
      result = attempt(frame, width, scale, frame.spacingReduction, metrics, new Set());
    }
  }
  const top =
    frame.anchor === 'middle'
      ? frame.insets.top + (available - result.height) / 2
      : frame.anchor === 'bottom'
        ? frame.insets.top + available - result.height
        : frame.insets.top;
  for (const piece of result.pieces) piece.y += top;
  return { pieces: result.pieces, contentHeight: result.height, scale, missing: [...missing] };
}
