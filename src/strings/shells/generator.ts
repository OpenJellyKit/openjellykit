import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** The words of GeneratorShell. `noun` and `plural` are the tool's own words for one result. */
export const s = defineStrings('shells/generator', {
  defaultNoun: 'value',
  pluralOf: (noun: string) => `${noun}s`,
  optionsTitle: 'Options',
  howMany: 'How many',
  upTo: (max: number) => `Up to ${max} at once.`,
  generateOne: (noun: string) => `Generate new ${noun}`,
  generateMany: (count: number, plural: string) => `Generate ${count} ${plural}`,
  yours: (nounOrPlural: string) => `Your ${nounOrPlural}`,
  copy: 'Copy',
  copyAll: 'Copy all',
  save: 'Save',
  // The result bar under the values. Its name tells it apart from the pane above it.
  resultBar: 'Save, copy or share',
  withShortcut: (action: string, keys: string) => `${action} (${keys})`,
  generated: (nounOrPlural: string) => `Generated ${nounOrPlural}`,
  copyItem: (noun: string, position: number) => `Copy ${noun} ${position}`,
  count: (count: number, noun: string, plural: string) => pluralize(count, noun, plural),
  announce: (count: number, noun: string, plural: string) =>
    `Generated ${pluralize(count, noun, plural)}`,
});
