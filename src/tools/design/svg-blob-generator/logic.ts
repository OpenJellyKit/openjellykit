import { seededRandom } from '@/engines/css-effects';
import { smoothPath, type Point } from '@/engines/svg-shape';
import { code } from '@/lib/strings';
import type { Options } from './options';

/** The value forced into range; something that is not a number becomes the fallback. */
function bounded(value: number, min: number, max: number, fallback: number): number {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

export type BlobSettings = {
  seed: number;
  points: number;
  randomness: number;
  tension: number;
  size: number;
  strokeWidth: number;
};

export function settingsOf(options: Options): BlobSettings {
  return {
    seed: Math.round(bounded(options.seed, 1, 999_999, 1)),
    points: Math.round(bounded(options.points, 3, 16, 6)),
    randomness: bounded(options.randomness, 0, 100, 40) / 100,
    tension: bounded(options.smoothness, 0, 100, 100) / 100,
    size: Math.round(bounded(options.size, 64, 2048, 480)),
    strokeWidth: options.style === 'outline' ? bounded(options.strokeWidth, 1, 40, 6) : 0,
  };
}

/**
 * The outline's points, clockwise from the top. Each sits on its own spoke,
 * nudged around the circle and pulled towards the middle by a repeatable
 * random amount. The outer radius leaves room for the curve's bulge and the
 * line width, so nothing is cut off at the edge.
 */
export function blobPoints(options: Options): Point[] {
  const { seed, points, randomness, size, strokeWidth } = settingsOf(options);
  const random = seededRandom(seed);
  const centre = size / 2;
  const outer = (size - strokeWidth) / 2 / 1.12;
  const step = (Math.PI * 2) / points;
  return Array.from({ length: points }, (_, i) => {
    const angle = -Math.PI / 2 + i * step + (random() - 0.5) * step * 0.5 * randomness;
    const radius = outer * (1 - randomness * 0.55 * random());
    return { x: centre + radius * Math.cos(angle), y: centre + radius * Math.sin(angle) };
  });
}

export function blobPath(options: Options): string {
  const { tension } = settingsOf(options);
  return smoothPath(blobPoints(options), { closed: true, tension, digits: 1 });
}

export function blobSvg(options: Options): string {
  const { size, strokeWidth } = settingsOf(options);
  const d = blobPath(options);
  const lines = [
    code`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">`,
  ];
  if (options.style === 'gradient') {
    lines.push(
      '  <defs>',
      code`    <linearGradient id="blob-gradient" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${size}" y2="${size}">`,
      code`      <stop offset="0" stop-color="${options.color}"/>`,
      code`      <stop offset="1" stop-color="${options.color2}"/>`,
      '    </linearGradient>',
      '  </defs>',
      code`  <path fill="url(#blob-gradient)" d="${d}"/>`,
    );
  } else if (options.style === 'outline') {
    lines.push(
      code`  <path fill="none" stroke="${options.color}" stroke-width="${strokeWidth}" stroke-linejoin="round" d="${d}"/>`,
    );
  } else {
    lines.push(code`  <path fill="${options.color}" d="${d}"/>`);
  }
  lines.push('</svg>');
  return lines.join('\n');
}
