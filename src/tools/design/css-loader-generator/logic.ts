import { num, parseHex, px, rule, toHex } from '@/engines/css-effects';
import { code } from '@/lib/strings';
import type { Options } from './options';

export type LoaderStyle = Options['style'];

/** The class the copied CSS uses. The preview passes its own so it cannot meet the page's. */
export const CLASS_NAME = 'loader';
const CLASS = /^[a-z][a-z0-9-]*$/;

/** Child elements each style needs: one per dot or bar, none for the others. */
export function childCount(style: LoaderStyle): number {
  return style === 'dots' ? 3 : style === 'bars' ? 4 : 0;
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
const seconds = (value: number) => code`${num(value, 3)}s`;

type Sizes = { size: number; thick: number; cycle: number; color: string; track: string };

function sizes(options: Options): Sizes {
  return {
    size: Math.round(clamp(options.size, 16, 160)),
    thick: Math.round(clamp(options.thickness, 1, 24)),
    cycle: clamp(options.speed, 0.3, 3),
    color: toHex(parseHex(options.color)),
    track: toHex(parseHex(options.track)),
  };
}

function rules(style: LoaderStyle, cls: string, z: Sizes): string[] {
  const root = `.${cls}`;
  const child = code`${root} > span`;
  const spin = `${cls}-spin`;
  switch (style) {
    case 'ring':
    case 'dual-ring': {
      // A ring thicker than half its size would have no hole and nothing to see turning.
      const thick = Math.min(z.thick, Math.floor(z.size / 2) - 1);
      const dual = style === 'dual-ring';
      return [
        rule(root, {
          'box-sizing': 'border-box',
          display: 'inline-block',
          width: px(z.size),
          height: px(z.size),
          border: code`${px(thick)} solid ${dual ? 'transparent' : z.track}`,
          'border-top-color': z.color,
          ...(dual ? { 'border-bottom-color': z.color } : {}),
          'border-radius': '50%',
          animation: code`${spin} ${seconds(z.cycle)} linear infinite`,
        }),
        code`@keyframes ${spin} {\n  to {\n    transform: rotate(360deg);\n  }\n}`,
      ];
    }
    case 'dots': {
      const dot = Math.max(4, Math.round(z.size / 4));
      return [
        rule(root, {
          display: 'inline-flex',
          'align-items': 'center',
          gap: px(Math.max(2, Math.round(z.size / 8))),
          height: px(z.size),
        }),
        rule(child, {
          width: px(dot),
          height: px(dot),
          'border-radius': '50%',
          background: z.color,
          animation: code`${cls}-bounce ${seconds(z.cycle)} ease-in-out infinite both`,
        }),
        rule(`${child}:nth-child(2)`, { 'animation-delay': seconds(z.cycle * 0.16) }),
        rule(`${child}:nth-child(3)`, { 'animation-delay': seconds(z.cycle * 0.32) }),
        code`@keyframes ${cls}-bounce {\n  0%,\n  80%,\n  100% {\n    transform: scale(0.3);\n    opacity: 0.4;\n  }\n  40% {\n    transform: scale(1);\n    opacity: 1;\n  }\n}`,
      ];
    }
    case 'bars': {
      const bar = Math.max(2, Math.round(z.size / 7));
      const delays = [0, 0.12, 0.24, 0.36];
      return [
        rule(root, {
          display: 'inline-flex',
          'align-items': 'center',
          gap: px(Math.max(2, Math.round(bar / 2))),
          height: px(z.size),
        }),
        rule(child, {
          width: px(bar),
          height: '100%',
          'border-radius': px(Math.round(bar / 3)),
          background: z.color,
          animation: code`${cls}-bars ${seconds(z.cycle)} ease-in-out infinite`,
        }),
        ...delays.slice(1).map((delay, index) =>
          rule(`${child}:nth-child(${index + 2})`, {
            'animation-delay': seconds(z.cycle * delay),
          }),
        ),
        code`@keyframes ${cls}-bars {\n  0%,\n  100% {\n    transform: scaleY(0.35);\n  }\n  50% {\n    transform: scaleY(1);\n  }\n}`,
      ];
    }
    case 'pulse':
      return [
        rule(root, {
          display: 'inline-block',
          width: px(z.size),
          height: px(z.size),
          'border-radius': '50%',
          background: z.color,
          animation: code`${cls}-pulse ${seconds(z.cycle)} ease-out infinite`,
        }),
        code`@keyframes ${cls}-pulse {\n  from {\n    transform: scale(0);\n    opacity: 1;\n  }\n  to {\n    transform: scale(1);\n    opacity: 0;\n  }\n}`,
      ];
    case 'progress':
      return [
        rule(root, {
          position: 'relative',
          display: 'block',
          width: '100%',
          height: px(z.thick),
          overflow: 'hidden',
          'border-radius': px(z.thick),
          background: z.track,
        }),
        rule(`${root}::before`, {
          content: '""',
          position: 'absolute',
          top: '0',
          left: '0',
          width: '40%',
          height: '100%',
          'border-radius': 'inherit',
          background: z.color,
          animation: code`${cls}-slide ${seconds(z.cycle)} ease-in-out infinite`,
        }),
        // The bar is 40% of the track: from -100% of itself to 250% of itself crosses it fully.
        code`@keyframes ${cls}-slide {\n  from {\n    transform: translateX(-100%);\n  }\n  to {\n    transform: translateX(250%);\n  }\n}`,
      ];
  }
}

/**
 * The stylesheet. People who ask for less motion get the same loader turning three times slower:
 * it still says that something is happening, without the quick movement.
 */
export function buildCss(options: Options, cls: string = CLASS_NAME): string {
  if (!CLASS.test(cls)) throw new RangeError(cls);
  const z = sizes(options);
  const animated =
    options.style === 'progress'
      ? `.${cls}::before`
      : childCount(options.style) > 0
        ? code`.${cls} > span`
        : `.${cls}`;
  return [
    ...rules(options.style, cls, z),
    code`@media (prefers-reduced-motion: reduce) {\n  ${animated} {\n    animation-duration: ${seconds(z.cycle * 3)};\n  }\n}`,
  ].join('\n\n');
}

function escapeAttribute(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** The markup: one element with role="status" and a label, plus any dots or bars. */
export function buildHtml(options: Options, fallbackLabel: string): string {
  const label = escapeAttribute(options.label.trim() || fallbackLabel);
  const children = childCount(options.style);
  const open = code`<div class="${CLASS_NAME}" role="status" aria-label="${label}">`;
  if (children === 0) return code`${open}</div>`;
  const spans = Array.from({ length: children }, () => '  <span></span>').join('\n');
  return code`${open}\n${spans}\n</div>`;
}
