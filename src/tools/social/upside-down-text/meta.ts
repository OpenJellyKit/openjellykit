import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'upside-down-text',
  category: 'social',
  title: 'Upside Down Text',
  description:
    'Flip text on its head with rotated look-alike characters and reversed order, ready to paste anywhere.',
  intro:
    'Turn a message 180 degrees for a joke, a puzzle or a username that stands out. Each letter, digit and common punctuation mark is swapped for a character that looks like it rotated, such as ɐ for a and ¿ for ?, and the order is reversed so the text reads correctly when the screen is turned around.\n\nLetters that look the same either way, such as o, s, x and z, stay as they are. A few capitals have no true rotated form, so the closest shape is used. Emoji and accented letters keep together. To read flipped text again, use the fancy to plain text converter with its upside-down option.',
  keywords: [
    'flip text',
    'rotate text',
    'reverse text',
    'turn text over',
    'mirror letters',
    'australian text',
    'flipped writing',
    'text flipper',
  ],
  faq: [
    {
      q: 'Do all letters really have an upside-down version?',
      a: 'Most do, borrowed from phonetic alphabets and other scripts: ɐ, ǝ, ɥ, ʞ, ɯ and so on. A few capitals such as Q have only an approximate match, and some letters are their own rotation.',
    },
    {
      q: 'What happens with several lines?',
      a: 'The whole text is turned, so the last line comes first and each line reads backwards, exactly as a page turned upside down would look.',
    },
    {
      q: 'Can I flip it back?',
      a: 'Yes. Paste it into the fancy to plain text converter and switch on "Text is upside down". Every rotated character maps back to exactly one letter, so the original returns intact.',
    },
  ],
  preset: { of: 'social/fancy-text-generator', values: { group: 'upsideDown' } },
});
