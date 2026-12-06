import type { SynthSpec } from '@/engines/tone-synth';
import { formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import { s } from './strings';

/** The quietest and loudest levels offered, in dB below full scale. */
export const MIN_LEVEL_DB = -60;
export const MAX_LEVEL_DB = -12;

/**
 * The tones tested, in hertz: sparse in the middle, where everyone hears, and
 * a tone every 1,000 Hz from 10 kHz up, where hearing and small speakers end.
 */
export const TEST_FREQUENCIES: readonly number[] = [
  20, 30, 50, 100, 250, 500, 1000, 2000, 4000, 6000, 8000, 10_000, 11_000, 12_000, 13_000, 14_000,
  15_000, 16_000, 17_000, 18_000, 19_000, 20_000,
];

/** From here up the page warns before a tone: high tones can be loud while barely heard. */
export const HIGH_FROM = 8000;
/** Each tone lasts this long, fading in and out over `FADE_SECONDS`. */
export const TONE_SECONDS = 2;
export const FADE_SECONDS = 0.05;

export type Answer = 'heard' | 'notHeard';

/** Peak amplitude for a level in dBFS, kept within the range offered. */
export function levelGain(levelDb: number): number {
  const db = Number.isFinite(levelDb) ? levelDb : MIN_LEVEL_DB;
  return 10 ** (Math.min(MAX_LEVEL_DB, Math.max(MIN_LEVEL_DB, db)) / 20);
}

/**
 * The tones this output can play. A sampled signal holds only frequencies
 * below half its sample rate, so a tone at or above that is left out, not
 * played as something else. With the rate not known yet, all are offered.
 */
export function offeredFrequencies(sampleRate: number | null): {
  offered: number[];
  leftOut: number[];
} {
  if (sampleRate === null) return { offered: [...TEST_FREQUENCIES], leftOut: [] };
  const limit = sampleRate / 2;
  return {
    offered: TEST_FREQUENCIES.filter((frequency) => frequency < limit),
    leftOut: TEST_FREQUENCIES.filter((frequency) => frequency >= limit),
  };
}

/** One test tone: a sine on both channels at the level set. */
export function toneSpec(frequency: number, levelDb: number, sampleRate: number): SynthSpec {
  const tone = { waveform: 'sine' as const, frequency, gain: levelGain(levelDb) };
  return {
    sampleRate,
    seconds: TONE_SECONDS,
    ramp: FADE_SECONDS,
    channels: [{ tones: [tone] }, { tones: [tone] }],
  };
}

/**
 * The test starts here, the tone the page tells people to set the volume by:
 * starting at 20 Hz, which few speakers play, invites turning the volume up
 * before the tones that sound loudest.
 */
export const FIRST_TONE = 1000;

/** Where the test starts in the tones offered. */
export function firstIndex(offered: readonly number[]): number {
  return Math.max(0, offered.indexOf(FIRST_TONE));
}

/** The next tone after `index` that has no answer yet, or the one after it if all have. */
export function nextIndex(
  offered: readonly number[],
  answers: ReadonlyMap<number, Answer>,
  index: number,
): number {
  for (let step = 1; step <= offered.length; step++) {
    const candidate = (index + step) % offered.length;
    const frequency = offered[candidate];
    if (frequency !== undefined && !answers.has(frequency)) return candidate;
  }
  return Math.min(index + 1, offered.length - 1);
}

export type HearingSummary = {
  lowest: number | null;
  highest: number | null;
  answered: number;
  heard: number;
  /** Tones answered "not heard" between the lowest and the highest heard. */
  gaps: number[];
};

export function summarise(
  offered: readonly number[],
  answers: ReadonlyMap<number, Answer>,
): HearingSummary {
  const heard = offered.filter((frequency) => answers.get(frequency) === 'heard');
  const lowest = heard[0] ?? null;
  const highest = heard.at(-1) ?? null;
  const gaps =
    lowest === null || highest === null
      ? []
      : offered.filter(
          (frequency) =>
            frequency > lowest && frequency < highest && answers.get(frequency) === 'notHeard',
        );
  return {
    lowest,
    highest,
    answered: offered.filter((frequency) => answers.has(frequency)).length,
    heard: heard.length,
    gaps,
  };
}

export const hz = (frequency: number): string => s.hz(formatNumber(frequency, 0));

const ANSWER_WORDS: Record<Answer, string> = { heard: s.heard, notHeard: s.notHeard };

export function answerWords(answer: Answer | undefined): string {
  return answer ? ANSWER_WORDS[answer] : s.notTested;
}

/** The result as a readout: the range heard, the counts, and every tone with its answer. */
export function hearingReadout(
  offered: readonly number[],
  answers: ReadonlyMap<number, Answer>,
): Readout {
  const summary = summarise(offered, answers);
  const sections: Readout['sections'] = [];
  if (summary.lowest !== null && summary.highest !== null) {
    sections.push({
      kind: 'stats',
      stats: [
        { label: s.lowestHeard, value: hz(summary.lowest) },
        { label: s.highestHeard, value: hz(summary.highest) },
        { label: s.answered, value: s.answeredCount(summary.answered, offered.length) },
      ],
    });
  }
  if (summary.gaps.length > 0) {
    sections.push({ kind: 'note', tone: 'info', text: s.gaps(summary.gaps.map(hz).join(', ')) });
  }
  sections.push({
    kind: 'table',
    title: s.allTones,
    columns: [s.tone, s.yourAnswer],
    rows: offered.map((frequency) => [hz(frequency), answerWords(answers.get(frequency))]),
    numeric: [0],
  });
  const text =
    summary.answered === 0
      ? s.noAnswers
      : summary.lowest === null || summary.highest === null
        ? s.noneHeard(summary.answered)
        : s.summary(hz(summary.lowest), hz(summary.highest), summary.answered, offered.length);
  return { summary: { tone: summary.heard > 0 ? 'ok' : 'info', text }, sections };
}
