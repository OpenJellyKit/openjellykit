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
 * Longest recording offered as WAV. Decoding needs 4 bytes per sample per
 * channel; the audio-buffer engine's budget covers about 23 minutes of 48 kHz
 * stereo, so 20 leaves room.
 */
export const WAV_MAX_MS = 20 * 60_000;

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
