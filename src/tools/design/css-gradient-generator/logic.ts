import { code } from '@/lib/strings';
import { s } from './strings';

export type GradientType = 'linear' | 'radial' | 'conic';
export type GradientSpace = 'srgb' | 'oklch' | 'hsl';

export type GradientOptions = {
  type: GradientType;
  /** Degrees. Direction for linear, starting angle for conic. */
  angle: number;
  shape: 'circle' | 'ellipse';
  start: string;
  end: string;
  useMiddle: boolean;
  middle: string;
  /** Position of the middle color, in percent. */
  middleAt: number;
  space: GradientSpace;
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function stops(options: GradientOptions): string {
  const list = [`${options.start} 0%`];
  if (options.useMiddle)
    list.push(`${options.middle} ${Math.round(clamp(options.middleAt, 0, 100))}%`);
  list.push(`${options.end} 100%`);
  return list.join(', ');
}

/** The gradient function, e.g. `linear-gradient(135deg in oklch, #0b7c78 0%, #7c3aed 100%)`. */
export function buildGradient(
  options: GradientOptions,
  space: GradientSpace = options.space,
): string {
  const interpolation = space === 'srgb' ? '' : code` in ${space}`;
  const angle = Math.round((((options.angle % 360) + 360) % 360) * 10) / 10;
  switch (options.type) {
    case 'linear':
      return code`linear-gradient(${angle}deg${interpolation}, ${stops(options)})`;
    case 'radial':
      return code`radial-gradient(${options.shape} at center${interpolation}, ${stops(options)})`;
    case 'conic':
      return code`conic-gradient(from ${angle}deg at center${interpolation}, ${stops(options)})`;
  }
}

/** A complete declaration block: a fallback first when a color space is used. */
export function buildCss(options: GradientOptions): string {
  const main = code`background: ${buildGradient(options)};`;
  if (options.space === 'srgb') return main;
  return code`background: ${buildGradient(options, 'srgb')};\n${main}`;
}

export function describeGradient(options: GradientOptions): string {
  const colors = options.useMiddle
    ? s.and(options.start, options.middle, options.end)
    : s.fromTo(options.start, options.end);
  return s.gradient(options.type[0]?.toUpperCase(), options.type.slice(1), colors);
}
