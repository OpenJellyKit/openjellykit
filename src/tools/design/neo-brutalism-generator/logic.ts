import { px, readableOn, rule } from '@/engines/css-effects';
import { code } from '@/lib/strings';
import type { Options } from './options';

export type Properties = Record<string, string>;
export type State = { selector: string; properties: Properties };

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Math.round(value)));

const PADDING: Record<Options['component'], string> = {
  button: '12px 20px',
  card: '24px',
  input: '10px 14px',
  tag: '4px 10px',
};

const hardShadow = (x: number, y: number, ink: string) => code`${px(x)} ${px(y)} 0 ${ink}`;

export function className(options: Options): string {
  return code`brutal-${options.component}`;
}

export function textColor(options: Options): string {
  return options.autoText ? readableOn(options.fill) : options.textColor;
}

/** The resting rule, then one rule per state the chosen component and interaction need. */
export function states(options: Options): State[] {
  const border = clamp(options.borderWidth, 1, 8);
  const x = clamp(options.shadowX, 0, 16);
  const y = clamp(options.shadowY, 0, 16);
  const ink = options.ink;
  const selector = `.${className(options)}`;

  const base: Properties = {
    background: options.fill,
    color: textColor(options),
    border: code`${px(border)} solid ${ink}`,
    'border-radius': px(clamp(options.radius, 0, 24)),
    'box-shadow': hardShadow(x, y, ink),
    padding: PADDING[options.component],
    'font-family': 'inherit',
  };
  if (options.component === 'button' || options.component === 'tag') {
    base['font-weight'] = '700';
  }
  if (options.component === 'tag') base['font-size'] = '14px';
  if (options.component === 'button') base.cursor = 'pointer';
  base.transition = 'transform 120ms ease, box-shadow 120ms ease';

  const list: State[] = [{ selector, properties: base }];

  if (options.component === 'input') {
    // Focus is the input's "pressed" moment: it rises towards the person typing.
    list.push({
      selector: code`${selector}:focus`,
      properties: {
        transform: code`translate(${px(-2)}, ${px(-2)})`,
        'box-shadow': hardShadow(x + 2, y + 2, ink),
      },
    });
    return list;
  }

  if (options.motion === 'lift') {
    list.push({
      selector: code`${selector}:hover`,
      properties: {
        transform: code`translate(${px(-2)}, ${px(-2)})`,
        'box-shadow': hardShadow(x + 2, y + 2, ink),
      },
    });
  }
  if (options.motion !== 'none') {
    list.push({
      selector: code`${selector}:active`,
      properties: {
        transform: code`translate(${px(x)}, ${px(y)})`,
        'box-shadow': hardShadow(0, 0, ink),
      },
    });
  }
  if (options.component === 'button') {
    list.push({
      selector: code`${selector}:focus-visible`,
      properties: { outline: code`3px solid ${ink}`, 'outline-offset': '3px' },
    });
  }
  return list;
}

export function buildCss(options: Options): string {
  return states(options)
    .map((state) => rule(state.selector, state.properties))
    .join('\n\n');
}

/** The style to draw each state with in the preview: the resting rule plus that state's rule. */
export function previewStates(options: Options): { state: string; properties: Properties }[] {
  const [rest, ...others] = states(options);
  const base = rest?.properties ?? {};
  return [
    { state: 'normal', properties: base },
    ...others
      .filter((state) => !state.selector.endsWith(':focus-visible'))
      .map((state) => ({
        state: state.selector.slice(state.selector.lastIndexOf(':') + 1),
        properties: { ...base, ...state.properties },
      })),
  ];
}
