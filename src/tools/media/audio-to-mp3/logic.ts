import {
  checkBudget,
  downmixToStereo,
  frameCount,
  resample,
  toMono,
  toStereo,
  type AudioData,
} from '@/engines/audio-buffer';
import { baseName } from '@/lib/files';
import { code } from '@/lib/strings';
import { mp3SampleRate } from '@/lib/vendor/mp3-format';
import type { Options } from './options';

export type Mp3Plan = {
  /** Requested target sample rate in Hz, or undefined to keep original (mapped by LAME). */
  sampleRate?: number;
  channels: Options['channels'];
} & ({ bitrateKbps: number; quality?: undefined } | { quality: number; bitrateKbps?: undefined });

/** Turns UI field values into pure MP3 encode settings. */
export function planMp3(options: Options): Mp3Plan {
  const sampleRate = options.sampleRate === 'original' ? undefined : Number(options.sampleRate);
  if (options.mode === 'vbr') {
    return {
      sampleRate,
      channels: options.channels,
      quality: Number(options.quality),
    };
  }
  return {
    sampleRate,
    channels: options.channels,
    bitrateKbps: Number(options.bitrate),
  };
}

/**
 * Prepares decoded audio for LAME: mixes to 1 or 2 channels (cleanly downmixing surround
 * layouts to stereo), and resamples when an explicit output sample rate was chosen and the
 * decoded audio is at a different rate (e.g. an uncompressed WAV).
 */
export function prepareAudio(audio: AudioData, plan: Mp3Plan): AudioData {
  const limited = audio.channels.length > 2 ? downmixToStereo(audio) : audio;
  let mixed: AudioData;
  if (plan.channels === 'mono') {
    mixed = limited.channels.length === 1 ? limited : toMono(limited);
  } else if (plan.channels === 'stereo') {
    mixed = limited.channels.length === 2 ? limited : toStereo(limited);
  } else {
    mixed = limited;
  }

  if (plan.sampleRate !== undefined && mixed.sampleRate !== plan.sampleRate) {
    const outFrames = Math.ceil((frameCount(mixed) * plan.sampleRate) / mixed.sampleRate);
    checkBudget(outFrames * mixed.channels.length);
    return resample(mixed, plan.sampleRate);
  }
  return mixed;
}

/** The sample rate the output MP3 stream will carry, given decoded audio and plan. */
export function outputSampleRate(decodedRate: number, plan: Mp3Plan): number {
  return mp3SampleRate(plan.sampleRate ?? decodedRate);
}

/**
 * "song.wav" -> "song.mp3". A file that already ends in .mp3 gets a suffix so
 * the re-encoded copy is not mistaken for the original.
 */
export function outputName(name: string): string {
  const base = baseName(name) || code`audio`;
  return /\.mp3$/i.test(name) ? code`${base}-converted.mp3` : code`${base}.mp3`;
}
