import { formatLength, formatNumber, requireNumber } from '@/engines/css-length';
import { ToolError } from '@/lib/errors';
import type { Readout } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export type ViewportUnit = 'vw' | 'vh' | 'vmin' | 'vmax';
export const UNITS: readonly ViewportUnit[] = ['vw', 'vh', 'vmin', 'vmax'];

/** Width and height of the viewport most people design for, offered as quick fills. */
export const COMMON_VIEWPORTS = [
  { key: 'phone', width: 360, height: 800 },
  { key: 'largePhone', width: 430, height: 932 },
  { key: 'tablet', width: 768, height: 1024 },
  { key: 'laptop', width: 1366, height: 768 },
  { key: 'desktop', width: 1440, height: 900 },
  { key: 'fullHd', width: 1920, height: 1080 },
] as const;

/** Pixels in one unit (1vw, 1vh…) for a viewport. */
export function pixelsPerUnit(unit: ViewportUnit, width: number, height: number): number {
  requireNumber(width);
  requireNumber(height);
  if (!(width > 0 && height > 0)) throw new ToolError(s.dimensionPositive);
  const side =
    unit === 'vw'
      ? width
      : unit === 'vh'
        ? height
        : unit === 'vmin'
          ? Math.min(width, height)
          : Math.max(width, height);
  return side / 100;
}

export function unitsToPx(value: number, unit: ViewportUnit, width: number, height: number) {
  return requireNumber(value) * pixelsPerUnit(unit, width, height);
}

export function pxToUnits(px: number, unit: ViewportUnit, width: number, height: number) {
  return requireNumber(px) / pixelsPerUnit(unit, width, height);
}

const MEANING: Record<ViewportUnit, string> = {
  vw: s.vwMeans,
  vh: s.vhMeans,
  vmin: s.vminMeans,
  vmax: s.vmaxMeans,
};

export function viewportReadout(inputs: Inputs): Readout {
  const { value, width, height } = inputs;
  const viewport = s.viewportSize(formatLength(width, 'px'), formatLength(height, 'px'));
  const notes: Readout['sections'] = [
    { kind: 'note', tone: 'info', text: s.mobileNote },
    { kind: 'note', tone: 'info', text: s.scrollbarNote },
  ];

  if (inputs.direction === 'to-px') {
    const px = unitsToPx(value, inputs.unit, width, height);
    const given = formatLength(value, inputs.unit);
    return {
      summary: { tone: 'ok', text: s.toPxSummary(given, formatLength(px, 'px'), viewport) },
      sections: [
        { kind: 'stats', stats: [{ label: s.inPixels, value: formatLength(px, 'px', 2) }] },
        {
          kind: 'table',
          title: s.allUnits,
          columns: [s.colValue, s.colPx, s.basedOn],
          rows: UNITS.map((unit) => [
            formatLength(value, unit),
            formatNumber(unitsToPx(value, unit, width, height), 2),
            MEANING[unit],
          ]),
          numeric: [1],
        },
        ...notes,
      ],
    };
  }

  const rows = UNITS.map((unit) => ({ unit, amount: pxToUnits(value, unit, width, height) }));
  const vw = rows[0]!.amount;
  return {
    summary: {
      tone: 'ok',
      text: s.fromPxSummary(formatLength(value, 'px'), formatLength(vw, 'vw'), viewport),
    },
    sections: [
      {
        kind: 'rows',
        title: s.allUnits,
        rows: rows.map(({ unit, amount }) => ({
          label: MEANING[unit],
          value: formatLength(amount, unit),
          mono: true,
          copy: true,
        })),
      },
      ...notes,
    ],
  };
}
