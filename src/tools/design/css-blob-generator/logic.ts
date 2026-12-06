import { px, rule, seededRandom } from '@/engines/css-effects';
import { code } from '@/lib/strings';
import type { Options } from './options';

const MAX_WOBBLE = 45;
const MAX_SEED = 999_999;

/**
 * Eight border-radius percentages, in CSS order: four horizontal radii, then
 * four vertical. The two radii that share a side always add up to 100%, so the
 * curves meet exactly and the shape fills its box edge to edge.
 */
export function blobRadii(seed: number, wobble: number): number[] {
  const reach = Math.min(MAX_WOBBLE, Math.max(0, wobble));
  const next = seededRandom(seed);
  const split = () => Math.round(50 + (next() * 2 - 1) * reach);
  const top = split();
  const right = split();
  const bottom = split();
  const left = split();
  return [top, 100 - top, 100 - bottom, bottom, left, right, 100 - right, 100 - left];
}

export function radiusText(radii: readonly number[]): string {
  const percent = radii.map((value) => `${value}%`);
  return code`${percent.slice(0, 4).join(' ')} / ${percent.slice(4).join(' ')}`;
}

const seedOf = (options: Options) => Math.min(MAX_SEED, Math.max(1, Math.round(options.seed) || 1));

/** The border-radius value of the chosen shape. */
export function radiusValue(options: Options): string {
  return radiusText(blobRadii(seedOf(options), options.wobble));
}

/** The three shapes an animated blob loops through: the chosen one and the next two seeds. */
export function morphFrames(options: Options): string[] {
  const seed = seedOf(options);
  return [0, 1, 2].map((offset) => radiusText(blobRadii(seed + offset, options.wobble)));
}

export function background(options: Options): string {
  return options.gradient
    ? code`linear-gradient(135deg, ${options.color}, ${options.color2})`
    : options.color;
}

const durationOf = (options: Options) => Math.min(30, Math.max(2, Math.round(options.duration)));

export function buildCss(options: Options): string {
  const size = px(Math.max(1, Math.round(options.size)));
  const blob: Record<string, string> = {
    width: size,
    height: size,
    background: background(options),
    'border-radius': radiusValue(options),
  };
  if (!options.animate) return rule('.blob', blob);

  const [first, second, third] = morphFrames(options);
  blob.animation = code`blob-morph ${durationOf(options)}s ease-in-out infinite`;
  return [
    rule('.blob', blob),
    code`@keyframes blob-morph {\n  0%,\n  100% {\n    border-radius: ${first};\n  }\n  33% {\n    border-radius: ${second};\n  }\n  66% {\n    border-radius: ${third};\n  }\n}`,
    code`@media (prefers-reduced-motion: reduce) {\n  .blob {\n    animation: none;\n  }\n}`,
  ].join('\n\n');
}

/** Keyframes and timing for the preview, through the Web Animations API. */
export function previewAnimation(options: Options): {
  keyframes: { borderRadius: string; offset: number }[];
  duration: number;
} {
  const [first = '', second = '', third = ''] = morphFrames(options);
  return {
    keyframes: [
      { borderRadius: first, offset: 0 },
      { borderRadius: second, offset: 0.33 },
      { borderRadius: third, offset: 0.66 },
      { borderRadius: first, offset: 1 },
    ],
    duration: durationOf(options) * 1000,
  };
}
