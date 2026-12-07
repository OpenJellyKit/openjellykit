/**
 * Audio-effects engine: filters, echo, reverb, ring modulation, saturation,
 * a limiter and rotation around the listener, as pure functions on the
 * `AudioData` of `@/engines/audio-buffer`, plus an effect chain described as
 * plain data and a runner for it. No Web Audio nodes: every effect is plain
 * arithmetic, tested in Node and identical in every browser. See README.md.
 */

export { biquadCoefficients, filter, isStable, magnitudeDb, type Biquad } from './biquad';
export { createBrowserEffectSession, renderEffectsInWorker } from './browser';
export { downmixToStereo, runChain } from './chain';
export { BLOCK, MAX_TAIL_SECONDS, type RunContext } from './core';
export { echo } from './echo';
export { limit } from './limiter';
export {
  BUTTERWORTH_Q,
  DEFAULT_LOOKAHEAD,
  DEFAULT_RELEASE,
  FILTER_TYPES,
  MAX_CARRIER_HZ,
  MAX_DECAY,
  MAX_DELAY_SECONDS,
  MAX_DRIVE,
  MAX_FEEDBACK,
  MAX_FILTER_FRACTION,
  MAX_FILTER_GAIN_DB,
  MAX_GAIN_DB,
  MAX_PERIOD,
  MAX_PRE_DELAY,
  MAX_Q,
  MIN_CARRIER_HZ,
  MIN_DECAY,
  MIN_DELAY_SECONDS,
  MIN_FILTER_HZ,
  MIN_GAIN_DB,
  MIN_PERIOD,
  MIN_Q,
  checkEcho,
  checkFilter,
  checkLimit,
  checkReverb,
  checkRotate,
  delayFrames,
  echoTailFrames,
  maxFilterFrequency,
  reverbTailFrames,
  type EchoParams,
  type FilterParams,
  type FilterType,
  type GainParams,
  type LimitParams,
  type LimitReport,
  type ReverbParams,
  type RingModParams,
  type RotateDirection,
  type RotateParams,
  type SaturateParams,
} from './params';
export {
  MAX_PITCH,
  MAX_SPEED,
  MAX_STEPS,
  MIN_SPEED,
  chainOutputShape,
  checkChain,
  type ChainReport,
  type ChainShape,
  type EffectChain,
  type EffectStep,
} from './plan';
export { seededRandom } from './random';
export { lineLengths, reverb } from './reverb';
export {
  BEHIND_CORNER_HZ,
  BEHIND_DULLING,
  BEHIND_LEVEL,
  MAX_EAR_DELAY_SECONDS,
  angleAt,
  panGains,
  rotate,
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
export { gain, ringMod, saturate } from './shape';
