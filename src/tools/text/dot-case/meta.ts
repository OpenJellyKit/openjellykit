import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'dot-case',
  category: 'text',
  title: 'Dot Case Converter',
  description:
    'Turn phrases and identifiers into dot.case names for config keys, translation keys and package names.',
  intro:
    'Settings files, translation catalogues, logging categories and Java packages often name things with dots: app.user.profile, checkout.button.label. Paste a phrase or a name written in another style, such as userProfileLabel or user_profile_label, and get user.profile.label back.\n\nEach line becomes one name, so a whole list converts in one paste. Words can also be joined with a slash or a backslash, and their letters kept as typed or set in capitals.',
  keywords: [
    'dot notation',
    'dotted name',
    'period separated',
    'config key',
    'translation key',
    'i18n key',
    'package name',
    'camel to dot',
  ],
  related: [
    'text/path-case',
    'text/case-converter',
    'text/snake-case',
    'text/kebab-case',
    'text/slug-generator',
  ],
  howItWorks: [
    'Each line is split into words at spaces, punctuation, underscores, hyphens, dots and slashes, and at every step from a small letter or digit to a capital.',
    'A run of capitals counts as one word; its last capital starts the next word when a small letter follows, so HTTPResponse reads as HTTP and Response.',
    'The words are cased as you choose and joined with the separator, with nothing left at either end. Empty lines stay empty.',
  ],
  faq: [
    {
      q: 'What happens to accents and non-Latin letters?',
      a: 'They are kept, and lowercased or uppercased by Unicode rules. If the names must be plain ASCII, run them through the slug generator instead, which removes accents.',
    },
    {
      q: 'Why did an apostrophe disappear?',
      a: 'Apostrophes are removed without splitting the word, so "user’s name" becomes users.name rather than user.s.name.',
    },
    {
      q: 'How much text can it take?',
      a: 'Up to 5 MB of text, which is hundreds of thousands of names. The conversion runs in your browser and nothing is uploaded.',
    },
  ],
  accepts: {
    kinds: ['text/plain'],
    maxFiles: 1,
    action: 'Convert to dot.case',
    intent: 'edit',
    relevance: 20,
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
