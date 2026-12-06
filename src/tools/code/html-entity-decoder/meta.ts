import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'html-entity-decoder',
  category: 'code',
  title: 'HTML Entity Decoder',
  description:
    'Turn &amp;, &eacute;, &#8364; and every other HTML character reference back into the characters they stand for.',
  intro:
    'Text copied out of HTML source, an RSS feed, a database export or a CMS field often arrives full of &amp;, &quot; and &#8217;. Paste it here to read it as intended. Named references, decimal and hex numbers, and the old forms written without a semicolon are all understood, exactly as a browser would read them.\n\nTurn on Keep markup escapes to clean up a page’s text without unescaping its < and > signs, so the markup itself still works.',
  keywords: [
    'unescape html',
    'html unescape',
    'decode html',
    'html to text',
    'amp to ampersand',
    'character reference',
    'numeric entity',
    'nbsp',
    'decode entities',
  ],
  faq: [
    {
      q: 'Why did &#150; turn into an en dash and not a control character?',
      a: 'Browsers read the numbers 128 to 159 as Windows-1252 characters, because old pages used them that way. This tool does the same, so the result matches what a page shows.',
    },
    {
      q: 'What happens to something that looks like an entity but is not one?',
      a: 'It is left exactly as written. &bogus; stays &bogus;, and a lone & is kept. Where a browser would read a known name at the start, as in &copy2026, that is decoded the same way.',
    },
    {
      q: 'Is it safe to paste HTML from an untrusted source?',
      a: 'Yes. The text is never rendered or run. Only the entity names are handed to the browser’s parser, in an inert document that loads nothing.',
    },
    {
      q: 'Can it encode text as well?',
      a: 'Yes. Switch Direction to Encode, or use the swap button to send the result back. This page just opens in decoding mode.',
    },
  ],
  accepts: {
    kinds: ['text/plain', 'text/html'],
    maxFiles: 1,
    action: 'Decode HTML entities',
    intent: 'convert',
    relevance: 10,
    text: ['html'],
  },
  produces: { kinds: ['text/plain'] },
  preset: { of: 'code/html-entity-encoder', values: { direction: 'decode' } },
});
