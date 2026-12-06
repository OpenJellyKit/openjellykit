import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  test: field.segmented(
    s.testWhat,
    { both: s.testBoth, microphone: s.testMicrophone, camera: s.testCamera },
    'both',
  ),
  processing: field.toggle(s.callProcessing, true, {
    help: s.callProcessingHelp,
    when: (values) => values.test !== 'camera',
  }),
  resolution: field.select(
    s.resolution,
    { best: s.best, '1080p': s.r1080, '720p': s.r720, '480p': s.r480 },
    '720p',
    { when: (values) => values.test !== 'microphone' },
  ),
  mirror: field.toggle(s.mirror, true, {
    help: s.mirrorHelp,
    when: (values) => values.test !== 'microphone',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
