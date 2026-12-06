import type { Readout } from '@/lib/readout';
import { code } from '@/lib/strings';
import { MAX_COLUMNS, MIN_COLUMNS, type Options } from './options';
import { s } from './strings';

/** A character cell in a monospaced font is about twice as tall as it is wide. */
export const CHAR_ASPECT = 0.5;
/** Most lines of output, so a very tall picture cannot make an enormous result. */
export const MAX_ROWS = 400;
/** Most source pixels averaged along each side of a cell; the canvas does any shrinking before. */
export const MAX_SAMPLE = 4;

/** From empty to fully inked. */
export const RAMPS = { ascii: ' .:-=+*#%@', blocks: ' ░▒▓█' } as const;

export type Grid = {
  columns: number;
  rows: number;
  /** Pixels per cell side to render the picture at before averaging: `columns * sample` wide. */
  sample: number;
};

/**
 * Lines and characters per line for a picture: the requested width (clamped, and never more
 * characters than the picture has pixels across), and as many lines as keep its shape.
 */
export function planGrid(width: number, height: number, requested: number): Grid {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const wanted = Number.isFinite(requested) ? Math.round(requested) : MIN_COLUMNS;
  let columns = Math.min(Math.max(wanted, MIN_COLUMNS), MAX_COLUMNS, w);
  const rowsFor = (cols: number) => Math.max(1, Math.round((h / w) * cols * CHAR_ASPECT));
  let rows = rowsFor(columns);
  if (rows > MAX_ROWS) {
    columns = Math.max(1, Math.floor((columns * MAX_ROWS) / rows));
    rows = Math.min(MAX_ROWS, rowsFor(columns));
  }
  const sample = Math.max(1, Math.min(MAX_SAMPLE, Math.floor(w / columns), Math.floor(h / rows)));
  return { columns, rows, sample };
}

/**
 * The colour of each cell: the average of the pixels it covers, weighted by their opacity and
 * laid over the page colour (white, or black for light on dark). Three bytes a cell, row by row.
 */
export function cellColors(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  columns: number,
  rows: number,
  invert: boolean,
): Uint8ClampedArray {
  const page = invert ? 0 : 255;
  const out = new Uint8ClampedArray(columns * rows * 3);
  for (let row = 0; row < rows; row++) {
    const y0 = Math.floor((row * height) / rows);
    const y1 = Math.max(y0 + 1, Math.floor(((row + 1) * height) / rows));
    for (let column = 0; column < columns; column++) {
      const x0 = Math.floor((column * width) / columns);
      const x1 = Math.max(x0 + 1, Math.floor(((column + 1) * width) / columns));
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * width + x) * 4;
          const alpha = data[i + 3]!;
          r += data[i]! * alpha;
          g += data[i + 1]! * alpha;
          b += data[i + 2]! * alpha;
          a += alpha;
        }
      }
      const count = (x1 - x0) * (y1 - y0);
      const cover = (count * 255 - a) * page;
      const o = (row * columns + column) * 3;
      out[o] = Math.round((r + cover) / (count * 255));
      out[o + 1] = Math.round((g + cover) / (count * 255));
      out[o + 2] = Math.round((b + cover) / (count * 255));
    }
  }
  return out;
}

/** How much ink a cell needs: dark on a light page, or light on a dark one. 0 to 1. */
export function inkFor(r: number, g: number, b: number, invert: boolean): number {
  // Rec. 709 luma on the 8-bit values, as most text-art tools use.
  const luma = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return invert ? luma : 1 - luma;
}

function rampChar(ramp: readonly string[], ink: number): string {
  return ramp[Math.min(ramp.length - 1, Math.max(0, Math.floor(ink * ramp.length)))]!;
}

/** Plain text art, one line per row, with trailing spaces trimmed. */
export function toText(
  colors: Uint8ClampedArray,
  columns: number,
  rows: number,
  style: 'ascii' | 'blocks',
  invert: boolean,
): string {
  const ramp = [...RAMPS[style]];
  const lines: string[] = [];
  for (let row = 0; row < rows; row++) {
    let line = '';
    for (let column = 0; column < columns; column++) {
      const o = (row * columns + column) * 3;
      line += rampChar(ramp, inkFor(colors[o]!, colors[o + 1]!, colors[o + 2]!, invert));
    }
    lines.push(line.trimEnd());
  }
  return lines.join('\n');
}

function shortHex(r: number, g: number, b: number): string {
  // Each channel to its nearest of 16 levels: 0x00, 0x11 … 0xff.
  const nibble = (value: number) => Math.round(value / 17).toString(16);
  return `#${nibble(r)}${nibble(g)}${nibble(b)}`;
}

/**
 * A standalone HTML page: the character art, each run of one colour in a span. The characters
 * come from the plain ramp, so no character in it needs escaping.
 */
export function toHtml(
  colors: Uint8ClampedArray,
  columns: number,
  rows: number,
  invert: boolean,
): string {
  const ramp = [...RAMPS.ascii];
  const page = invert ? '#000' : '#fff';
  const lines: string[] = [];
  for (let row = 0; row < rows; row++) {
    let line = '';
    let runColor = '';
    let run = '';
    const flush = () => {
      if (run) line += runColor ? code`<span style="color:${runColor}">${run}</span>` : run;
      run = '';
    };
    for (let column = 0; column < columns; column++) {
      const o = (row * columns + column) * 3;
      const r = colors[o]!;
      const g = colors[o + 1]!;
      const b = colors[o + 2]!;
      const char = rampChar(ramp, inkFor(r, g, b, invert));
      // A space shows no colour, so it joins whatever run it is in.
      const color = char === ' ' ? runColor : shortHex(r, g, b);
      if (color !== runColor) {
        flush();
        runColor = color;
      }
      run += char;
    }
    flush();
    lines.push(line.trimEnd());
  }
  return code`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${s.htmlTitle}</title>
</head>
<body style="margin:0;background:${page}">
<pre style="margin:0;padding:1em;font:8px/1 ui-monospace,Menlo,Consolas,monospace;letter-spacing:0">
${lines.join('\n')}
</pre>
</body>
</html>
`;
}

export type Art = { text: string; columns: number; rows: number };

/** Pixels already rendered at the grid's size (or a multiple of it) to text art. */
export function makeArt(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  grid: Pick<Grid, 'columns' | 'rows'>,
  options: Pick<Options, 'style' | 'invert'>,
): Art {
  const { columns, rows } = grid;
  const colors = cellColors(data, width, height, columns, rows, options.invert);
  const text =
    options.style === 'html'
      ? toHtml(colors, columns, rows, options.invert)
      : toText(colors, columns, rows, options.style, options.invert);
  return { text, columns, rows };
}

export function artReadout(art: Art, style: Options['style'], animated: boolean): Readout {
  return {
    summary: {
      tone: 'ok',
      text: animated ? s.sizeAnimated(art.columns, art.rows) : s.size(art.columns, art.rows),
    },
    sections: [
      { kind: 'code', title: style === 'html' ? s.htmlSource : s.art, text: art.text },
      { kind: 'note', tone: 'info', text: style === 'html' ? s.htmlNote : s.textNote },
    ],
  };
}
