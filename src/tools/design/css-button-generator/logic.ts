import { contrastRatio, mix, px, readableOn, rule, shade } from '@/engines/css-effects';
import { code } from '@/lib/strings';
import type { Options } from './options';

export type Properties = Record<string, string>;
export type ButtonStates = {
  base: Properties;
  hover: Properties;
  active: Properties;
  focus: Properties;
};

const INK = '#111111';

/** The text color and background the button shows at rest. */
export function restingColors(options: Options): { text: string; background: string } {
  const { color, style } = options;
  let background: string;
  let auto: string;
  switch (style) {
    case 'solid':
    case 'brutal':
      background = color;
      auto = readableOn(color);
      break;
    case 'outline':
      background = options.page;
      auto = color;
      break;
    case 'soft':
      background = mix(color, '#ffffff', 0.85);
      auto = shade(color, -0.45);
      break;
  }
  return { text: options.autoText ? auto : options.textColor, background };
}

export function buttonStates(options: Options): ButtonStates {
  const { color, style } = options;
  const border = Math.min(6, Math.max(1, Math.round(options.borderWidth)));
  const { text } = restingColors(options);
  const base: Properties = {
    display: 'inline-flex',
    'align-items': 'center',
    'justify-content': 'center',
    padding: code`${px(options.padY)} ${px(options.padX)}`,
    'font-family': 'inherit',
    'font-size': px(options.fontSize),
    'font-weight': options.weight,
    'line-height': '1.2',
    color: text,
    'border-radius': px(options.radius),
    cursor: 'pointer',
    transition:
      'background-color 150ms ease, color 150ms ease, transform 150ms ease, box-shadow 150ms ease',
  };
  let hover: Properties;
  let active: Properties;

  switch (style) {
    case 'solid':
      Object.assign(base, { background: color, border: '0' });
      hover = { background: shade(color, -0.12) };
      active = { background: shade(color, -0.22), transform: 'translateY(1px)' };
      break;
    case 'soft':
      Object.assign(base, { background: mix(color, '#ffffff', 0.85), border: '0' });
      hover = { background: mix(color, '#ffffff', 0.75) };
      active = { background: mix(color, '#ffffff', 0.65), transform: 'translateY(1px)' };
      break;
    case 'outline':
      Object.assign(base, {
        background: 'transparent',
        border: code`${px(border)} solid ${color}`,
      });
      hover = { background: color, color: readableOn(color) };
      active = {
        background: shade(color, -0.15),
        color: readableOn(shade(color, -0.15)),
        transform: 'translateY(1px)',
      };
      break;
    case 'brutal': {
      const lift = border * 2;
      Object.assign(base, {
        background: color,
        border: code`${px(border)} solid ${INK}`,
        'box-shadow': code`${px(lift)} ${px(lift)} 0 ${INK}`,
      });
      hover = {
        transform: code`translate(${px(-border)}, ${px(-border)})`,
        'box-shadow': code`${px(lift + border)} ${px(lift + border)} 0 ${INK}`,
      };
      active = {
        transform: code`translate(${px(lift)}, ${px(lift)})`,
        'box-shadow': code`0 0 0 ${INK}`,
      };
      break;
    }
  }

  // The focus ring has to stand out from the page, not only from the button.
  const ring = contrastRatio(color, options.page) >= 3 ? color : readableOn(options.page);
  const focus: Properties = { outline: code`2px solid ${ring}`, 'outline-offset': '2px' };
  return { base, hover, active, focus };
}

export function buildCss(options: Options): string {
  const { base, hover, active, focus } = buttonStates(options);
  return [
    rule('.button', base),
    rule('.button:hover', hover),
    rule('.button:active', active),
    rule('.button:focus-visible', focus),
  ].join('\n\n');
}

/**
 * WCAG contrast of the resting text against the resting background, rounded
 * down to two decimals so that a ratio shown as 4.5 really does pass.
 */
export function restingContrast(options: Options): number {
  const { text, background } = restingColors(options);
  return Math.floor(contrastRatio(text, background) * 100) / 100;
}
