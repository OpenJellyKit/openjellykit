import { field, type Fields, type FieldValues } from '@/lib/fields';
import { code } from '@/lib/strings';
import { s } from './strings';

/** The compact keyframe list the tool starts with; see `parseFrames` in logic.ts. */
export const DEFAULT_FRAMES = code`0:-120,0,0.8,0,0,0b7c78;60:12,0,1.05,0,1,0b7c78;100:0,0,1,0,1,0b7c78`;

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  name: field.text(s.name, code`slide-in`, { mono: true, maxLength: 60 }),
  duration: field.slider(s.duration, 1200, { min: 100, max: 10000, step: 50, unit: s.ms }),
  easing: field.select(
    s.easing,
    {
      linear: s.linear,
      ease: s.ease,
      'ease-in': s.easeIn,
      'ease-out': s.easeOut,
      'ease-in-out': s.easeInOut,
      custom: s.custom,
    },
    'ease-out',
  ),
  customEasing: field.text(s.customEasing, code`cubic-bezier(0.34, 1.4, 0.64, 1)`, {
    mono: true,
    maxLength: 80,
    help: s.customHelp,
    when: (values) => values.easing === 'custom',
  }),
  delay: field.slider(s.delay, 0, { min: 0, max: 5000, step: 50, unit: s.ms }),
  infinite: field.toggle(s.infinite, true),
  iterations: field.slider(
    s.iterations,
    1,
    { min: 1, max: 20, step: 1 },
    { when: (values) => values.infinite !== true },
  ),
  direction: field.select(
    s.direction,
    {
      normal: s.normal,
      reverse: s.reverse,
      alternate: s.alternate,
      'alternate-reverse': s.alternateReverse,
    },
    'alternate',
  ),
  fillMode: field.select(
    s.fillMode,
    { none: s.none, forwards: s.forwards, backwards: s.backwards, both: s.both },
    'both',
    { help: s.fillHelp },
  ),
  useTransform: field.toggle(s.useTransform, true),
  useOpacity: field.toggle(s.useOpacity, true),
  useColor: field.toggle(s.useColor, false),
  // The keyframes, written compactly so they travel in the page address.
  // Edited on the timeline, never shown as a field.
  frames: field.text(s.timelineTitle, DEFAULT_FRAMES, { maxLength: 2000, when: () => false }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
