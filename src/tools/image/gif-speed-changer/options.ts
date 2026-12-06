import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const MIN_SPEED = 10;
export const MAX_SPEED = 1000;

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  speed: field.number(s.speed, 200, {
    min: MIN_SPEED,
    max: MAX_SPEED,
    step: 5,
    unit: '%',
    help: s.speedHelp,
  }),
  order: field.segmented(
    s.order,
    { forward: s.orderForward, reverse: s.orderReverse, pingpong: s.orderPingPong },
    'forward',
    { help: s.orderHelp },
  ),
  holdMinimum: field.toggle(s.holdMinimum, true, { help: s.holdMinimumHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
