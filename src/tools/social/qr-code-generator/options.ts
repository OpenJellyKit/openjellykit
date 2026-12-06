import { field, type Fields } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  // No maxLength: the browser would cut a long paste short without a word, and
  // the code would then hold the wrong content. How much fits depends on the
  // characters and the error correction, so buildMatrix reports what does not.
  text: field.text(s.content, 'https://example.com', {
    multiline: true,
    placeholder: s.aLinkOrAnyText,
  }),
  errorCorrection: field.select(
    s.errorCorrection,
    { L: s.low7, M: s.medium15, Q: s.quartile25, H: s.high30 },
    'M',
    { help: s.higherLevelsSurviveMore },
  ),
  size: field.slider(s.imageSize, 512, { min: 128, max: 2048, step: 32, unit: s.px }),
  margin: field.slider(s.quietMargin, 4, { min: 0, max: 8, step: 1, unit: s.modules }),
  dark: field.color(s.patternColor, '#000000'),
  light: field.color(s.backgroundColor, '#ffffff'),
} satisfies Fields;
