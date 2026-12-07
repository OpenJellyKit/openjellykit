import { synthesize } from '@/engines/tone-synth';

/**
 * A short sound to try the tool with: six falling notes at different levels
 * over quiet pink noise, so the drawing has some shape to it.
 */
export function sampleAudio(): { sampleRate: number; channels: Float32Array[] } {
  const tones = [0, 1, 2, 3, 4, 5].map((index) => ({
    waveform: 'sine' as const,
    frequency: 440 - index * 40,
    gain: 0.15 + 0.12 * (index % 3),
    start: index * 0.5,
    end: index * 0.5 + 0.45,
  }));
  return synthesize({
    sampleRate: 22_050,
    seconds: 3,
    channels: [{ tones, noise: { color: 'pink', gain: 0.05 } }],
    ramp: 0.12,
  });
}
