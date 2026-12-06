import { field, type Fields } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  pattern: field.text(s.pattern, String.raw`\b([\w.+-]+)@([\w-]+(?:\.[\w-]+)+)\b`, {
    mono: true,
    placeholder: String.raw`e.g. \d{4}-\d{2}-\d{2}`,
  }),
  global: field.toggle(s.globalG, true),
  ignoreCase: field.toggle(s.ignoreCaseI),
  multiline: field.toggle(s.multilineM),
  dotAll: field.toggle(s.dotMatchesNewlineS),
  unicode: field.toggle(s.unicodeU),
} satisfies Fields;
