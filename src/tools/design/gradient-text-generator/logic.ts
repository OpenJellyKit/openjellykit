import { declarations, num, parseHex, toHex } from '@/engines/css-effects';
import { code } from '@/lib/strings';
import type { Options } from './options';

export type GradientOptions = Pick<
  Options,
  'type' | 'angle' | 'shape' | 'stops' | 'color1' | 'color2' | 'color3' | 'color4' | 'hard'
>;

export const SELECTOR = '.gradient-text';

/** The chosen colors, in order, normalised to lower-case #rrggbb. */
export function stopColors(options: GradientOptions): string[] {
  const count = Math.min(4, Math.max(2, Math.round(Number(options.stops)) || 2));
  return [options.color1, options.color2, options.color3, options.color4]
    .slice(0, count)
    .map((color) => toHex(parseHex(color)));
}

const pct = (value: number) => `${num(value)}%`;

/** The color-stop list: evenly spaced blends, or one band per color when `hard` is on. */
export function stopList(options: GradientOptions): string {
  const colors = stopColors(options);
  if (options.hard) {
    const band = 100 / colors.length;
    return colors
      .map((color, index) => code`${color} ${pct(index * band)} ${pct((index + 1) * band)}`)
      .join(', ');
  }
  // A conic gradient ends where it starts; repeating the first color hides the seam.
  const sequence = options.type === 'conic' ? [...colors, colors[0] ?? '#000000'] : colors;
  const step = 100 / (sequence.length - 1);
  return sequence.map((color, index) => code`${color} ${pct(index * step)}`).join(', ');
}

function angleOf(options: GradientOptions): string {
  const angle = Number.isFinite(options.angle) ? options.angle : 0;
  return num(((angle % 360) + 360) % 360);
}

/** The gradient function, e.g. "linear-gradient(90deg, #7c3aed 0%, #db2777 100%)". */
export function gradientValue(options: GradientOptions): string {
  const stops = stopList(options);
  switch (options.type) {
    case 'radial':
      return code`radial-gradient(${options.shape === 'circle' ? 'circle' : 'ellipse'}, ${stops})`;
    case 'conic':
      return code`conic-gradient(from ${angleOf(options)}deg, ${stops})`;
    default:
      return code`linear-gradient(${angleOf(options)}deg, ${stops})`;
  }
}

/** The declarations that clip the gradient to the glyphs, in the order they are written. */
export function clipProperties(options: GradientOptions): Record<string, string> {
  return {
    'background-image': gradientValue(options),
    '-webkit-background-clip': 'text',
    'background-clip': 'text',
    color: 'transparent',
    '-webkit-text-fill-color': 'transparent',
  };
}

/**
 * The stylesheet: the fallback color for every browser, and the gradient only where clipping a
 * background to text is supported, so the text never turns invisible.
 */
export function buildCss(options: Options): string {
  const fallback = toHex(parseHex(options.fallback));
  return [
    code`${SELECTOR} {\n  color: ${fallback};\n}`,
    code`@supports (-webkit-background-clip: text) or (background-clip: text) {\n  ${SELECTOR} {\n${declarations(clipProperties(options), '    ')}\n  }\n}`,
  ].join('\n\n');
}
