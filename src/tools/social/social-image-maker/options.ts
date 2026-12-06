import { field, type Fields, type FieldValues } from '@/lib/fields';
import { MAX_SIDE, MIN_SIDE, SIZES, type SizeId } from './logic';
import { s } from './strings';

const sizeOptions = {
  ...Object.fromEntries(
    Object.entries(SIZES).map(([id, size]) => [
      id,
      s.sizeOption(size.label, size.width, size.height),
    ]),
  ),
  custom: s.customSize,
} as Record<SizeId, string>;

const isCustom = (v: Record<string, unknown>) => v.size === 'custom';
const isGradient = (v: Record<string, unknown>) => v.background === 'gradient';

export const fields = {
  size: field.select(s.size, sizeOptions, 'instagram-square'),
  width: field.number(s.width, 1200, {
    min: MIN_SIDE,
    max: MAX_SIDE,
    step: 1,
    unit: s.px,
    when: isCustom,
  }),
  height: field.number(s.height, 630, {
    min: MIN_SIDE,
    max: MAX_SIDE,
    step: 1,
    unit: s.px,
    when: isCustom,
  }),
  headline: field.text(s.headline, s.defaultHeadline, { multiline: true, maxLength: 200 }),
  subtitle: field.text(s.subtitle, s.defaultSubtitle, { multiline: true, maxLength: 300 }),
  smallPrint: field.text(s.smallPrint, s.defaultSmallPrint, {
    maxLength: 80,
    help: s.smallPrintHelp,
  }),
  font: field.segmented(s.font, { sans: s.sans, serif: s.serif, mono: s.mono }, 'sans'),
  textSize: field.slider(s.textSize, 100, { min: 50, max: 200, step: 5, unit: '%' }),
  align: field.segmented(s.alignment, { left: s.left, center: s.center, right: s.right }, 'left'),
  valign: field.segmented(s.position, { top: s.top, middle: s.middle, bottom: s.bottom }, 'middle'),
  textColor: field.color(s.textColor, '#ffffff'),
  textShadow: field.toggle(s.textShadow, false, { help: s.textShadowHelp }),
  background: field.segmented(s.background, { gradient: s.gradient, solid: s.solid }, 'gradient', {
    help: s.backgroundHelp,
  }),
  color1: field.color(s.mainColor, '#1d3a6e'),
  color2: field.color(s.secondColor, '#7a2e8e', { when: isGradient }),
  angle: field.slider(s.angle, 135, { min: 0, max: 360, step: 1, unit: '°' }, { when: isGradient }),
  darken: field.slider(
    s.darkenPhoto,
    40,
    { min: 0, max: 90, step: 5, unit: '%' },
    {
      help: s.darkenPhotoHelp,
    },
  ),
  logoCorner: field.select(
    s.logoPosition,
    {
      'top-left': s.topLeft,
      'top-right': s.topRight,
      'bottom-left': s.bottomLeft,
      'bottom-right': s.bottomRight,
    },
    'top-left',
    { help: s.logoPositionHelp },
  ),
  logoSize: field.slider(s.logoSize, 14, { min: 5, max: 40, step: 1, unit: '%' }),
  guides: field.toggle(s.showGuides, true, { help: s.showGuidesHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
