import { formatDuration, formatFixed, formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { oversampling, type Loudness } from './loudness';
import type { Options } from './options';
import { s } from './strings';

export {
  channelWeights,
  integratedLoudness,
  interpolator,
  kWeighting,
  loudnessRange,
  measureLoudness,
  oversampling,
  percentile,
  samplePeak,
  segmentEnergies,
  truePeak,
  windowLoudness,
  type Loudness,
} from './loudness';

export type Target = {
  label: string;
  /** LUFS. */
  loudness: number;
  /** LU either side of the target that still counts as on it. */
  tolerance: number;
  /** dBTP. */
  ceiling: number;
};

/** Widely used delivery targets. Labels name the kind of delivery, never a service. */
export function standardTargets(): Target[] {
  return [
    { label: s.targetStreaming, loudness: -14, tolerance: 1, ceiling: -1 },
    { label: s.targetPodcast, loudness: -16, tolerance: 1, ceiling: -1 },
    { label: s.targetEbu, loudness: -23, tolerance: 0.5, ceiling: -1 },
    { label: s.targetAtsc, loudness: -24, tolerance: 2, ceiling: -2 },
  ];
}

export function customTarget(options: Options): Target {
  return {
    label: s.targetCustom(formatNumber(options.target, 1), formatNumber(options.ceiling, 1)),
    loudness: options.target,
    tolerance: Math.max(0, options.tolerance),
    ceiling: options.ceiling,
  };
}

/** Linear amplitude to decibels; silence is -Infinity. */
export function toDb(linear: number): number {
  return linear > 0 ? 20 * Math.log10(linear) : -Infinity;
}

/** One decimal, with a real minus sign kept as the ASCII hyphen readers type. */
export function decibels(value: number): string {
  if (value === -Infinity) return s.silent;
  const rounded = Math.round(value * 10) / 10;
  return formatFixed(Object.is(rounded, -0) ? 0 : rounded, 1);
}

function signed(value: number): string {
  const text = decibels(value);
  return value > 0 && Math.round(value * 10) !== 0 ? `+${text}` : text;
}

export type Judgement = {
  /** dB to add to land exactly on the target; null without an integrated figure. */
  gainDb: number | null;
  /** dBTP after that gain. */
  peakAfterDb: number | null;
  loudness: 'on' | 'loud' | 'quiet' | 'unknown';
  /** dB the file's true peak is over the ceiling now; 0 when it is under. */
  peakOverDb: number;
  /** Turning it up to the target would push the true peak over the ceiling. */
  needsLimiting: boolean;
};

export function judge(
  result: Pick<Loudness, 'integrated' | 'truePeak'>,
  target: Target,
): Judgement {
  const peakDb = toDb(result.truePeak);
  const peakOverDb = Math.max(0, peakDb - target.ceiling);
  if (result.integrated === null) {
    return {
      gainDb: null,
      peakAfterDb: null,
      loudness: 'unknown',
      peakOverDb,
      needsLimiting: false,
    };
  }
  const gainDb = target.loudness - result.integrated;
  const peakAfterDb = peakDb + gainDb;
  // Compare at the precision shown, so 0.5 LU from a 0.5 LU tolerance reads as on target.
  const difference = Math.round((result.integrated - target.loudness) * 10) / 10;
  const loudness =
    Math.abs(difference) <= target.tolerance + 1e-9 ? 'on' : difference > 0 ? 'loud' : 'quiet';
  return {
    gainDb,
    peakAfterDb,
    loudness,
    peakOverDb,
    needsLimiting: loudness === 'quiet' && peakOverDb === 0 && peakAfterDb > target.ceiling,
  };
}

export function verdict(judgement: Judgement): string {
  if (judgement.loudness === 'unknown' || judgement.gainDb === null) return s.noVerdict;
  const by = decibels(Math.abs(judgement.gainDb));
  const loudness =
    judgement.loudness === 'on'
      ? s.loudnessOn
      : judgement.loudness === 'loud'
        ? s.tooLoud(by)
        : s.tooQuiet(by);
  // A rounding of 0.0 dB over is not worth reporting.
  const over = judgement.peakOverDb >= 0.05;
  if (judgement.loudness === 'on' && !over) return s.onTarget;
  if (over) return s.verdictBoth(loudness, s.peakOver(decibels(judgement.peakOverDb)));
  if (judgement.needsLimiting) return s.verdictBoth(loudness, s.needsLimiting);
  return loudness;
}

export function loudnessReadout(result: Loudness, options: Options): Readout {
  const peakDb = toDb(result.truePeak);
  const integrated = result.integrated;
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        {
          label: s.integrated,
          value: integrated === null ? s.none : s.lufsValue(decibels(integrated)),
        },
        {
          label: s.range,
          value: result.range === null ? s.none : s.luValue(decibels(result.range)),
        },
        {
          label: s.truePeak,
          value: peakDb === -Infinity ? s.silent : s.dbtpValue(decibels(peakDb)),
          hint:
            oversampling(result.sampleRate) > 1
              ? s.oversampled(oversampling(result.sampleRate))
              : s.notOversampled,
        },
        {
          label: s.maxShortTerm,
          value: result.maxShortTerm === null ? s.none : s.lufsValue(decibels(result.maxShortTerm)),
        },
      ],
    },
  ];

  if (integrated === null) sections.push({ kind: 'note', tone: 'warn', text: s.noLoudness });

  const targets = [...standardTargets(), customTarget(options)];
  sections.push({
    kind: 'table',
    title: s.targetsSection,
    columns: [s.colTarget, s.colGain, s.colPeakAfter, s.colVerdict],
    numeric: [1, 2],
    rows: targets.map((target) => {
      const judgement = judge(result, target);
      return [
        target.label,
        judgement.gainDb === null ? s.none : s.gain(signed(judgement.gainDb)),
        judgement.peakAfterDb === null ? s.none : s.dbtpValue(decibels(judgement.peakAfterDb)),
        verdict(judgement),
      ];
    }),
  });
  sections.push({ kind: 'note', tone: 'neutral', text: s.targetsNote });

  sections.push({
    kind: 'rows',
    title: s.detailsTitle,
    rows: [
      {
        label: s.maxMomentary,
        value: result.maxMomentary === null ? s.none : s.lufsValue(decibels(result.maxMomentary)),
      },
      {
        label: s.samplePeak,
        value: result.samplePeak > 0 ? s.dbfsValue(decibels(toDb(result.samplePeak))) : s.silent,
      },
      { label: s.duration, value: formatDuration(result.seconds) },
      { label: s.sampleRate, value: s.hertz(formatNumber(result.sampleRate, 0)) },
      { label: s.channels, value: formatNumber(result.channels, 0) },
    ],
  });
  if (result.channels === 1) sections.push({ kind: 'note', tone: 'info', text: s.monoNote });
  if (result.channels === 6) sections.push({ kind: 'note', tone: 'info', text: s.surroundNote });

  const summary =
    integrated === null
      ? undefined
      : {
          tone: 'neutral' as const,
          text:
            result.range === null
              ? s.summaryNoRange(decibels(integrated), decibels(peakDb))
              : s.summary(decibels(integrated), decibels(result.range), decibels(peakDb)),
        };
  return summary ? { summary, sections } : { sections };
}

export const CURVE = { width: 600, height: 160, top: 0, bottom: -60 } as const;

/**
 * An SVG path through the short-term values, at most one point per unit of
 * width (the loudest value of each stretch), clamped to the drawing's range.
 * Silent stretches sit on the floor.
 */
export function curvePath(
  values: ArrayLike<number>,
  width: number = CURVE.width,
  height: number = CURVE.height,
  top: number = CURVE.top,
  bottom: number = CURVE.bottom,
): string {
  const count = values.length;
  if (count === 0) return '';
  const points = Math.min(count, Math.max(2, Math.floor(width)));
  const y = (value: number) => {
    const clamped = Math.min(top, Math.max(bottom, Number.isFinite(value) ? value : bottom));
    return ((top - clamped) / (top - bottom)) * height;
  };
  const parts: string[] = [];
  for (let p = 0; p < points; p += 1) {
    const from = Math.floor((p * count) / points);
    const to = Math.max(from + 1, Math.floor(((p + 1) * count) / points));
    let best = -Infinity;
    for (let k = from; k < to; k += 1) best = Math.max(best, values[k] ?? -Infinity);
    const x = points === 1 ? 0 : (p / (points - 1)) * width;
    parts.push(`${p === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y(best).toFixed(1)}`);
  }
  return parts.join(' ');
}

/** Height of a loudness value in the curve's drawing. */
export function curveY(value: number, height: number = CURVE.height): number {
  const clamped = Math.min(CURVE.top, Math.max(CURVE.bottom, value));
  return ((CURVE.top - clamped) / (CURVE.top - CURVE.bottom)) * height;
}
