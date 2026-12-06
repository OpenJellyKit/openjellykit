import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  text: field.text(s.text, s.defaultText, {
    multiline: true,
    maxLength: 300,
    placeholder: s.textPlaceholder,
  }),
  font: field.select(
    s.font,
    {
      sans: s.sans,
      serif: s.serif,
      mono: s.mono,
      display: s.display,
      handwriting: s.handwriting,
    },
    'display',
  ),
  bold: field.toggle(s.bold, false),
  size: field.slider(
    s.size,
    12,
    { min: 2, max: 40, step: 0.5, unit: s.percent },
    { help: s.sizeHelp },
  ),
  color: field.color(s.color, '#ffffff'),
  outline: field.slider(
    s.outline,
    10,
    { min: 0, max: 25, step: 1, unit: s.percent },
    { help: s.outlineHelp },
  ),
  outlineColor: field.color(s.outlineColor, '#000000', { when: (v) => Number(v.outline) > 0 }),
  position: field.select(
    s.position,
    {
      'top-left': s.topLeft,
      top: s.top,
      'top-right': s.topRight,
      left: s.left,
      center: s.center,
      right: s.right,
      'bottom-left': s.bottomLeft,
      bottom: s.bottom,
      'bottom-right': s.bottomRight,
    },
    'bottom',
  ),
  offsetX: field.slider(
    s.offsetX,
    0,
    { min: -50, max: 50, step: 0.5, unit: s.percent },
    { help: s.offsetXHelp },
  ),
  offsetY: field.slider(
    s.offsetY,
    0,
    { min: -50, max: 50, step: 0.5, unit: s.percent },
    { help: s.offsetYHelp },
  ),
  motion: field.select(
    s.motion,
    {
      none: s.still,
      'scroll-left': s.scrollLeft,
      'scroll-right': s.scrollRight,
      'slide-left': s.slideLeft,
      'slide-up': s.slideUp,
      'fade-in': s.fadeIn,
      blink: s.blink,
    },
    'none',
    { help: s.motionHelp },
  ),
  frames: field.segmented(s.frames, { all: s.allFrames, range: s.someFrames }, 'all'),
  from: field.number(s.from, 1, { min: 1, max: 1000, step: 1, when: (v) => v.frames === 'range' }),
  to: field.number(s.to, 1000, { min: 1, max: 1000, step: 1, when: (v) => v.frames === 'range' }),
  background: field.color(s.background, '#ffffff', { help: s.backgroundHelp }),
  palette: field.segmented(
    s.palette,
    { shared: s.sharedPalette, 'per-frame': s.framePalette },
    'shared',
    { help: s.paletteHelp },
  ),
  dither: field.toggle(s.dither, false, { help: s.ditherHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
