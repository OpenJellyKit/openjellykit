/**
 * Audio-buffer engine: decodes audio with the Web Audio API, processes it as
 * plain Float32Array channels, and writes WAV. No FFmpeg. See README.md.
 *
 * The processing functions are pure and synchronous; `processAudioFile` is the
 * one-call path for tools: decode on the main thread (the browser's decoder is
 * not available in workers), then process and encode in a worker.
 */

export {
  joinAudioFiles,
  joinInWorker,
  processAudioFile,
  renderInWorker,
  type JoinContext,
  type ProcessContext,
  type ProcessStage,
} from './browser';
export { BUDGET_MINUTES, MAX_DECODED_BYTES, checkBudget, checkDuration } from './budget';
export { FALLBACK_RATE, decodeAudio, probeDuration, type DecodeOptions } from './decode';
export {
  MAX_RATE,
  MAX_SPEED,
  MIN_RATE,
  MIN_SPEED,
  applyGain,
  changeSpeed,
  concat,
  countClipped,
  dbToGain,
  downmixToStereo,
  durationOf,
  extractChannel,
  fade,
  frameCount,
  gainToDb,
  normalize,
  peak,
  remixChannels,
  resample,
  reverse,
  rms,
  swapChannels,
  toMono,
  toStereo,
  trim,
  type AudioData,
  type ChannelMode,
  type FadeCurve,
  type FadeOptions,
} from './dsp';
export { MAX_TRANSITION_SECONDS, joinClips, type Transition } from './join';
export {
  MAX_SILENCE_SECONDS,
  MIN_SILENCE_DB,
  findSilence,
  removeSilence,
  silenceCuts,
  type FrameRange,
  type SilenceOptions,
  type SilenceResult,
  type SilenceScope,
} from './silence';
export {
  MAX_PITCH_SEMITONES,
  MAX_TEMPO,
  MIN_TEMPO,
  pitchShift,
  semitonesToRatio,
  timeStretch,
} from './stretch';
export {
  applyOps,
  render,
  renderJoin,
  type AudioOp,
  type RenderReport,
  type RenderResult,
  type WavOutput,
} from './pipeline';
export { sniffSampleRate } from './sniff';
export { formatTimecode, parseTimecode } from './timecode';
export { createWavWriter, decodeWav, encodeWav, type WavBitDepth, type WavWriter } from './wav';
