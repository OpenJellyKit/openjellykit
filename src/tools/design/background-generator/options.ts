import { field, type Fields, type FieldValue, type FieldValues } from '@/lib/fields';
import { s } from './strings';

type Values = Record<string, FieldValue>;
const kindIs =
  (...kinds: string[]) =>
  (values: Values) =>
    kinds.includes(String(values.kind));
const blended = kindIs('gradient', 'mesh');
const atLeast = (count: number) => (values: Values) =>
  blended(values) && Number(values.colors) >= count;

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  kind: field.segmented(
    s.kind,
    { mesh: s.mesh, gradient: s.gradient, noise: s.noise, pattern: s.pattern },
    'mesh',
  ),
  size: field.select(
    s.size,
    {
      'desktop-hd': s.desktopHd,
      'desktop-qhd': s.desktopQhd,
      'desktop-4k': s.desktop4k,
      phone: s.phone,
      'phone-tall': s.phoneTall,
      square: s.square,
      banner: s.banner,
      custom: s.custom,
    },
    'desktop-hd',
  ),
  width: field.number(s.width, 1600, {
    min: 16,
    max: 8192,
    step: 1,
    unit: s.px,
    when: (values) => values.size === 'custom',
  }),
  height: field.number(s.height, 900, {
    min: 16,
    max: 8192,
    step: 1,
    unit: s.px,
    when: (values) => values.size === 'custom',
  }),
  colors: field.segmented(s.colorCount, { '2': s.two, '3': s.three, '4': s.four }, '4', {
    when: blended,
  }),
  color1: field.color(s.color1, '#1e1b4b', { when: blended }),
  color2: field.color(s.color2, '#7c3aed', { when: blended }),
  color3: field.color(s.color3, '#0b7c78', { when: atLeast(3) }),
  color4: field.color(s.color4, '#f59e0b', { when: atLeast(4) }),
  background: field.color(s.background, '#f8fafc', { when: kindIs('pattern') }),
  ink: field.color(s.ink, '#cbd5e1', { when: kindIs('pattern') }),
  noiseBase: field.color(s.noiseBase, '#64748b', { when: kindIs('noise') }),
  angle: field.slider(
    s.angle,
    135,
    { min: 0, max: 360, step: 1, unit: s.deg },
    {
      when: (values) =>
        values.kind === 'gradient' || (values.kind === 'pattern' && values.pattern !== 'checks'),
    },
  ),
  seed: field.number(s.seed, 3, {
    min: 1,
    max: 999_999,
    step: 1,
    help: s.seedHelp,
    when: kindIs('mesh'),
  }),
  pattern: field.segmented(
    s.patternKind,
    { dots: s.dots, grid: s.grid, stripes: s.stripes, checks: s.checks },
    'dots',
    { when: kindIs('pattern') },
  ),
  spacing: field.slider(
    s.spacing,
    48,
    { min: 8, max: 400, step: 1, unit: s.px },
    { when: kindIs('pattern') },
  ),
  mark: field.slider(
    s.mark,
    6,
    { min: 1, max: 200, step: 1, unit: s.px },
    { when: (values) => values.kind === 'pattern' && values.pattern !== 'checks' },
  ),
  grain: field.slider(s.grain, 12, { min: 0, max: 100, step: 1, unit: '%' }, { help: s.grainHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
