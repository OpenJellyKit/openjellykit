import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const optimizing = (values: Record<string, unknown>) => values.method === 'optimize';

export const fields = {
  method: field.segmented(
    s.method,
    { optimize: s.methodOptimize, flatten: s.methodFlatten },
    'optimize',
  ),
  level: field.select(
    s.level,
    {
      lossless: s.levelLossless,
      light: s.levelLight,
      balanced: s.levelBalanced,
      strong: s.levelStrong,
      custom: s.levelCustom,
    },
    'balanced',
    { when: optimizing },
  ),
  dpi: field.slider(
    s.dpi,
    150,
    { min: 50, max: 300, step: 10, unit: 'DPI' },
    {
      when: (values) => values.method === 'flatten' || values.level === 'custom',
      help: s.dpiHelp,
    },
  ),
  quality: field.slider(
    s.quality,
    70,
    { min: 10, max: 95, step: 1, unit: '%' },
    { when: (values) => values.method === 'flatten' || values.level === 'custom' },
  ),
  removeThumbnails: field.toggle(s.removeThumbnails, true, {
    help: s.removeThumbnailsHelp,
    when: optimizing,
  }),
  mergeDuplicates: field.toggle(s.mergeDuplicates, true, {
    help: s.mergeDuplicatesHelp,
    when: optimizing,
  }),
  removeMetadata: field.toggle(s.removeMetadata, false, {
    help: s.removeMetadataHelp,
    when: optimizing,
  }),
  removePrivateData: field.toggle(s.removePrivateData, false, {
    help: s.removePrivateDataHelp,
    when: optimizing,
  }),
  removeAttachments: field.toggle(s.removeAttachments, false, {
    help: s.removeAttachmentsHelp,
    when: optimizing,
  }),
  removeJavaScript: field.toggle(s.removeJavaScript, false, {
    help: s.removeJavaScriptHelp,
    when: optimizing,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
