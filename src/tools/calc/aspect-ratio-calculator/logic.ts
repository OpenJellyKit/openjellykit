import { nearestNamedRatio, reduceRatio, scaleKeepingRatio } from '@/engines/pixel-geometry';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

const positive = (value: number) => Number.isFinite(value) && value > 0;

/** The nearest even whole number, at least 2: what video encoders ask for. */
export function nearestEven(value: number): number {
  return Math.max(2, 2 * Math.round(value / 2));
}

export type AspectResult = {
  ratio: { a: number; b: number };
  decimal: number;
  named: ReturnType<typeof nearestNamedRatio>;
  scaled: { width: number; height: number };
  factor: number;
};

export function aspect(inputs: Inputs): AspectResult {
  if (!positive(inputs.width) || !positive(inputs.height)) throw new ToolError(s.enterSize);
  const target = inputs.side === 'width' ? inputs.targetWidth : inputs.targetHeight;
  if (!positive(target)) throw new ToolError(s.enterTarget);
  const ratio = reduceRatio(inputs.width, inputs.height);
  // Scale from the size as entered, not the reduced ratio, so no precision is lost.
  const scaled = scaleKeepingRatio({ a: inputs.width, b: inputs.height }, inputs.side, target);
  return {
    ratio,
    decimal: inputs.width / inputs.height,
    named: nearestNamedRatio(inputs.width, inputs.height),
    scaled,
    factor: scaled.width / inputs.width,
  };
}

function nameHint(named: AspectResult['named']): string {
  if (!named) return s.noCommonName;
  if (named.exact) return s.exactly(named.label);
  return s.closeTo(
    named.label,
    formatNumber(Math.abs(named.difference) * 100, 2),
    named.difference > 0,
  );
}

export function calculate(inputs: Inputs): Readout {
  const result = aspect(inputs);
  const { width, height } = result.scaled;
  const other = inputs.side === 'width' ? height : width;
  const rounded = Math.round(other);
  const roundedSize =
    inputs.side === 'width'
      ? s.size(formatNumber(width, 6), formatNumber(rounded, 0))
      : s.size(formatNumber(rounded, 0), formatNumber(height, 6));
  const orientation =
    inputs.width === inputs.height
      ? s.square
      : inputs.width > inputs.height
        ? s.landscape
        : s.portrait;

  return {
    sections: [
      {
        kind: 'stats',
        stats: [
          {
            label: s.ratio,
            value: `${result.ratio.a}:${result.ratio.b}`,
            hint: nameHint(result.named),
          },
          { label: s.decimal, value: s.decimalValue(formatNumber(result.decimal, 4)) },
          { label: s.orientation, value: orientation },
        ],
      },
      {
        kind: 'rows',
        title: s.scaled,
        rows: [
          {
            label: s.newSize,
            value: roundedSize,
            mono: true,
            copy: true,
            hint:
              rounded === other
                ? undefined
                : s.roundedNote(formatNumber(other, 6), formatNumber(rounded, 0)),
          },
          { label: s.exactOther, value: formatNumber(other, 6), mono: true, copy: true },
          {
            label: s.evenSize,
            value: s.size(
              formatNumber(nearestEven(width), 0),
              formatNumber(nearestEven(height), 0),
            ),
            mono: true,
            hint: s.evenHint,
          },
          { label: s.scale, value: s.scaleValue(formatNumber(result.factor * 100, 2)) },
        ],
      },
    ],
  };
}
