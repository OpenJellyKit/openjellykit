import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'reverse-text',
  category: 'text',
  title: 'Reverse Text',
  description:
    'Write text backwards character by character, or flip the order of its words, without breaking emoji or accents.',
  intro:
    'Paste or type text and it appears reversed as you go. Choose Characters to spell everything backwards, or Word order to keep each word readable and turn the sentence around.\n\nEmoji with skin tones, flags, family emoji and letters built from a base and an accent each count as one character, so they come out intact instead of as broken symbols. Work line by line to keep the lines where they are, or across the whole text to reverse the lines too.',
  keywords: [
    'backwards text',
    'mirror writing',
    'flip text',
    'reverse string',
    'reverse words',
    'write backwards',
    'text backwards',
    'reverse sentence',
  ],
  related: [
    'text/reverse-lines',
    'text/palindrome-checker',
    'text/case-converter',
    'text/anagram-solver',
    'text/rot13',
  ],
  howItWorks: [
    'In Characters mode the text is split into grapheme clusters, the characters as a reader sees them, with the browser’s Unicode segmenter, then put back in the opposite order.',
    'In Word order mode a word is any run of characters between spaces, tabs or line breaks. Words swap places while the spacing between them stays put, so punctuation moves with the word it is attached to.',
    'Each line reverses every line on its own and keeps line order. Whole text treats the input as one piece, so the last line comes first.',
  ],
  faq: [
    {
      q: 'Why do some emoji not turn into odd symbols when reversed?',
      a: 'A single visible emoji can be several code points: a skin tone modifier, two regional letters for a flag, or people joined by invisible joiners. Simple reversers split them apart. This tool keeps each cluster together, so it stays the same emoji.',
    },
    {
      q: 'Does it mirror the letters themselves?',
      a: 'No. It changes the order of characters, not their shape. The letters still face the usual way; only the sequence runs backwards.',
    },
    {
      q: 'How much text can it reverse?',
      a: 'Up to 2 MB of text, which is roughly a long novel. Larger input is refused with a message instead of slowing the page down.',
    },
  ],
  accepts: {
    kinds: ['text/plain', 'text/markdown'],
    maxFiles: 1,
    action: 'Write backwards',
    intent: 'edit',
    relevance: 15,
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 2 * 1024 * 1024 },
});
