import { ToolError } from '@/lib/errors';
import { formatDuration, formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { SynthSpec, ToneSpec } from '@/engines/tone-synth';
import type { Options } from './options';
import { s } from './strings';
import {
  ANALYSIS_RATE,
  MAX_ANALYSIS_SECONDS,
  MIN_SECONDS,
  compareTempos,
  estimateTempo,
  type TempoEstimate,
} from './tempo';

export {
  ANALYSIS_RATE,
  MAX_ANALYSIS_SECONDS,
  MIN_SECONDS,
  analyseRhythm,
  autocorrelate,
  combScore,
  compareTempos,
  estimateTempo,
  frameSizes,
  onsetEnvelope,
  refinePeriod,
  smoothPeaks,
  tapTempo,
  type TempoEstimate,
} from './tempo';

export type Rhythm = {
  acf: Float64Array;
  frameRate: number;
  seconds: number;
  analysedSeconds: number;
};

export const RANGES: Record<Options['range'], readonly [number, number]> = {
  '60-120': [60, 120],
  '80-160': [80, 160],
  '100-200': [100, 200],
  '120-240': [120, 240],
};

/** The tempo in the chosen range, or a ToolError saying why there is none. */
export function findTempo(rhythm: Rhythm, range: Options['range']): TempoEstimate {
  if (rhythm.analysedSeconds < MIN_SECONDS) throw new ToolError(s.tooShort(MIN_SECONDS));
  const [min, max] = RANGES[range];
  const estimate = estimateTempo(rhythm.acf, rhythm.frameRate, min, max);
  if (!estimate) throw new ToolError(s.noBeat);
  return estimate;
}

/** Whole BPM for the headline; one decimal for the exact figure. */
export function wholeBpm(bpm: number): string {
  return formatNumber(Math.round(bpm), 0);
}

export function exactBpm(bpm: number): string {
  return (Math.round(bpm * 10) / 10).toFixed(1);
}

export type ClarityLevel = 'strong' | 'moderate' | 'weak';

export function clarityLevel(clarity: number): ClarityLevel {
  // Calibrated on the tests: clean drum patterns score 0.25 to 0.55, white noise under 0.05.
  if (clarity >= 0.2) return 'strong';
  if (clarity >= 0.08) return 'moderate';
  return 'weak';
}

const CLARITY_TEXT: Record<ClarityLevel, () => string> = {
  strong: () => s.clarityStrong,
  moderate: () => s.clarityModerate,
  weak: () => s.clarityWeak,
};

export function tempoReadout(
  rhythm: Rhythm,
  estimate: TempoEstimate,
  range: Options['range'],
): Readout {
  const level = clarityLevel(estimate.clarity);
  const [min, max] = RANGES[range];
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        {
          label: s.tempo,
          value: s.bpm(wholeBpm(estimate.bpm)),
          hint: s.exact(exactBpm(estimate.bpm)),
        },
        { label: s.halfTime, value: s.bpm(exactBpm(estimate.bpm / 2)) },
        { label: s.doubleTime, value: s.bpm(exactBpm(estimate.bpm * 2)) },
        { label: s.clarity, value: CLARITY_TEXT[level](), hint: s.clarityHint },
      ],
    },
  ];
  if (level === 'weak') sections.push({ kind: 'note', tone: 'warn', text: s.weakNote });
  if (estimate.others.length > 0) {
    sections.push({
      kind: 'rows',
      title: s.othersTitle,
      rows: estimate.others.map((other) => ({
        label: s.bpm(exactBpm(other.bpm)),
        value: s.otherRow(`${formatNumber(Math.round(other.strength * 100), 0)} %`),
      })),
    });
  }
  sections.push({
    kind: 'rows',
    title: s.detailsTitle,
    rows: [
      { label: s.analysed, value: formatDuration(rhythm.analysedSeconds) },
      { label: s.searched, value: s.bpmRange(min, max) },
    ],
  });
  if (rhythm.seconds > rhythm.analysedSeconds + 0.5) {
    sections.push({
      kind: 'note',
      tone: 'info',
      text: s.firstMinutes(MAX_ANALYSIS_SECONDS / 60, formatDuration(rhythm.seconds)),
    });
  }
  return {
    summary: { tone: level === 'weak' ? 'warn' : 'ok', text: s.summary(wholeBpm(estimate.bpm)) },
    sections,
  };
}

/** What to say about the taps so far, and how they compare with the estimate. */
export function tapMessage(
  tapCount: number,
  tapped: number | null,
  estimate: number | null,
): string {
  if (tapCount === 0) return s.tapIdle;
  if (tapped === null) return s.tapOne;
  const text = exactBpm(tapped);
  if (estimate === null) return s.tapped(text);
  switch (compareTempos(estimate, tapped)) {
    case 'agree':
      return s.tapAgrees(text);
    case 'half':
      return s.tapHalf(text);
    case 'double':
      return s.tapDouble(text);
    default:
      return s.tapDiffers(text);
  }
}

/** The sample: twelve seconds of a plain groove at 124 BPM (kick, snare on two and four, off-beat hats). */
export const SAMPLE_BPM = 124;

export function sampleGroove(): SynthSpec {
  const beat = 60 / SAMPLE_BPM;
  const seconds = 12;
  const tones: ToneSpec[] = [];
  for (let i = 0; i * beat + 0.2 < seconds; i += 1) {
    const at = i * beat;
    tones.push({
      waveform: 'sine',
      frequency: 140,
      endFrequency: 50,
      gain: 0.55,
      start: at,
      end: at + 0.18,
    });
    if (i % 2 === 1) {
      tones.push({ waveform: 'triangle', frequency: 190, gain: 0.25, start: at, end: at + 0.12 });
      tones.push({ waveform: 'square', frequency: 2900, gain: 0.06, start: at, end: at + 0.08 });
    }
    const off = at + beat / 2;
    tones.push({ waveform: 'square', frequency: 7300, gain: 0.05, start: off, end: off + 0.03 });
  }
  return { sampleRate: ANALYSIS_RATE, seconds, channels: [{ tones }], ramp: 0.003 };
}
