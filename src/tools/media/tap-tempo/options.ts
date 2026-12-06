import { field, type Fields, type FieldValues } from '@/lib/fields';
import { MAX_AVERAGED, MAX_RESET_SECONDS, MIN_AVERAGED, MIN_RESET_SECONDS } from './limits';
import { s } from './strings';

export const fields = {
  averaged: field.number(s.averaged, 8, {
    min: MIN_AVERAGED,
    max: MAX_AVERAGED,
    step: 1,
    unit: s.tapsUnit,
    help: s.averagedHelp,
  }),
  resetAfter: field.number(s.resetAfter, 2, {
    min: MIN_RESET_SECONDS,
    max: MAX_RESET_SECONDS,
    step: 0.5,
    unit: s.secondsUnit,
    help: s.resetAfterHelp,
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
