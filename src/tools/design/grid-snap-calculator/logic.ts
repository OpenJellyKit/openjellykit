import { formatLength, formatNumber, requireNumber, roundTo } from '@/engines/css-length';
import { ToolError } from '@/lib/errors';
import type { Readout } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export const MAX_LIST = 500;
const MAX_NEARBY = 12;
const TOKEN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?(?:px)?$/i;

export type Snap = {
  value: number;
  down: number;
  up: number;
  nearest: number;
  /** The value lies exactly halfway between two grid lines. */
  tie: boolean;
};

function requireGrid(grid: number): number {
  if (!Number.isFinite(grid) || grid <= 0) throw new ToolError(s.gridPositive);
  return requireNumber(grid);
}

/** Snaps a size to a grid. Halfway rounds up, towards the larger size. */
export function snap(value: number, grid: number): Snap {
  requireNumber(value);
  requireGrid(grid);
  // Rounding the quotient first keeps 0.3 / 0.1 from landing a hair below 3.
  const steps = roundTo(value / grid, 9);
  const lower = Math.floor(steps);
  const upper = Math.ceil(steps);
  const fraction = roundTo(steps - lower, 9);
  const down = roundTo(lower * grid, 6);
  const up = roundTo(upper * grid, 6);
  return { value, down, up, nearest: fraction >= 0.5 ? up : down, tie: fraction === 0.5 };
}

/** Grid lines around the nearest one: `count` each side, with their multiple of the step. */
export function nearbyValues(
  value: number,
  grid: number,
  count: number,
): { multiple: number; px: number }[] {
  const { nearest } = snap(value, grid);
  const centre = Math.round(nearest / grid);
  const each = Math.min(MAX_NEARBY, Math.max(1, Math.trunc(count) || 1));
  const rows: { multiple: number; px: number }[] = [];
  for (let multiple = centre - each; multiple <= centre + each; multiple++)
    rows.push({ multiple, px: roundTo(multiple * grid, 6) });
  return rows;
}

export function parseSizes(text: string): number[] {
  const tokens = text.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length > MAX_LIST) throw new ToolError(s.tooMany(MAX_LIST));
  return tokens.map((token) => {
    const number = TOKEN.test(token) ? Number.parseFloat(token) : Number.NaN;
    if (!Number.isFinite(number)) throw new ToolError(s.notANumber(token));
    return number;
  });
}

export function snapReadout(inputs: Inputs): Readout {
  const { value, grid } = inputs;
  const result = snap(value, grid);
  const px = (n: number) => formatLength(n, 'px');
  const gridText = px(grid);
  const distance = Math.abs(result.nearest - value);
  const list = parseSizes(inputs.list).map((size) => snap(size, grid));

  return {
    summary: {
      tone: 'ok',
      text:
        result.down === result.up
          ? s.onGrid(px(value), gridText)
          : s.snapsTo(px(value), px(result.nearest), gridText, px(distance)),
    },
    sections: [
      {
        kind: 'stats',
        stats: [
          {
            label: s.nearest,
            value: px(result.nearest),
            ...(result.tie ? { hint: s.tieHint } : {}),
          },
          { label: s.down, value: px(result.down) },
          { label: s.up, value: px(result.up) },
        ],
      },
      {
        kind: 'table',
        title: s.nearbyTitle,
        columns: [s.multiple, s.size, s.difference],
        rows: nearbyValues(value, grid, inputs.nearby).map((row) => [
          s.times(String(row.multiple)),
          formatNumber(row.px),
          formatNumber(row.px - value),
        ]),
        numeric: [1, 2],
      },
      ...(list.length
        ? [
            {
              kind: 'table' as const,
              title: s.listTitle,
              columns: [s.colSize, s.colNearest, s.colDown, s.colUp],
              rows: list.map((row) => [
                formatNumber(row.value),
                formatNumber(row.nearest),
                formatNumber(row.down),
                formatNumber(row.up),
              ]),
              numeric: [0, 1, 2, 3],
            },
          ]
        : []),
    ],
  };
}
