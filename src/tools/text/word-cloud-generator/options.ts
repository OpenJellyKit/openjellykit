import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  source: field.segmented(s.source, { text: s.sourceText, list: s.sourceList }, 'text'),
  stopWords: field.toggle(s.stopWords, true, {
    help: s.stopWordsHelp,
    when: (values) => values.source === 'text',
  }),
  numbers: field.toggle(s.numbers, true, { when: (values) => values.source === 'text' }),
  minCount: field.number(s.minCount, 1, { min: 1, max: 100000, step: 1 }),
  maxWords: field.slider(s.maxWords, 100, { min: 5, max: 300, step: 5 }),
  exclude: field.text(s.exclude, '', { placeholder: s.excludePlaceholder, maxLength: 2000 }),
  shape: field.select(
    s.shape,
    {
      spiral: s.shapeSpiral,
      rectangle: s.shapeRectangle,
      ellipse: s.shapeEllipse,
      circle: s.shapeCircle,
      diamond: s.shapeDiamond,
    },
    'spiral',
  ),
  rotation: field.segmented(
    s.rotation,
    { none: s.rotationNone, some: s.rotationSome, mixed: s.rotationMixed },
    'some',
  ),
  scale: field.segmented(
    s.scale,
    { linear: s.scaleLinear, sqrt: s.scaleSqrt, log: s.scaleLog },
    'sqrt',
    { help: s.scaleHelp },
  ),
  largest: field.slider(
    s.largest,
    16,
    { min: 5, max: 30, step: 1, unit: '%' },
    { help: s.largestHelp },
  ),
  palette: field.select(
    s.palette,
    {
      ocean: s.paletteOcean,
      sunset: s.paletteSunset,
      forest: s.paletteForest,
      berry: s.paletteBerry,
      ink: s.paletteInk,
      chalk: s.paletteChalk,
    },
    'ocean',
  ),
  transparent: field.toggle(s.transparent, false),
  background: field.color(s.background, '#ffffff', {
    when: (values) => values.transparent !== true,
  }),
  font: field.segmented(s.font, { sans: s.fontSans, serif: s.fontSerif, mono: s.fontMono }, 'sans'),
  bold: field.toggle(s.bold, true),
  size: field.select(
    s.size,
    {
      '1200x630': s.sizeLandscape,
      '800x600': s.sizeClassic,
      '1080x1080': s.sizeSquare,
      '1080x1350': s.sizePortrait,
      '1920x1080': s.sizeWide,
    },
    '1200x630',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
