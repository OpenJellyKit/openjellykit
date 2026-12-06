import {
  cssCustomProperties,
  formatLength,
  formatNumber,
  modularScale,
  requireNumber,
  requireRoot,
  stepName,
} from '@/engines/css-length';
import { ToolError } from '@/lib/errors';
import type { Readout } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Inputs } from './options';
import { s } from './strings';

/** The golden ratio, (1 + √5) / 2. */
export const PHI = (1 + Math.sqrt(5)) / 2;

export type GoldenSplit = { larger: number; smaller: number; timesPhi: number };

/** Splits a length so that the whole is to the larger part as the larger is to the smaller. */
export function goldenSplit(length: number): GoldenSplit {
  requireNumber(length);
  if (!(length > 0)) throw new ToolError(s.lengthPositive);
  const larger = length / PHI;
  return { larger, smaller: length - larger, timesPhi: length * PHI };
}

export function goldenReadout(inputs: Inputs): Readout {
  const root = requireRoot(inputs.root);
  const split = goldenSplit(inputs.length);
  const scale = modularScale({
    base: inputs.base,
    ratio: PHI,
    below: inputs.below,
    above: inputs.above,
  });
  const px = (value: number) => formatLength(value, 'px', 2);
  const percent = (value: number) => formatNumber((value / inputs.length) * 100, 3);
  const css = cssCustomProperties(
    scale.map(({ step, px: size }) => ({
      name: stepName(code`phi`, step),
      value: formatLength(size / root, 'rem'),
    })),
  );

  return {
    summary: {
      tone: 'ok',
      text: s.summary(px(inputs.length), px(split.larger), px(split.smaller)),
    },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.largerPart, value: px(split.larger), hint: s.share(percent(split.larger)) },
          { label: s.smallerPart, value: px(split.smaller), hint: s.share(percent(split.smaller)) },
        ],
      },
      {
        kind: 'rows',
        title: s.related,
        rows: [
          { label: s.timesPhi, value: px(split.timesPhi), mono: true, copy: true },
          { label: s.overPhi, value: px(split.larger), mono: true, copy: true },
          { label: s.overPhiSquared, value: px(split.smaller), mono: true, copy: true },
        ],
      },
      {
        kind: 'table',
        title: s.scaleTitle(px(inputs.base)),
        columns: [s.step, s.sizePx, s.sizeRem],
        rows: scale.map(({ step, px: size }) => [
          String(step),
          formatNumber(size, 2),
          formatNumber(size / root),
        ]),
        numeric: [0, 1, 2],
      },
      { kind: 'code', title: s.css, text: css },
    ],
  };
}
