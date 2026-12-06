import {
  audioConstraints,
  meterFraction,
  SILENCE_DB,
  videoConstraints,
  type OpenRequest,
} from '@/engines/media-capture';
import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout, ReadoutRow } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

/** The microphone request: call processing on or off, the chosen device or the default. */
export function microphoneRequest(
  options: Pick<Options, 'processing'>,
  deviceId: string | undefined,
): OpenRequest {
  return {
    source: 'microphone',
    constraints: {
      audio: audioConstraints({ deviceId, voice: options.processing }),
      video: false,
    },
  };
}

/** The camera request at the size asked for, the chosen device or the default. */
export function cameraRequest(
  options: Pick<Options, 'resolution'>,
  deviceId: string | undefined,
): OpenRequest {
  return {
    source: 'camera',
    constraints: {
      video: videoConstraints({ resolution: options.resolution, deviceId }),
      audio: false,
    },
  };
}

export type Speaker = { id: string; label: string; named: boolean };

type DeviceInfoLike = { deviceId: string; kind: string; label: string };

/**
 * The audio outputs a browser lists. Some list none to pages at all (they
 * are then simply absent); before permission, names are hidden and are
 * numbered instead.
 */
export function sortSpeakers(infos: readonly DeviceInfoLike[]): Speaker[] {
  const speakers: Speaker[] = [];
  const seen = new Set<string>();
  for (const info of infos) {
    if (info.kind !== 'audiooutput' || !info.deviceId || seen.has(info.deviceId)) continue;
    seen.add(info.deviceId);
    const label = info.label.trim();
    speakers.push({
      id: info.deviceId,
      label: label || s.unnamedSpeaker(speakers.length + 1),
      named: label.length > 0,
    });
  }
  return speakers;
}

/** The meter's position and its words for a level in dBFS. */
export function meterReading(db: number): { fraction: number; text: string } {
  const fraction = meterFraction(db);
  if (db <= SILENCE_DB || fraction === 0) return { fraction: 0, text: s.silent };
  return { fraction, text: s.levelText(formatFixed(db, 0)) };
}

/** What a track's getSettings() may hold; every field is optional, as browsers differ. */
export type TrackSettings = {
  sampleRate?: number;
  channelCount?: number;
  /** Newer browsers may name a mode ("all", "remote-only") instead of true. */
  echoCancellation?: boolean | string;
  noiseSuppression?: boolean;
  autoGainControl?: boolean;
  latency?: number;
  width?: number;
  height?: number;
  frameRate?: number;
  facingMode?: string;
};

type Range = { max?: number };

/** What a track's getCapabilities() may hold, where the browser has it. */
export type TrackCapabilities = { width?: Range; height?: Range; frameRate?: Range };

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

function onOff(value: boolean | string | undefined): string {
  if (value === undefined) return s.notReported;
  return value === true || (typeof value === 'string' && value !== '') ? s.on : s.off;
}

function channelsText(count: number | undefined): string {
  if (!isNumber(count)) return s.notReported;
  if (count === 1) return s.mono;
  if (count === 2) return s.stereo;
  return s.channelCount(count);
}

/** The microphone as the browser delivered it, from the track's settings. */
export function describeMicrophone(label: string, settings: TrackSettings): Readout {
  const rows: ReadoutRow[] = [
    { label: s.device, value: label || s.notReported },
    {
      label: s.sampleRate,
      value: isNumber(settings.sampleRate)
        ? s.hertz(formatNumber(settings.sampleRate, 0))
        : s.notReported,
    },
    { label: s.channels, value: channelsText(settings.channelCount) },
    { label: s.echoCancellation, value: onOff(settings.echoCancellation) },
    { label: s.noiseSuppression, value: onOff(settings.noiseSuppression) },
    { label: s.autoGain, value: onOff(settings.autoGainControl) },
    {
      label: s.latency,
      value: isNumber(settings.latency)
        ? s.milliseconds(formatNumber(settings.latency * 1000, 1))
        : s.notReported,
    },
  ];
  return { sections: [{ kind: 'rows', title: s.deliveredHeading, rows }] };
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y) [x, y] = [y, x % y];
  return x;
}

/** "16:9" for 1280 × 720; null when either side is missing. */
export function aspectRatio(width: number, height: number): string | null {
  if (!isNumber(width) || !isNumber(height)) return null;
  const divisor = gcd(width, height) || 1;
  return s.ratio(Math.round(width) / divisor, Math.round(height) / divisor);
}

function facingText(facing: string | undefined): string {
  if (!facing) return s.notReported;
  if (facing === 'user') return s.facingUser;
  if (facing === 'environment') return s.facingEnvironment;
  return s.facingOther(facing);
}

/**
 * The camera as the browser delivered it. `frame` is the size of the frames
 * actually arriving (the video element's own size), which is the truth when
 * it differs from what the settings claim.
 */
export function describeCamera(
  label: string,
  settings: TrackSettings,
  frame: { width: number; height: number } | null,
  capabilities: TrackCapabilities | null,
): Readout {
  const width = frame?.width || settings.width || 0;
  const height = frame?.height || settings.height || 0;
  const size = isNumber(width) && isNumber(height) ? s.size(width, height) : s.notReported;
  const maxWidth = capabilities?.width?.max;
  const maxHeight = capabilities?.height?.max;
  const maxRate = capabilities?.frameRate?.max;
  const maximum =
    isNumber(maxWidth) && isNumber(maxHeight)
      ? isNumber(maxRate)
        ? s.maximumValue(s.size(maxWidth, maxHeight), s.fps(formatNumber(maxRate, 0)))
        : s.size(maxWidth, maxHeight)
      : s.notListedByBrowser;
  const rows: ReadoutRow[] = [
    { label: s.device, value: label || s.notReported },
    { label: s.frameSize, value: size },
    { label: s.aspect, value: aspectRatio(width, height) ?? s.notReported },
    {
      label: s.frameRate,
      value: isNumber(settings.frameRate)
        ? s.fps(formatNumber(settings.frameRate, 2))
        : s.notReported,
    },
    { label: s.facing, value: facingText(settings.facingMode) },
    { label: s.maximum, value: maximum },
  ];
  return { sections: [{ kind: 'rows', title: s.deliveredHeading, rows }] };
}

/**
 * The two notes of the test sound, as frequency and start and stop times in
 * seconds from now: C5 then E5, each faded in and out so it does not click.
 */
export const TEST_SOUND = [
  { frequency: 523.25, start: 0, stop: 0.45 },
  { frequency: 659.26, start: 0.5, stop: 1.1 },
] as const;
