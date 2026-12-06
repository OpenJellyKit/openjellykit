import { createWavWriter, type WavBitDepth } from '@/engines/audio-buffer';
import { createSynth, type SynthSpec } from './synth';

const CHUNK_FRAMES = 1 << 15;

/**
 * Renders a spec straight into a WAV, a piece at a time, so that only the
 * file itself is held in memory, never the whole sound as 32-bit samples.
 */
export function synthToWav(spec: SynthSpec, { bitDepth }: { bitDepth: WavBitDepth }): Uint8Array {
  const synth = createSynth(spec);
  const writer = createWavWriter(spec.channels.length, synth.frames, spec.sampleRate, {
    bitDepth,
  });
  while (synth.position < synth.frames) writer.write(synth.next(CHUNK_FRAMES));
  return writer.bytes;
}
