/**
 * Audio-effects engine: filters, echo, reverb, ring modulation, saturation,
 * a limiter and rotation around the listener, as pure functions on the
 * `AudioData` of `@/engines/audio-buffer`, plus an effect chain described as
 * plain data and a runner for it. No Web Audio nodes: every effect is plain
 * arithmetic, tested in Node and identical in every browser. See README.md.
 */
import { decodeAudio, probeDuration, type AudioData, type WavOutput } from '@/engines/audio-buffer';
import { throwIfAborted } from '@/lib/errors';
import { createWorkerClient, transfer, workerCallback } from '@/lib/worker';
import type { EffectChain } from './chain';
import type { EffectsWorkerApi } from './effects.worker';
import { createEffectSession, type RenderedAudio } from './session';

export {
  BUTTERWORTH_Q,
  FILTER_TYPES,
  MAX_FILTER_FRACTION,
  MAX_FILTER_GAIN_DB,
  MAX_Q,
  MIN_FILTER_HZ,
  MIN_Q,
  biquadCoefficients,
  checkFilter,
  filter,
  isStable,
  magnitudeDb,
  maxFilterFrequency,
  type Biquad,
  type FilterParams,
  type FilterType,
} from './biquad';
export {
  MAX_SPEED,
  MAX_PITCH,
  MAX_STEPS,
  MIN_SPEED,
  chainOutputShape,
  checkChain,
  downmixToStereo,
  runChain,
  type ChainReport,
  type ChainShape,
  type EffectChain,
  type EffectStep,
} from './chain';
export { BLOCK, MAX_TAIL_SECONDS, type RunContext } from './core';
export {
  MAX_DELAY_SECONDS,
  MAX_FEEDBACK,
  MIN_DELAY_SECONDS,
  checkEcho,
  delayFrames,
  echo,
  echoTailFrames,
  type EchoParams,
} from './echo';
export {
  DEFAULT_LOOKAHEAD,
  DEFAULT_RELEASE,
  checkLimit,
  limit,
  type LimitParams,
  type LimitReport,
} from './limiter';
export { seededRandom } from './random';
export {
  MAX_DECAY,
  MAX_PRE_DELAY,
  MIN_DECAY,
  checkReverb,
  lineLengths,
  reverb,
  reverbTailFrames,
  type ReverbParams,
} from './reverb';
export {
  BEHIND_CORNER_HZ,
  BEHIND_DULLING,
  BEHIND_LEVEL,
  MAX_EAR_DELAY_SECONDS,
  MAX_PERIOD,
  MIN_PERIOD,
  angleAt,
  checkRotate,
  panGains,
  rotate,
  type RotateDirection,
  type RotateParams,
} from './rotate';
export {
  PREVIEW_SECONDS,
  RESULT_BUDGET_MINUTES,
  checkResultBudget,
  createEffectSession,
  excerpt,
  wavBytes,
  type EffectSession,
  type RenderOptions,
  type RenderedAudio,
  type SessionDeps,
  type SourceFacts,
} from './session';
export {
  MAX_CARRIER_HZ,
  MAX_DRIVE,
  MAX_GAIN_DB,
  MIN_CARRIER_HZ,
  MIN_GAIN_DB,
  gain,
  ringMod,
  saturate,
  type GainParams,
  type RingModParams,
  type SaturateParams,
} from './shape';

const worker = createWorkerClient<EffectsWorkerApi>(
  () => new Worker(new URL('./effects.worker.ts', import.meta.url), { type: 'module' }),
);

/**
 * Runs a chain in this engine's worker and writes the WAV there. The input's
 * channels are handed over; with `returnSource` they come back in `source`.
 * Aborting the signal stops the worker (and loses what it held).
 */
export async function renderEffectsInWorker(
  audio: AudioData,
  chain: EffectChain,
  output: WavOutput,
  options: {
    returnSource: boolean;
    signal?: AbortSignal;
    onProgress?: (fraction: number) => void;
  },
): Promise<RenderedAudio & { source?: AudioData }> {
  const buffers = [...new Set(audio.channels.map((channel) => channel.buffer as ArrayBuffer))];
  const progress = options.onProgress;
  return worker.run(
    (api) =>
      api.render(
        transfer(audio, buffers),
        [...chain],
        output,
        options.returnSource,
        progress ? workerCallback(progress) : undefined,
      ),
    options.signal,
  );
}

/**
 * A session for a tool page: decodes with the browser (`decodeAudio`), renders
 * in the worker. Files longer than `maxSeconds` are refused after decoding.
 */
export function createBrowserEffectSession(maxSeconds: number) {
  return createEffectSession(
    {
      decode: async (file, signal) => {
        const expectedSeconds = await probeDuration(file);
        throwIfAborted(signal);
        return decodeAudio(file, { expectedSeconds, signal });
      },
      render: renderEffectsInWorker,
    },
    maxSeconds,
  );
}
