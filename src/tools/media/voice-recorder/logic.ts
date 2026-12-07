import {
  audioConstraints,
  meterFraction,
  SILENCE_DB,
  type Recording,
  type StopReason,
} from '@/engines/media-capture';
import { replaceExtension } from '@/lib/files';
import { formatBytes, formatDuration, formatFixed } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** Recordings live in memory, so they are capped. Both caps stop cleanly and keep the recording. */
export const MAX_RECORDING_MS = 60 * 60_000;
export const MAX_RECORDING_BYTES = 200 * 1024 * 1024;

/**
 * Longest recording offered as WAV or MP3. Decoding needs 4 bytes per sample
 * per channel; the audio-buffer engine's budget covers about 23 minutes of
 * 48 kHz stereo, so 20 leaves room.
 */
export const WAV_MAX_MS = 20 * 60_000;
/** An MP3 is made from the same decoded samples as a WAV, so it has the same limit. */
export const MP3_MAX_MS = WAV_MAX_MS;

/**
 * The MP3 bitrate for a recording, in kbps, by how many channels it has: 128
 * is clear for one voice, and a stereo recording gets 192 so that neither
 * side is starved.
 */
export const MP3_KBPS = { mono: 128, stereo: 192 } as const;

export const FILE_STEM = code`voice`;

/** The microphone request for the chosen device and processing. */
export function microphoneRequest(options: Options, deviceId: string | undefined) {
  return {
    source: 'microphone' as const,
    constraints: { audio: audioConstraints({ deviceId, voice: options.voice }), video: false },
  };
}

export function canConvertToWav(durationMs: number): boolean {
  return durationMs > 0 && durationMs <= WAV_MAX_MS;
}

export function canConvertToMp3(durationMs: number): boolean {
  return durationMs > 0 && durationMs <= MP3_MAX_MS;
}

/** The bitrate an MP3 of this many channels is encoded at, in kbps. */
export function mp3Bitrate(channels: number): number {
  return channels >= 2 ? MP3_KBPS.stereo : MP3_KBPS.mono;
}

/** What the progress bar says while an MP3 is made: the share encoded, once encoding has begun. */
export function mp3ProgressLabel(fraction: number | null): string {
  return fraction === null ? s.decodingForMp3 : s.encodingMp3;
}

/** What to tell the person when a recording ended other than by their Stop. */
export function stopMessage(reason: StopReason): string | null {
  switch (reason) {
    case 'time-limit':
      return s.stoppedAtTime;
    case 'size-limit':
      return s.stoppedAtSize;
    case 'track-ended':
      return s.stoppedByDevice;
    default:
      return null;
  }
}

/** "0:42" for a time in milliseconds. */
export function clockText(ms: number): string {
  return formatDuration(Math.max(0, ms) / 1000);
}

/** The meter's position and its words for a level in dBFS. */
export function meterReading(db: number): { fraction: number; text: string } {
  const fraction = meterFraction(db);
  if (db <= SILENCE_DB || fraction === 0) return { fraction: 0, text: s.silent };
  return { fraction, text: s.levelText(formatFixed(db, 0)) };
}

export function describeRecording(
  recording: Pick<Recording, 'durationMs' | 'bytes' | 'extension'>,
): Readout {
  const length = clockText(recording.durationMs);
  return {
    summary: { tone: 'ok', text: s.recorded(length) },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.length, value: length },
          { label: s.size, value: formatBytes(recording.bytes) },
          { label: s.format, value: recording.extension.toUpperCase() },
        ],
      },
    ],
  };
}

/** "voice-….webm" -> "voice-….wav" */
export function wavName(name: string): string {
  return replaceExtension(name, code`wav`);
}

/** "voice-….webm" -> "voice-….mp3" */
export function mp3Name(name: string): string {
  return replaceExtension(name, code`mp3`);
}

/** What to say once a converted copy can be saved: which ones are under the arrow beside Save. */
export function convertedNote(made: { wav: boolean; mp3: boolean }): string | null {
  if (made.wav && made.mp3) return s.bothReady;
  if (made.wav) return s.wavReady;
  if (made.mp3) return s.mp3Ready;
  return null;
}
