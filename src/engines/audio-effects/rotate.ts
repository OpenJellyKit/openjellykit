import type { AudioData } from '@/engines/audio-buffer';
import { ToolError } from '@/lib/errors';
import { BLOCK, checkAudio, inRange, ticker, type RunContext } from './core';
import { s } from './strings';

export type RotateDirection = 'clockwise' | 'counterclockwise';

export type RotateParams = {
  /** Seconds for one full turn around the listener. */
  period: number;
  /** Seen from above: clockwise goes front, right, behind, left. */
  direction: RotateDirection;
};

export const MIN_PERIOD = 1;
export const MAX_PERIOD = 120;

/** The extra time the sound takes to reach the far ear when it is fully to one side. */
export const MAX_EAR_DELAY_SECONDS = 0.00065;
/** Level when the source is straight behind, relative to in front (about −2.5 dB). */
export const BEHIND_LEVEL = 0.75;
/** How much of the sound is replaced by its low-passed copy when straight behind. */
export const BEHIND_DULLING = 0.6;
/** Corner of the one-pole low-pass that dulls the sound from behind. */
export const BEHIND_CORNER_HZ = 2500;

export function checkRotate(params: RotateParams): void {
  inRange(params.period, MIN_PERIOD, MAX_PERIOD, s.badPeriod);
  if (params.direction !== 'clockwise' && params.direction !== 'counterclockwise') {
    throw new ToolError(s.badDirection);
  }
}

/** The angle in radians at `seconds`: 0 is in front, π/2 to the right, π behind. */
export function angleAt(params: RotateParams, seconds: number): number {
  const turn = (2 * Math.PI * seconds) / params.period;
  return params.direction === 'clockwise' ? turn : -turn;
}

/** Left and right gains for an angle: equal-power panning by its sine (front and back alike). */
export function panGains(angle: number): { left: number; right: number } {
  const position = Math.sin(angle);
  const theta = ((position + 1) * Math.PI) / 4;
  return { left: Math.cos(theta), right: Math.sin(theta) };
}

/**
 * Moves the sound around the listener's head. The channels are first averaged
 * into one source. For each frame the angle sets:
 * - left and right gains by equal-power panning of sin(angle), so the total
 *   power stays the same all the way round;
 * - a delay of the far ear of up to 0.65 ms, in proportion to |sin(angle)|,
 *   read with linear interpolation (the time difference between the ears);
 * - from behind, by max(0, −cos(angle)): up to 60% of the sound replaced by a
 *   one-pole low-passed copy (2.5 kHz) and the level lowered to 75%, so that
 *   behind sounds duller and further than in front.
 * These are simple cues chosen by ear, not a measured model of a head. The
 * result is always stereo and as long as the input. Returns new arrays.
 */
export function rotate(audio: AudioData, params: RotateParams, context?: RunContext): AudioData {
  const length = checkAudio(audio);
  checkRotate(params);
  const rate = audio.sampleRate;
  const count = audio.channels.length;
  // The source, mixed to one channel, and its low-passed copy.
  const source = new Float32Array(length);
  for (const channel of audio.channels) {
    for (let i = 0; i < length; i += 1) source[i] = (source[i] as number) + (channel[i] as number);
  }
  const dull = new Float32Array(length);
  const pole = Math.exp((-2 * Math.PI * BEHIND_CORNER_HZ) / rate);
  let state = 0;
  for (let i = 0; i < length; i += 1) {
    const x = (source[i] as number) / count;
    source[i] = x;
    state = (1 - pole) * x + pole * state;
    dull[i] = state;
  }

  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const maxDelay = MAX_EAR_DELAY_SECONDS * rate;
  const step = ((params.direction === 'clockwise' ? 1 : -1) * 2 * Math.PI) / (params.period * rate);
  // The value at a fractional position before frame i, blending dry and dulled by `behind`.
  const at = (i: number, delay: number, behind: number): number => {
    const position = i - delay;
    if (position < 0) return 0;
    const whole = Math.floor(position);
    const fraction = position - whole;
    const a = (1 - behind) * (source[whole] as number) + behind * (dull[whole] as number);
    if (fraction === 0 || whole + 1 >= length) return a;
    const b = (1 - behind) * (source[whole + 1] as number) + behind * (dull[whole + 1] as number);
    return a + (b - a) * fraction;
  };
  const tick = ticker(context, length);
  for (let start = 0; start < length; start += BLOCK) {
    tick(start);
    const end = Math.min(length, start + BLOCK);
    for (let i = start; i < end; i += 1) {
      const angle = step * i;
      const sine = Math.sin(angle);
      const theta = ((sine + 1) * Math.PI) / 4;
      const back = Math.max(0, -Math.cos(angle));
      const behind = BEHIND_DULLING * back;
      const level = 1 - (1 - BEHIND_LEVEL) * back;
      const far = maxDelay * Math.abs(sine);
      left[i] = level * Math.cos(theta) * at(i, sine > 0 ? far : 0, behind);
      right[i] = level * Math.sin(theta) * at(i, sine < 0 ? far : 0, behind);
    }
  }
  tick(length);
  return { sampleRate: rate, channels: [left, right] };
}
