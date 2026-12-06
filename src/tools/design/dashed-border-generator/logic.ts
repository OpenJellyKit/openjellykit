import { num, svgDataUri } from '@/engines/svg-shape';
import { code } from '@/lib/strings';
import type { Options } from './options';

/** The value forced into range; something that is not a number becomes the fallback. */
function bounded(value: number, min: number, max: number, fallback: number): number {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

export type Border = {
  width: number;
  dash: number;
  gap: number;
  radius: number;
  duration: number;
};

export function borderOf(options: Options): Border {
  return {
    width: bounded(options.width, 1, 24, 3),
    dash: bounded(options.dash, 0, 120, 14),
    gap: bounded(options.gap, 0, 120, 8),
    radius: bounded(options.radius, 0, 120, 12),
    duration: bounded(options.duration, 0.1, 10, 1),
  };
}

/**
 * The stroke's dash pattern. The rectangle fills the element, so its stroke is
 * centred on the element's edge and the outer half is cut off: the stroke is
 * drawn twice as wide as the visible line. Round and square ends reach past each
 * dash by half the stroke at both ends, so that much is taken off the dash and
 * given to the gap, keeping the visible dash and the repeat as set.
 */
export function dashPattern(options: Options): { dash: number; gap: number; period: number } {
  const { width, dash, gap } = borderOf(options);
  const period = dash + gap;
  const reach = options.cap === 'butt' ? 0 : width * 2;
  const drawn = Math.max(0, dash - reach);
  return { dash: drawn, gap: period - drawn, period };
}

/** True when the pattern has no gaps, so the line is drawn solid. */
export function isSolid(options: Options): boolean {
  return dashPattern(options).gap === 0;
}

/** Flat ends on zero-length dashes draw nothing at all. */
export function isInvisible(options: Options): boolean {
  return options.cap === 'butt' && dashPattern(options).dash === 0 && !isSolid(options);
}

function borderSvg(options: Options, animated: boolean): string {
  const { width, radius, duration } = borderOf(options);
  const { dash, gap, period } = dashPattern(options);
  const dasharray = isSolid(options) ? 'none' : `${num(dash)} ${num(gap)}`;
  const attributes = [
    code`width="100%" height="100%" fill="none"`,
    code`rx="${num(radius)}" ry="${num(radius)}"`,
    code`stroke="${options.color}" stroke-width="${num(width * 2)}"`,
    code`stroke-dasharray="${dasharray}" stroke-linecap="${options.cap}"`,
  ].join(' ');
  const rect = `<rect ${attributes}`;
  const svg = code`<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">`;
  if (!animated || isSolid(options)) return `${svg}${rect}/></svg>`;
  // Moving the offset by one whole repeat brings the pattern back where it began, so the loop is seamless.
  const to = options.reverse ? period : -period;
  const animate = code`<animate attributeName="stroke-dashoffset" values="0;${num(to)}" dur="${num(duration)}s" repeatCount="indefinite"/>`;
  return `${svg}${rect}>${animate}</rect></svg>`;
}

/** The SVG drawn behind the element, as a file. It fills whatever box it is given. */
export function borderSvgFile(options: Options): string {
  return borderSvg(options, options.animate);
}

/** The background-image value, for the preview and the CSS. */
export function backgroundImage(options: Options, animated = options.animate): string {
  return code`url("${svgDataUri(borderSvg(options, animated))}")`;
}

export function borderCss(options: Options): string {
  const { radius } = borderOf(options);
  const lines = [
    '.dashed-border {',
    code`  border-radius: ${num(radius)}px;`,
    code`  background-image: ${backgroundImage(options)};`,
    '}',
  ];
  if (options.animate && !isSolid(options)) {
    lines.push(
      '',
      '@media (prefers-reduced-motion: reduce) {',
      '  .dashed-border {',
      code`    background-image: ${backgroundImage(options, false)};`,
      '  }',
      '}',
    );
  }
  return lines.join('\n');
}

export function previewBox(options: Options): { width: number; height: number } {
  return {
    width: Math.round(bounded(options.boxWidth, 40, 1200, 320)),
    height: Math.round(bounded(options.boxHeight, 40, 800, 200)),
  };
}
