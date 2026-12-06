import {
  audioConstraints,
  type OpenRequest,
  type Recording,
  type StopReason,
} from '@/engines/media-capture';
import { formatBytes, formatDuration } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** Recordings live in memory, so they are capped. Either cap stops cleanly and keeps the recording. */
export const MAX_RECORDING_MS = 60 * 60_000;
export const MAX_RECORDING_BYTES = 1024 * 1024 * 1024;

export const FILE_STEM = code`screen`;

/** What to ask getDisplayMedia for. `withAudio: false` is the retry for browsers that refuse audio. */
export function displayRequest(
  options: Pick<Options, 'systemAudio'>,
  withAudio = true,
): OpenRequest {
  return {
    source: 'screen',
    options: { video: { frameRate: { ideal: 30 } }, audio: withAudio && options.systemAudio },
  };
}

/**
 * Whether a refused screen request is worth one more try without audio: some
 * browsers reject the audio request itself rather than ignoring it. A refusal
 * by the person (NotAllowedError) is not retried.
 */
export function shouldRetryWithoutAudio(error: unknown, askedForAudio: boolean): boolean {
  if (!askedForAudio) return false;
  const cause = error instanceof Error && error.cause !== undefined ? error.cause : error;
  const name =
    cause && typeof cause === 'object' && 'name' in cause
      ? String((cause as { name: unknown }).name)
      : '';
  return name === 'TypeError' || name === 'NotSupportedError' || name === 'OverconstrainedError';
}

export function microphoneRequest(): OpenRequest {
  return {
    source: 'microphone',
    constraints: { audio: audioConstraints({ voice: true }), video: false },
  };
}

/** What was shared, in words, from the track's `displaySurface` setting. */
export function surfaceText(displaySurface: string | undefined): string {
  switch (displaySurface) {
    case 'monitor':
      return s.surfaceMonitor;
    case 'window':
      return s.surfaceWindow;
    case 'browser':
      return s.surfaceTab;
    default:
      return s.surfaceUnknown;
  }
}

export function soundText(screenSound: boolean, microphone: boolean): string {
  if (screenSound && microphone) return s.soundBoth;
  if (screenSound) return s.soundScreen;
  if (microphone) return s.soundMicrophone;
  return s.soundNone;
}

/** What to tell the person when a recording ended other than by their Stop. */
export function stopMessage(reason: StopReason): string | null {
  switch (reason) {
    case 'time-limit':
      return s.stoppedAtTime;
    case 'size-limit':
      return s.stoppedAtSize;
    case 'track-ended':
      return s.stoppedBySharing;
    default:
      return null;
  }
}

/** "0:42" for a time in milliseconds. */
export function clockText(ms: number): string {
  return formatDuration(Math.max(0, ms) / 1000);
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
