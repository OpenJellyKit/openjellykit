import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'fancy-to-plain-text',
  category: 'social',
  title: 'Fancy Text to Plain Text',
  description:
    'Turn bold, script, circled, small-caps and other styled Unicode letters back into ordinary, searchable text.',
  intro:
    'Text copied from a social bio or a stylish username is often written in look-alike Unicode characters: mathematical bold or script letters, circled and squared letters, small capitals, fullwidth letters or struck-through text. It looks like writing but cannot be searched, sorted or read aloud properly. Paste it here to get ordinary letters and digits back.\n\nOnly styled characters are changed by default, so accents, other alphabets, emoji and symbols such as ½ stay as they are. Switch on symbol simplification for full NFKC normalisation, or tell the tool the text is upside down to rotate it back.',
  keywords: [
    'unstyle text',
    'remove fancy font',
    'normalize unicode',
    'nfkc',
    'unicode to ascii',
    'decode fancy letters',
    'remove strikethrough',
    'clean bio text',
  ],
  related: [
    'social/fancy-text-generator',
    'text/case-converter',
    'social/upside-down-text',
    'social/hashtag-formatter',
  ],
  howItWorks: [
    'Most styled letters carry a compatibility mapping in Unicode that names the ordinary letter they are drawn from. The tool applies that mapping (NFKC) to characters from the styled blocks only.',
    'Small capitals, filled circled and squared letters and filled circled digits have no such mapping, so the tool maps them itself.',
    'Strike, underline, slash and overline marks added after each character are removed when that option is on. Accents are kept.',
    'With "Text is upside down", the order is reversed and each rotated look-alike is turned back into its letter before anything else happens.',
  ],
  faq: [
    {
      q: 'Why not apply NFKC to the whole text?',
      a: 'Full NFKC also changes things that are not styling: ½ becomes 1⁄2, ™ becomes TM and ligatures such as ﬁ split into letters. By default only styled letters, digits and superscripts are converted; the "Also simplify symbols" option applies full NFKC when you want it.',
    },
    {
      q: 'Does it keep accents and other alphabets?',
      a: 'Yes. Accented letters, Greek, Cyrillic, Chinese, emoji and punctuation are left as they are. Mathematical Greek letters become ordinary Greek letters.',
    },
    {
      q: 'Why does filled or squared text come back in capitals?',
      a: 'Unicode only has capital forms of those letters, so the original case is lost when someone writes in them. Small capitals come back as small letters.',
    },
    {
      q: 'How much text can it handle?',
      a: 'Up to 1 MB of text at once, which converts in a moment.',
    },
  ],
  accepts: {
    kinds: ['text/plain'],
    maxFiles: 1,
    action: 'Convert to plain text',
    intent: 'convert',
    relevance: 20,
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 1024 * 1024 },
});
