import type { AudioData } from '@/engines/audio-buffer';
import {
  BLOCK,
  checkAudio,
  fadeTail,
  inRange,
  MAX_TAIL_SECONDS,
  ticker,
  TINY,
  type RunContext,
} from './core';
import { s } from './strings';

export type EchoParams = {
  /** Seconds between the sound and its first echo, and between echoes. */
  time: number;
  /** Level of each echo relative to the one before, 0 to 0.95. */
  feedback: number;
  /** 0 is the dry sound only, 1 the echoes only: dry × (1 − mix) + echoes × mix. */
  mix: number;
};

export const MIN_DELAY_SECONDS = 0.001;
export const MAX_DELAY_SECONDS = 2;
export const MAX_FEEDBACK = 0.95;

/** Echoes are rendered until they fall below this fraction of the first one (−60 dB). */
const FLOOR = 0.001;

export function checkEcho(params: EchoParams): void {
  inRange(params.time, MIN_DELAY_SECONDS, MAX_DELAY_SECONDS, s.badDelayTime);
  inRange(params.feedback, 0, MAX_FEEDBACK, s.badFeedback);
  inRange(params.mix, 0, 1, s.badMix);
}

/** The delay in whole samples (at least one). */
export const delayFrames = (time: number, sampleRate: number): number =>
  Math.max(1, Math.round(time * sampleRate));

/**
 * How much longer the result is than the input, in frames: until the echoes
 * are 60 dB below the first one, at most `MAX_TAIL_SECONDS`. With no feedback
 * that is a single delay.
 */
export function echoTailFrames(params: EchoParams, sampleRate: number): number {
  return Math.min(naturalTail(params, sampleRate), Math.round(MAX_TAIL_SECONDS * sampleRate));
}

function naturalTail(params: EchoParams, sampleRate: number): number {
  checkEcho(params);
  if (params.mix === 0) return 0;
  const delay = delayFrames(params.time, sampleRate);
  const repeats =
    params.feedback > 0 ? 1 + Math.ceil(Math.log(FLOOR) / Math.log(params.feedback)) : 1;
  return repeats * delay;
}

/**
 * A feedback delay per channel: each echo is the input `time` seconds earlier
 * plus `feedback` times the echo before it. The tail is rendered past the end
 * of the input (see `echoTailFrames`); when the bound cuts it short, its last
 * quarter second fades out. Returns new arrays.
 */
export function echo(audio: AudioData, params: EchoParams, context?: RunContext): AudioData {
  const length = checkAudio(audio);
  checkEcho(params);
  const rate = audio.sampleRate;
  const tail = echoTailFrames(params, rate);
  const total = length + tail;
  const delay = delayFrames(params.time, rate);
  const { feedback, mix } = params;
  const dry = 1 - mix;
  const tick = ticker(context, total * audio.channels.length);
  let done = 0;
  const channels = audio.channels.map((input) => {
    const output = new Float32Array(total);
    // line[k] holds what comes out `delay` frames after it went in.
    const line = new Float64Array(delay);
    let at = 0;
    for (let start = 0; start < total; start += BLOCK) {
      tick(done);
      const end = Math.min(total, start + BLOCK);
      for (let i = start; i < end; i += 1) {
        const x = i < length ? (input[i] as number) : 0;
        const wet = line[at] as number;
        let next = x + feedback * wet;
        if (next < TINY && next > -TINY) next = 0;
        line[at] = next;
        at = at + 1 === delay ? 0 : at + 1;
        output[i] = dry * x + mix * wet;
      }
      done += end - start;
    }
    return output;
  });
  if (naturalTail(params, rate) > tail) {
    const fade = Math.min(tail, Math.round(0.25 * rate));
    for (const channel of channels) fadeTail(channel, total - fade, fade);
  }
  tick(done);
  return { sampleRate: rate, channels };
}
