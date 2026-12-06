import {
  fluidClamp,
  fluidSizeAt,
  formatLength,
  formatNumber,
  requireRoot,
  type FluidClamp,
} from '@/engines/css-length';
import type { Readout } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Inputs } from './options';
import { s } from './strings';

/** Common device widths shown in the table, besides the two chosen ones. */
const SAMPLE_WIDTHS = [320, 375, 390, 768, 1024, 1280, 1440, 1920] as const;

/** Above this ratio of large to small font size, zooming to 200% may fail WCAG 1.4.4. */
const ZOOM_RATIO = 2.5;

export type ClampResult = {
  clamp: FluidClamp;
  /** The CSS declaration, or the bare value when no property was chosen. */
  declaration: string;
  /** Viewport widths with the size at each, in pixels, ascending. */
  widths: { viewport: number; px: number }[];
};

export function buildClamp(inputs: Inputs): ClampResult {
  const root = requireRoot(inputs.root);
  const toPx = (value: number) => (inputs.sizeUnit === 'rem' ? value * root : value);
  const clamp = fluidClamp({
    sizeAtMin: toPx(inputs.small),
    sizeAtMax: toPx(inputs.large),
    minViewport: inputs.minViewport,
    maxViewport: inputs.maxViewport,
    root,
    unit: inputs.output,
  });
  const declaration =
    inputs.property === 'value' ? clamp.css : code`${inputs.property}: ${clamp.css};`;
  const viewports = [...new Set([...SAMPLE_WIDTHS, inputs.minViewport, inputs.maxViewport])].sort(
    (a, b) => a - b,
  );
  return {
    clamp,
    declaration,
    widths: viewports.map((viewport) => ({ viewport, px: fluidSizeAt(clamp, viewport) })),
  };
}

/** The small width, the midpoint and the large width, with the size at each, for the preview. */
export function previewWidths(inputs: Inputs): { viewport: number; px: number }[] {
  const { clamp } = buildClamp(inputs);
  const middle = Math.round((inputs.minViewport + inputs.maxViewport) / 2);
  return [inputs.minViewport, middle, inputs.maxViewport].map((viewport) => ({
    viewport,
    px: fluidSizeAt(clamp, viewport),
  }));
}

export function clampReadout(inputs: Inputs): Readout {
  const { clamp, declaration, widths } = buildClamp(inputs);
  const root = inputs.root;
  const px = (value: number) => formatLength(value, 'px', 2);
  const out = (value: number) =>
    inputs.output === 'rem' ? formatLength(value / root, 'rem') : formatLength(value, 'px');
  const small = px(inputs.minViewport);
  const large = px(inputs.maxViewport);
  const fromPx = inputs.sizeUnit === 'rem' ? inputs.small * root : inputs.small;
  const toPx = inputs.sizeUnit === 'rem' ? inputs.large * root : inputs.large;

  const summaryText = clamp.constant
    ? s.summaryConstant(out(fromPx))
    : toPx > fromPx
      ? s.summary(out(fromPx), out(toPx), small, large)
      : s.summaryShrinks(out(fromPx), out(toPx), small, large);

  const ratio = clamp.minPx > 0 ? clamp.maxPx / clamp.minPx : Infinity;
  const notes: Readout['sections'] = [];
  if (inputs.property === 'font-size' && !clamp.constant && ratio > ZOOM_RATIO)
    notes.push({
      kind: 'note',
      tone: 'warn',
      text: s.zoomWarning(Number.isFinite(ratio) ? formatNumber(ratio, 2) : '∞'),
    });
  if (inputs.output === 'rem')
    notes.push({ kind: 'note', tone: 'info', text: s.remNote(String(root)) });

  return {
    summary: { tone: 'ok', text: summaryText },
    sections: [
      {
        kind: 'code',
        title: inputs.property === 'value' ? s.value : s.declaration,
        text: declaration,
      },
      ...(clamp.constant
        ? []
        : [
            {
              kind: 'rows' as const,
              title: s.details,
              rows: [
                { label: s.minimum, value: out(clamp.minPx), mono: true },
                { label: s.preferred, value: clamp.preferred, mono: true, copy: true },
                { label: s.maximum, value: out(clamp.maxPx), mono: true },
                { label: s.slope, value: px(clamp.slope * 100), mono: true },
              ],
            },
          ]),
      {
        kind: 'table',
        title: s.byWidth,
        columns: [s.viewport, s.sizePx, s.sizeRem],
        rows: widths.map(({ viewport, px: size }) => [
          px(viewport),
          formatNumber(size, 2),
          formatNumber(size / root, 4),
        ]),
        numeric: [0, 1, 2],
      },
      ...notes,
    ],
  };
}
