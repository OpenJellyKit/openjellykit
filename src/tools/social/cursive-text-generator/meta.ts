import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'cursive-text-generator',
  category: 'social',
  title: 'Cursive Text Generator',
  description:
    'Turn your words into flowing script letters, regular or bold, ready to paste into a bio, name or caption.',
  intro:
    'Give a display name, a quote or a short signature a handwritten look. Type it here and it comes back in Unicode script letters, the calligraphic alphabet mathematicians use, in a light and a bold weight.\n\nThe light script borrows eleven letters, such as B, E and o, from an older Unicode block, so their shapes can vary a little between fonts. There are no script digits, so numbers stay as typed. Keep script to a few words: long passages are hard to read and screen readers may spell them out.',
  keywords: [
    'script font',
    'handwriting text',
    'calligraphy letters',
    'fancy cursive',
    'signature font',
    'cursive letters copy paste',
    'elegant text',
    'instagram cursive',
  ],
  faq: [
    {
      q: 'Is this real joined-up handwriting?',
      a: 'No. Each letter is a separate script-style character, so letters do not connect as they would in a cursive font. The result still reads as elegant, flowing type in most apps.',
    },
    {
      q: 'Why do a few script letters look different from the rest?',
      a: 'Unicode encoded eleven script letters, including B, E, H and o, years before the rest of the alphabet, in a different block. Fonts often draw the two sets by different designers.',
    },
    {
      q: 'When should I use bold script?',
      a: 'Bold script holds up better at small sizes and on busy backgrounds, such as a story overlay. The light script suits a short name or a sign-off.',
    },
  ],
  preset: { of: 'social/fancy-text-generator', values: { group: 'cursive' } },
});
