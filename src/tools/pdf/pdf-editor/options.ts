import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/**
 * The tool in hand and the style the next edit takes. Kept here, free of
 * React, so a preset route ("Highlight PDF", "Draw on PDF") can be checked
 * against them. The edits themselves are not options: they are the person's.
 */
export const fields = {
  tool: field.segmented(
    s.tool,
    {
      select: s.toolSelect,
      text: s.toolText,
      highlight: s.toolHighlight,
      draw: s.toolDraw,
      shape: s.toolShape,
      whiteout: s.toolWhiteout,
    },
    'select',
  ),
  font: field.select(s.font, { sans: s.fontSans, serif: s.fontSerif, mono: s.fontMono }, 'sans', {
    when: (values) => values.tool === 'text',
  }),
  fontSize: field.number(s.fontSize, 12, {
    min: 6,
    max: 96,
    step: 1,
    unit: s.unitPoints,
    when: (values) => values.tool === 'text',
  }),
  bold: field.toggle(s.bold, false, { when: (values) => values.tool === 'text' }),
  textColor: field.color(s.textColor, '#111111', { when: (values) => values.tool === 'text' }),
  highlightColor: field.segmented(
    s.highlightColor,
    { yellow: s.yellow, green: s.green, pink: s.pink, blue: s.blue },
    'yellow',
    { when: (values) => values.tool === 'highlight' },
  ),
  penColor: field.color(s.penColor, '#d92d20', { when: (values) => values.tool === 'draw' }),
  penWidth: field.slider(
    s.penWidth,
    3,
    { min: 1, max: 12, step: 1, unit: s.unitPoints },
    { when: (values) => values.tool === 'draw' },
  ),
  shape: field.segmented(
    s.shape,
    { rect: s.shapeRect, ellipse: s.shapeEllipse, line: s.shapeLine, arrow: s.shapeArrow },
    'rect',
    { when: (values) => values.tool === 'shape' },
  ),
  strokeColor: field.color(s.strokeColor, '#d92d20', {
    when: (values) => values.tool === 'shape',
  }),
  strokeWidth: field.slider(
    s.strokeWidth,
    2,
    { min: 1, max: 12, step: 1, unit: s.unitPoints },
    { when: (values) => values.tool === 'shape' },
  ),
  fill: field.toggle(s.fill, false, {
    when: (values) =>
      values.tool === 'shape' && (values.shape === 'rect' || values.shape === 'ellipse'),
  }),
  fillColor: field.color(s.fillColor, '#fde68a', {
    when: (values) =>
      values.tool === 'shape' &&
      values.fill === true &&
      (values.shape === 'rect' || values.shape === 'ellipse'),
  }),
  whiteoutColor: field.color(s.whiteoutColor, '#ffffff', {
    when: (values) => values.tool === 'whiteout',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
