import { captureFileName, videoConstraints, type Facing } from '@/engines/media-capture';
import { withSuffix } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Options } from './options';

/** Photos are kept in memory until downloaded, so only this many at once. */
export const MAX_PHOTOS = 20;

export const FILE_STEM = code`photo`;

/** The camera request for the chosen resolution and device, or facing direction on a phone. */
export function cameraRequest(
  options: Pick<Options, 'resolution'>,
  deviceId: string | undefined,
  facing: Facing,
) {
  return {
    source: 'camera' as const,
    constraints: {
      video: videoConstraints({ resolution: options.resolution, deviceId, facing }),
      audio: false,
    },
  };
}

/** The image type, extension and encoder quality (0 to 1) for the chosen format. */
export function photoEncoding(options: Pick<Options, 'format' | 'quality'>): {
  type: string;
  extension: string;
  quality: number | undefined;
} {
  if (options.format === 'png')
    return { type: 'image/png', extension: code`png`, quality: undefined };
  const quality = Math.min(100, Math.max(1, Math.round(options.quality))) / 100;
  return { type: 'image/jpeg', extension: code`jpg`, quality };
}

/** The seconds to count down from, as whole numbers: "3" -> [3, 2, 1]. */
export function countdownSteps(countdown: string): number[] {
  const seconds = Number.parseInt(countdown, 10);
  if (!Number.isFinite(seconds) || seconds <= 0) return [];
  return Array.from({ length: Math.min(seconds, 60) }, (_, i) => Math.min(seconds, 60) - i);
}

/**
 * A dated name for a new photo that no photo already kept has: two photos in
 * the same second get "-2", "-3".
 */
export function photoName(at: Date, extension: string, taken: readonly string[]): string {
  const base = captureFileName(FILE_STEM, extension, at);
  const used = new Set(taken.map((name) => name.toLowerCase()));
  if (!used.has(base.toLowerCase())) return base;
  for (let n = 2; ; n += 1) {
    const candidate = withSuffix(base, code`-${n}`);
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
}

/** The other camera on a phone. */
export function otherFacing(facing: Facing): Facing {
  return facing === 'user' ? 'environment' : 'user';
}
