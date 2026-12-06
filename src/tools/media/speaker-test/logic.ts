import { frequencyAt, type ChannelSpec, type SynthSpec, type ToneSpec } from '@/engines/tone-synth';

/** The quietest and loudest levels offered, in dB below full scale. */
export const MIN_LEVEL_DB = -60;
export const MAX_LEVEL_DB = -6;

/** The pitch of the channel tests: A above middle C, easy to hear on any speaker. */
export const TEST_FREQUENCY = 440;
/** Each tone fades in and out over this many seconds, so nothing clicks. */
export const FADE_SECONDS = 0.03;
/** The sweep starts here and rises to `sweepTop` over `SWEEP_SECONDS`. */
export const SWEEP_FROM = 20;
export const SWEEP_TO = 20_000;
export const SWEEP_SECONDS = 15;

export type Pattern = 'left' | 'right' | 'both' | 'alternate' | 'sweep';
export type Speaker = 'left' | 'right' | 'both';

/** Which speaker is sounding from `from` to `to` seconds after the start. */
export type Segment = { from: number; to: number; speaker: Speaker };

export type SpeakerPlan = {
  spec: SynthSpec;
  segments: Segment[];
  seconds: number;
  /** The sweep's range, for a sweep. */
  sweep?: { from: number; to: number; tone: ToneSpec };
};

/** Peak amplitude for a level in dBFS, kept within the range offered. */
export function levelGain(levelDb: number): number {
  const db = Number.isFinite(levelDb) ? levelDb : MIN_LEVEL_DB;
  return 10 ** (Math.min(MAX_LEVEL_DB, Math.max(MIN_LEVEL_DB, db)) / 20);
}

/**
 * The top of the sweep: 20 kHz, or less where the output's sample rate
 * cannot carry it. A tone must stay under half the sample rate; this keeps
 * 8 % below that, clear of where the output’s own filter starts to cut.
 */
export function sweepTop(sampleRate: number): number {
  return Math.min(SWEEP_TO, Math.floor(sampleRate * 0.46));
}

/** Three short beeps: easier to place than one steady tone. */
const BEEPS = [
  { start: 0, end: 0.7 },
  { start: 0.95, end: 1.65 },
  { start: 1.9, end: 2.6 },
];
const ALTERNATIONS = 6;
const SIDE_SECONDS = 1;
const PAUSE_SECONDS = 0.25;

function beep(gain: number, start: number, end: number): ToneSpec {
  return { waveform: 'sine', frequency: TEST_FREQUENCY, gain, start, end };
}

/** The sound for one test, and when each speaker is sounding in it. */
export function speakerPlan(pattern: Pattern, levelDb: number, sampleRate: number): SpeakerPlan {
  const gain = levelGain(levelDb);
  const base = { sampleRate, ramp: FADE_SECONDS };

  if (pattern === 'sweep') {
    const seconds = SWEEP_SECONDS;
    const tone: ToneSpec = {
      waveform: 'sine',
      frequency: SWEEP_FROM,
      endFrequency: sweepTop(sampleRate),
      curve: 'log',
      gain,
    };
    return {
      spec: { ...base, seconds, channels: [{ tones: [tone] }, { tones: [tone] }] },
      segments: [{ from: 0, to: seconds, speaker: 'both' }],
      seconds,
      sweep: { from: SWEEP_FROM, to: tone.endFrequency ?? SWEEP_FROM, tone },
    };
  }

  if (pattern === 'alternate') {
    const left: ToneSpec[] = [];
    const right: ToneSpec[] = [];
    const segments: Segment[] = [];
    const step = SIDE_SECONDS + PAUSE_SECONDS;
    for (let index = 0; index < ALTERNATIONS * 2; index++) {
      const start = index * step;
      const side: Speaker = index % 2 === 0 ? 'left' : 'right';
      (side === 'left' ? left : right).push(beep(gain, start, start + SIDE_SECONDS));
      segments.push({ from: start, to: start + step, speaker: side });
    }
    const seconds = ALTERNATIONS * 2 * step - PAUSE_SECONDS;
    const last = segments.at(-1);
    if (last) last.to = seconds;
    return {
      spec: { ...base, seconds, channels: [{ tones: left }, { tones: right }] },
      segments,
      seconds,
    };
  }

  const seconds = BEEPS.at(-1)?.end ?? 1;
  const beeps = BEEPS.map(({ start, end }) => beep(gain, start, end));
  const silent: ChannelSpec = { tones: [] };
  const sounding: ChannelSpec = { tones: beeps };
  const channels =
    pattern === 'left'
      ? [sounding, silent]
      : pattern === 'right'
        ? [silent, sounding]
        : [sounding, sounding];
  return {
    spec: { ...base, seconds, channels },
    segments: [{ from: 0, to: seconds, speaker: pattern }],
    seconds,
  };
}

/** What a reported channel count means for a test of left and right. */
export type OutputLayout = 'unreported' | 'mono' | 'stereo' | 'surround';

export function outputLayout(maxChannelCount: number): OutputLayout {
  if (!Number.isFinite(maxChannelCount) || maxChannelCount < 1) return 'unreported';
  if (maxChannelCount === 1) return 'mono';
  return maxChannelCount === 2 ? 'stereo' : 'surround';
}

/** The speaker sounding `t` seconds in, or null before the start and after the end. */
export function speakerAt(segments: readonly Segment[], t: number): Speaker | null {
  for (const segment of segments) {
    if (t >= segment.from && t < segment.to) return segment.speaker;
  }
  return null;
}

/** The sweep's frequency `t` seconds in. */
export function sweepFrequencyAt(plan: SpeakerPlan, t: number): number | null {
  if (!plan.sweep) return null;
  return frequencyAt(plan.sweep.tone, Math.min(Math.max(t, 0), plan.seconds), plan.seconds);
}
