import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const wrapped = { when: (values: Record<string, unknown>) => values.wrap !== 'nowrap' };

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  direction: field.select(
    s.direction,
    {
      row: s.row,
      'row-reverse': s.rowReverse,
      column: s.column,
      'column-reverse': s.columnReverse,
    },
    'row',
  ),
  wrap: field.segmented(
    s.wrap,
    { nowrap: s.noWrap, wrap: s.wrapOn, 'wrap-reverse': s.wrapReverse },
    'nowrap',
  ),
  justifyContent: field.select(
    s.justify,
    {
      'flex-start': s.start,
      'flex-end': s.end,
      center: s.center,
      'space-between': s.spaceBetween,
      'space-around': s.spaceAround,
      'space-evenly': s.spaceEvenly,
    },
    'flex-start',
  ),
  alignItems: field.select(
    s.alignItems,
    {
      stretch: s.stretch,
      'flex-start': s.start,
      'flex-end': s.end,
      center: s.center,
      baseline: s.baseline,
    },
    'stretch',
  ),
  alignContent: field.select(
    s.alignContent,
    {
      normal: s.normal,
      'flex-start': s.start,
      'flex-end': s.end,
      center: s.center,
      'space-between': s.spaceBetween,
      'space-around': s.spaceAround,
      'space-evenly': s.spaceEvenly,
      stretch: s.stretch,
    },
    'normal',
    wrapped,
  ),
  gap: field.slider(s.gap, 12, { min: 0, max: 64, step: 1, unit: s.px }),
  count: field.slider(s.count, 5, { min: 1, max: 12, step: 1 }),
  height: field.slider(s.height, 240, { min: 120, max: 480, step: 10, unit: s.px }),
  // The per-item settings, written compactly so they travel in the page address.
  // Edited through the item panel, never shown as a field.
  items: field.text(s.item, '', { maxLength: 1000, when: () => false }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
