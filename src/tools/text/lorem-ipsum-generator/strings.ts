import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('text/lorem-ipsum-generator', {
  unit: 'Generate',
  paragraphs: 'Paragraphs',
  sentences: 'Sentences',
  words: 'Words',
  listItems: 'List items',
  count: 'How many',
  classic: 'Start with “Lorem ipsum dolor sit amet”',
  format: 'Format',
  plainText: 'Plain text',
  html: 'HTML',
  markdown: 'Markdown',
  generate: 'Generate again',
  options: 'Options',
  result: 'Placeholder text',
  resultLabel: 'Generated placeholder text',
  copy: 'Copy',
  save: 'Save',
  withShortcut: (action: string, keys: string) => `${action} (${keys})`,
  // The result bar under the text. Its name tells it apart from the pane above it.
  resultBar: 'Save, copy or share',
  generated: 'Placeholder text ready',
  tooMany: (max: number) => `Choose ${formatNumber(max)} or fewer for this kind of text.`,
  tooFew: 'Choose at least 1.',
  // The traditional opening is Latin in every language, but it is text a person reads.
  classicSentence: 'Lorem ipsum dolor sit amet, consectetur adipiscing elit.',
  classicItem: 'Lorem ipsum dolor sit amet',
  summary: (words: number, characters: number) =>
    `${pluralize(words, 'word')}, ${pluralize(characters, 'character')}.`,
});
