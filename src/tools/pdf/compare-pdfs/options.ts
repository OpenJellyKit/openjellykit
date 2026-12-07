import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  mode: field.segmented(s.mode, { visual: s.modeVisual, text: s.modeText }, 'visual'),
  view: field.segmented(
    s.view,
    { highlight: s.viewHighlight, side: s.viewSide, split: s.viewSplit },
    'highlight',
  ),
  sensitivity: field.segmented(
    s.sensitivity,
    { exact: s.exact, normal: s.normal, relaxed: s.relaxed },
    'normal',
    { help: s.sensitivityHelp },
  ),
  scope: field.segmented(s.scope, { page: s.thisPage, all: s.allPages }, 'page'),
  layout: field.segmented(s.layout, { inline: s.inline, side: s.sideBySide }, 'side'),
  ignoreCase: field.toggle(s.ignoreCase),
  ignoreWhitespace: field.toggle(s.ignoreWhitespace),
  changesOnly: field.toggle(s.changesOnly),
  changedPagesOnly: field.toggle(s.changedPagesOnly),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
