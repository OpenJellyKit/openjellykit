import {
  audioConstraints,
  videoConstraints,
  type OpenRequest,
  type Recording,
  type StopReason,
} from '@/engines/media-capture';
import { formatBytes, formatDuration } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/**
 * Recordings live in memory (an iPhone tab has little), so they are capped.
 * Either cap stops cleanly and keeps the recording.
 */
export const MAX_RECORDING_MS = 30 * 60_000;
export const MAX_RECORDING_BYTES = 500 * 1024 * 1024;

export const FILE_STEM = code`webcam`;

/** The camera request, with the microphone when sound is on. */
export function cameraRequest(
  options: Pick<Options, 'resolution' | 'sound'>,
  cameraId: string | undefined,
  microphoneId: string | undefined,
): OpenRequest {
  const video = videoConstraints({
    resolution: options.resolution,
    deviceId: cameraId,
    facing: cameraId ? undefined : 'user',
  });
  if (!options.sound) return { source: 'camera', constraints: { video, audio: false } };
  return {
    source: 'camera-and-microphone',
    constraints: { video, audio: audioConstraints({ deviceId: microphoneId, voice: true }) },
  };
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
