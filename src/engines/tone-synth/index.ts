/**
 * Tone-synth engine: makes test tones, glides, binaural pairs, keypad tones
 * and noise from plain maths, plays them through Web Audio and writes them as
 * WAV. See README.md.
 */
import type { WavBitDepth } from '@/engines/audio-buffer';
import { createWorkerClient } from '@/lib/worker';
import type { SynthWorkerApi } from './render.worker';
import { checkSpec, type SynthSpec } from './synth';

export {
  MIN_AUDIO_RATE,
  STALL_MS,
  contextClock,
  createAudioClock,
  type AudioClock,
  type ClockReaders,
} from './clock';
export { probeOutput, type OutputFacts } from './output';
export { playSynth, type Playback } from './play';
export {
  DEFAULT_RAMP,
  MAX_CHANNELS,
  MAX_SECONDS,
  MAX_SYNTH_RATE,
  MAX_TONES,
  MIN_FREQUENCY,
  MIN_SYNTH_RATE,
  checkSpec,
  createSynth,
  cyclesAt,
  framesOf,
  frequencyAt,
  synthesize,
  waveSample,
  type ChannelSpec,
  type NoiseColor,
  type NoiseSpec,
  type SweepCurve,
  type Synth,
  type SynthSpec,
  type ToneSpec,
  type Waveform,
} from './synth';
export { synthToWav } from './wav';

const worker = createWorkerClient<SynthWorkerApi>(
  () => new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module' }),
);

/**
 * Renders a spec to a WAV in a worker. The spec is checked here first, so a
 * mistake is reported with its full message. Aborting stops the worker.
 */
export async function renderWav(
  spec: SynthSpec,
  bitDepth: WavBitDepth,
  signal?: AbortSignal,
): Promise<Blob> {
  checkSpec(spec);
  const bytes = await worker.run((api) => api.wav(spec, bitDepth), signal);
  return new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'audio/wav' });
}
