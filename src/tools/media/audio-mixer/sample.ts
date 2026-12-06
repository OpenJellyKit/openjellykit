import type { AudioData } from '@/engines/audio-buffer';
import { DEFAULT_SETTINGS, type TrackSettings } from './logic';

/** A sustained three-note chord, 6 s of stereo at 44.1 kHz, slightly wider on the right. */
function pad(): AudioData {
  const rate = 44_100;
  const frames = rate * 6;
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  const notes = [220, 277.18, 329.63];
  for (let index = 0; index < frames; index += 1) {
    const t = index / rate;
    let l = 0;
    let r = 0;
    for (const hz of notes) {
      l += Math.sin(2 * Math.PI * hz * t);
      r += Math.sin(2 * Math.PI * hz * 1.003 * t);
    }
    left[index] = l * 0.22;
    right[index] = r * 0.22;
  }
  return { sampleRate: rate, channels: [left, right] };
}

/** A bell-like note struck every half second, 4 s of mono at 48 kHz. */
function chime(): AudioData {
  const rate = 48_000;
  const frames = rate * 4;
  const out = new Float32Array(frames);
  const notes = [880, 1046.5, 1318.5, 1046.5];
  for (let index = 0; index < frames; index += 1) {
    const t = index / rate;
    const strike = Math.floor(t / 0.5);
    const since = t - strike * 0.5;
    const hz = notes[strike % notes.length] ?? 880;
    out[index] = Math.sin(2 * Math.PI * hz * since) * Math.exp(-since * 6) * 0.6;
  }
  return { sampleRate: rate, channels: [out] };
}

export type SampleTrack = { audio: AudioData; settings: TrackSettings };

/** Two tracks at different rates and channel counts, the second entering a second in. */
export function sampleTracks(): [SampleTrack, SampleTrack] {
  return [
    { audio: pad(), settings: { ...DEFAULT_SETTINGS, fadeIn: 1, fadeOut: 2, gainDb: -3 } },
    { audio: chime(), settings: { ...DEFAULT_SETTINGS, offset: 1, fadeOut: 0.5 } },
  ];
}
