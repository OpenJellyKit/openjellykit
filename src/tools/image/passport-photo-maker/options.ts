import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const custom = (v: Record<string, unknown>) => v.spec === 'custom';

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  spec: field.select(
    s.spec,
    {
      us: s.us,
      uk: s.uk,
      eu: s.eu,
      ca: s.ca,
      au: s.au,
      cn: s.cn,
      jp: s.jp,
      custom: s.custom,
    },
    'us',
  ),
  customWidth: field.number(s.width, 35, { min: 15, max: 100, step: 1, unit: s.mm, when: custom }),
  customHeight: field.number(s.height, 45, {
    min: 15,
    max: 100,
    step: 1,
    unit: s.mm,
    when: custom,
  }),
  customHeadMin: field.number(s.headMin, 32, {
    min: 5,
    max: 95,
    step: 0.5,
    unit: s.mm,
    help: s.headHelp,
    when: custom,
  }),
  customHeadMax: field.number(s.headMax, 36, {
    min: 5,
    max: 95,
    step: 0.5,
    unit: s.mm,
    when: custom,
  }),
  layout: field.segmented(s.layout, { single: s.single, sheet: s.sheet }, 'single'),
  paper: field.select(
    s.paper,
    { '4x6': s.paper4x6, '5x7': s.paper5x7, a4: s.a4, letter: s.letter },
    '4x6',
    { when: (v) => v.layout === 'sheet' },
  ),
  zoom: field.slider(s.zoom, 100, { min: 50, max: 400, step: 1, unit: s.percent }),
  moveX: field.slider(s.moveX, 0, { min: -50, max: 50, step: 0.5, unit: s.percent }),
  moveY: field.slider(s.moveY, 0, { min: -50, max: 50, step: 0.5, unit: s.percent }),
  rotate: field.slider(s.rotate, 0, { min: -15, max: 15, step: 0.5, unit: s.degrees }),
  background: field.color(s.background, '#ffffff', { help: s.backgroundHelp }),
  guides: field.toggle(s.guides, true, {
    help: s.guidesHelp,
    when: (v) => v.layout === 'single',
  }),
  cutLines: field.toggle(s.cutLines, true, { when: (v) => v.layout === 'sheet' }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
