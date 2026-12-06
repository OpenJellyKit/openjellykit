import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { INSTRUMENTS, KITS, PAN, synthesizeKit, type Instrument, type Kit } from './kit';
import { MAX_BARS, MAX_BPM, MAX_SECONDS, MAX_SWING, MIN_BPM, MIN_SWING, STEPS } from './limits';
import { s } from './strings';

export {
  INSTRUMENTS,
  KITS,
  PAN,
  applyFilter,
  biquad,
  noiseSource,
  synthesizeHit,
  synthesizeKit,
  type Instrument,
  type Kit,
} from './kit';

export { MAX_BARS, MAX_BPM, MAX_SECONDS, MAX_SWING, MIN_BPM, MIN_SWING, STEPS } from './limits';

/** One row of steps per instrument, in INSTRUMENTS order. */
export type Pattern = boolean[][];

export function emptyPattern(): Pattern {
  return INSTRUMENTS.map(() => Array.from({ length: STEPS }, () => false));
}

/** A pattern from rows of 'x' (hit) and '.' (rest), for presets and tests. */
export function patternFrom(rows: Partial<Record<Instrument, string>>): Pattern {
  return INSTRUMENTS.map((instrument) => {
    const text = rows[instrument] ?? '';
    return Array.from({ length: STEPS }, (_, step) => text[step] === 'x');
  });
}

export const PRESETS = ['rock', 'house', 'breakbeat', 'halftime'] as const;
export type Preset = (typeof PRESETS)[number];

export function presetPattern(preset: Preset): Pattern {
  switch (preset) {
    case 'rock':
      return patternFrom({
        kick: 'x.......x.x.....',
        snare: '....x.......x...',
        closedHat: 'x.x.x.x.x.x.x.x.',
      });
    case 'house':
      return patternFrom({
        kick: 'x...x...x...x...',
        clap: '....x.......x...',
        closedHat: '..x...x...x...x.',
        openHat: '..............x.',
      });
    case 'breakbeat':
      return patternFrom({
        kick: 'x.........x.....',
        snare: '....x..x.x..x...',
        closedHat: 'x.xxx.x.x.xxx.x.',
        rim: '.......x........',
      });
    case 'halftime':
      return patternFrom({
        kick: 'x.....x.........',
        snare: '........x.......',
        closedHat: 'x.x.x.x.x.x.x.x.',
        lowTom: '.............x..',
        highTom: '............x...',
      });
  }
}

/** Length of one step (a sixteenth note) in seconds. */
export function stepSeconds(bpm: number): number {
  return 60 / bpm / 4;
}

/**
 * When a step sounds, in seconds from the start of its bar. Swing delays
 * every second sixteenth: at 50 % the pairs are even, at 66.7 % they are a
 * triplet's long and short, at 75 % a dotted eighth and a sixteenth.
 */
export function stepTime(step: number, bpm: number, swingPercent: number): number {
  const pair = 2 * stepSeconds(bpm);
  const start = Math.floor(step / 2) * pair;
  return step % 2 === 0 ? start : start + pair * (swingPercent / 100);
}

export function barSeconds(bpm: number): number {
  return STEPS * stepSeconds(bpm);
}

export type Tempo = { bpm: number; swing: number };

/**
 * The tempo the player follows: the one asked for when it can be played,
 * otherwise the one it has. A number half typed (0, or 1 on the way to 120)
 * must not stall the beat or send the scheduler into an endless loop.
 */
export function liveTempo(asked: Tempo, current: Tempo): Tempo {
  try {
    checkTempo(asked.bpm, asked.swing);
    return { bpm: asked.bpm, swing: asked.swing };
  } catch {
    return current;
  }
}

/**
 * Where the bar must start for `step` to keep the time it had under the old
 * tempo. A change while playing then applies from the next step on, instead
 * of pulling the rest of the bar into the past, where it would all sound at once.
 */
export function rebaseBar(barStart: number, step: number, from: Tempo, to: Tempo): number {
  return barStart + stepTime(step, from.bpm, from.swing) - stepTime(step, to.bpm, to.swing);
}

export type RenderRequest = {
  pattern: Pattern;
  kit: Kit;
  bpm: number;
  swing: number;
  bars: number;
  sampleRate: number;
  /** Wrap the sound that rings past the end back onto the start, so the file loops seamlessly. */
  loop: boolean;
  /** 0 to 1. */
  volume: number;
};

/** What playing needs: a tempo and a swing in range. */
export function checkTempo(bpm: number, swing: number): void {
  if (!(bpm >= MIN_BPM && bpm <= MAX_BPM)) throw new ToolError(s.badBpm(MIN_BPM, MAX_BPM));
  if (!(swing >= MIN_SWING && swing <= MAX_SWING)) {
    throw new ToolError(s.badSwing(MIN_SWING, MAX_SWING));
  }
}

export function checkRequest(request: RenderRequest): void {
  checkTempo(request.bpm, request.swing);
  if (!Number.isInteger(request.bars) || request.bars < 1 || request.bars > MAX_BARS) {
    throw new ToolError(s.badBars(MAX_BARS));
  }
  if (request.bars * barSeconds(request.bpm) > MAX_SECONDS) {
    throw new ToolError(s.tooLong(MAX_SECONDS / 60));
  }
  if (!KITS.includes(request.kit)) throw new ToolError(s.badKit);
  if (request.sampleRate !== 44_100 && request.sampleRate !== 48_000)
    throw new ToolError(s.badRate);
  if (!request.pattern.some((row) => row.some(Boolean))) throw new ToolError(s.emptyPattern);
}

/** Constant-power stereo gains for a pan position. */
export function panGains(pan: number): [number, number] {
  const angle = ((Math.max(-1, Math.min(1, pan)) + 1) * Math.PI) / 4;
  return [Math.cos(angle), Math.sin(angle)];
}

export type Render = {
  channels: [Float32Array, Float32Array];
  /** The gain applied to the mix: the volume, or less where that would have clipped. */
  gain: number;
  /** The volume was lowered to keep the loudest moment below full scale. */
  limited: boolean;
  hits: number;
};

const CHOKE_SECONDS = 0.004;

/**
 * The pattern played for `bars` bars, sample-accurate: each hit lands on
 * the sample nearest its time. A closed hat chokes a ringing open hat, as
 * on most drum machines. The mix is turned down if it would clip.
 */
export function renderPattern(request: RenderRequest): Render {
  checkRequest(request);
  const { pattern, bpm, swing, bars, sampleRate, loop } = request;
  const hits = synthesizeKit(request.kit, sampleRate);
  const length = Math.round(bars * barSeconds(bpm) * sampleRate);
  const longest = Math.max(...INSTRUMENTS.map((instrument) => hits[instrument].length));
  const total = loop ? length : length + longest;
  const left = new Float32Array(total);
  const right = new Float32Array(total);
  const openIndex = INSTRUMENTS.indexOf('openHat');
  const closedIndex = INSTRUMENTS.indexOf('closedHat');

  type Event = { at: number; row: number };
  const events: Event[] = [];
  for (let bar = 0; bar < bars; bar += 1) {
    for (let step = 0; step < STEPS; step += 1) {
      const time = bar * barSeconds(bpm) + stepTime(step, bpm, swing);
      const at = Math.round(time * sampleRate);
      pattern.forEach((row, index) => {
        if (row[step]) events.push({ at, row: index });
      });
    }
  }
  // When the next closed hat after each open hat lands, wrapping round for a loop.
  const closedTimes = events.filter((event) => event.row === closedIndex).map((event) => event.at);
  const chokeAt = (at: number): number | null => {
    const next = closedTimes.find((time) => time > at);
    if (next !== undefined) return next;
    const first = closedTimes[0];
    return loop && first !== undefined ? first + length : null;
  };

  const fade = Math.max(1, Math.round(CHOKE_SECONDS * sampleRate));
  for (const event of events) {
    const instrument = INSTRUMENTS[event.row];
    if (!instrument) continue;
    const sound = hits[instrument];
    const [gainLeft, gainRight] = panGains(PAN[instrument]);
    const choke = event.row === openIndex ? chokeAt(event.at) : null;
    for (let i = 0; i < sound.length; i += 1) {
      const position = event.at + i;
      let value = sound[i] ?? 0;
      if (choke !== null && position >= choke) {
        const into = position - choke;
        if (into >= fade) break;
        value *= 1 - into / fade;
      }
      const index = loop ? position % total : position;
      if (index >= total) break;
      left[index] = (left[index] ?? 0) + value * gainLeft;
      right[index] = (right[index] ?? 0) + value * gainRight;
    }
  }

  let peak = 0;
  for (let n = 0; n < total; n += 1) {
    peak = Math.max(peak, Math.abs(left[n] ?? 0), Math.abs(right[n] ?? 0));
  }
  const volume = Math.max(0, Math.min(1, request.volume));
  const limit = 0.98;
  const gain = peak * volume > limit ? limit / peak : volume;
  if (gain !== 1) {
    for (let n = 0; n < total; n += 1) {
      left[n] = (left[n] ?? 0) * gain;
      right[n] = (right[n] ?? 0) * gain;
    }
  }
  return { channels: [left, right], gain, limited: gain < volume, hits: events.length };
}

export function fileName(bpm: number, bars: number): string {
  return code`drums-${Math.round(bpm)}bpm-${bars}bars.wav`;
}
