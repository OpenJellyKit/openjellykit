import { mix, px, readableOn, rule, withAlpha } from '@/engines/css-effects';
import { code } from '@/lib/strings';
import type { Options } from './options';

/** Without the blur, a nearly clear tint makes text unreadable, so the fallback is more opaque. */
const FALLBACK_OPACITY = 0.8;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** The backdrop-filter value, or "none" when it would do nothing. */
export function filterValue(options: Options): string {
  const blur = clamp(Math.round(options.blur), 0, 40);
  const saturate = clamp(Math.round(options.saturate), 100, 200);
  const parts: string[] = [];
  if (blur > 0) parts.push(code`blur(${px(blur)})`);
  if (saturate !== 100) parts.push(code`saturate(${saturate}%)`);
  return parts.length > 0 ? parts.join(' ') : 'none';
}

/** The card's declarations, the Safari-prefixed backdrop-filter first. */
export function glassProperties(options: Options): Record<string, string> {
  const filter = filterValue(options);
  const properties: Record<string, string> = {
    background: withAlpha(options.tint, clamp(options.opacity, 0, 100) / 100),
    '-webkit-backdrop-filter': filter,
    'backdrop-filter': filter,
  };
  if (options.border) {
    properties.border = code`1px solid ${withAlpha(options.tint, clamp(options.borderOpacity, 0, 100) / 100)}`;
  }
  properties['border-radius'] = px(clamp(Math.round(options.radius), 0, 48));
  const shadow = clamp(options.shadow, 0, 50) / 100;
  if (shadow > 0) properties['box-shadow'] = code`0 8px 32px ${withAlpha('#000000', shadow)}`;
  return properties;
}

/** The background used where backdrop-filter is not drawn. */
export function fallbackBackground(options: Options): string {
  return withAlpha(options.tint, Math.max(clamp(options.opacity, 0, 100) / 100, FALLBACK_OPACITY));
}

export function buildCss(options: Options): string {
  const main = rule('.glass', glassProperties(options));
  if (filterValue(options) === 'none') return main;
  return code`${main}\n\n@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {\n  .glass {\n    background: ${fallbackBackground(options)};\n  }\n}`;
}

/** The colorful scene behind the card in the preview. */
export function backdrop(options: Options): string {
  return [
    code`radial-gradient(circle at 20% 25%, ${options.backdrop1} 0 18%, transparent 19%)`,
    code`radial-gradient(circle at 78% 70%, ${options.backdrop2} 0 22%, transparent 23%)`,
    code`radial-gradient(circle at 70% 18%, ${options.backdrop3} 0 10%, transparent 11%)`,
    code`linear-gradient(135deg, ${options.backdrop2}, ${options.backdrop1})`,
  ].join(', ');
}

/**
 * A text color for the preview card: readable on the tint laid over the middle
 * of the backdrop, which is roughly what sits behind the card.
 */
export function cardTextColor(options: Options): string {
  const behind = mix(options.backdrop2, options.backdrop1, 0.5);
  return readableOn(mix(behind, options.tint, clamp(options.opacity, 0, 100) / 100));
}
