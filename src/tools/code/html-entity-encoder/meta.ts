import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'html-entity-encoder',
  category: 'code',
  title: 'HTML Entity Encoder',
  description:
    'Escape text for HTML as markup-only, named or numeric entities, or decode entities back to characters.',
  intro:
    'Paste text that has to sit inside a web page and get it back with the characters HTML treats specially escaped: & < > and, for attribute values, both kinds of quote. Choose Named or All non-ASCII to also turn accented letters, symbols and emoji into references, so the result survives any encoding as plain ASCII.\n\nSwitch Direction to Decode to go the other way. Decoding follows the same rules a browser uses, including references written without a semicolon and every name HTML defines.',
  keywords: [
    'html escape',
    'escape html',
    'htmlspecialchars',
    'ampersand',
    'character reference',
    'nbsp',
    'numeric entity',
    'unescape html',
    'ascii safe',
  ],
  related: [
    'code/html-entity-decoder',
    'code/url-encoder',
    'code/base64',
    'code/unicode-character-inspector',
    'code/html-formatter',
  ],
  howItWorks: [
    'Every mode replaces & < and > with &amp; &lt; and &gt;, and the double and single quote with &quot; and &#39; unless you turn quotes off.',
    'Named uses the names HTML 4 defined (&eacute;, &mdash;, &euro; and 245 more) and numbers for every other non-ASCII character. All non-ASCII uses numbers throughout, in decimal or hex.',
    'Emoji and other characters outside the Basic Multilingual Plane become a single reference to their code point, never two surrogate halves.',
    'Decoding reads decimal and hex references itself and asks the browser’s HTML parser for named ones, in an inert document that runs nothing, so all of HTML’s names are understood.',
  ],
  faq: [
    {
      q: 'Which mode should I use?',
      a: 'Markup only is enough for a page saved as UTF-8, which is almost every page today. Use Named or All non-ASCII when the text must pass through a system that mangles non-ASCII characters, such as an old database or email template.',
    },
    {
      q: 'Why is the apostrophe written as &#39; and not &apos;?',
      a: '&apos; was not part of HTML 4, so some older parsers and email clients show it literally. The numeric form works everywhere.',
    },
    {
      q: 'Is encoded text safe to put anywhere in a page?',
      a: 'It is safe as element text and inside a quoted attribute value. It is not enough inside a script block, a style block or an unquoted URL, which each need escaping of their own.',
    },
    {
      q: 'Does decoding run any HTML I paste?',
      a: 'No. Only the entity names themselves are handed to the browser’s parser, in a document that never runs scripts or loads anything. The rest of the text is never parsed as HTML.',
    },
    {
      q: 'How much text can it take?',
      a: 'Up to 5 MB of text. Larger input is refused with a message rather than slowing the page down.',
    },
  ],
  accepts: {
    kinds: ['text/plain', 'text/html'],
    maxFiles: 1,
    action: 'Encode HTML entities',
    intent: 'convert',
    relevance: 10,
    text: ['html'],
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
