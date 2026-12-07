import type { AudioData } from '@/engines/audio-buffer';
import { BLOCK, checkAudio, fadeTail, ticker, TINY, type RunContext } from './core';
import {
  checkEcho,
  delayFrames,
  echoTailFrames,
  MAX_DELAY_SECONDS,
  MAX_FEEDBACK,
  MIN_DELAY_SECONDS,
  naturalEchoTail,
  type EchoParams,
} from './params';

export {
  checkEcho,
  delayFrames,
  echoTailFrames,
  MAX_DELAY_SECONDS,
  MAX_FEEDBACK,
  MIN_DELAY_SECONDS,
  type EchoParams,
};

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
  if (naturalEchoTail(params, rate) > tail) {
    const fade = Math.min(tail, Math.round(0.25 * rate));
    for (const channel of channels) fadeTail(channel, total - fade, fade);
  }
  tick(done);
  return { sampleRate: rate, channels };
}
