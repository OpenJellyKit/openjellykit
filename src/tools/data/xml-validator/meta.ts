import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'xml-validator',
  category: 'data',
  title: 'XML Validator',
  description:
    'Check that XML is well-formed and see the exact line and column of the first error, with the line shown.',
  intro:
    'When a feed, a sitemap or a config file is rejected with a vague parse error, paste it here or drop the file. You get a clear verdict: either the document is well-formed, with a count of its elements, attributes and nesting, or the first problem is named in plain words with its line, its column and the surrounding lines marked with a caret.\n\nThe check follows the XML 1.0 well-formedness rules. It does not validate against a DTD or an XSD schema, and it says so in the result.',
  keywords: [
    'well-formed',
    'xml lint',
    'xml syntax check',
    'parse error',
    'xml error line',
    'unclosed tag',
    'sitemap check',
    'rss feed check',
    'malformed xml',
    'xml checker',
  ],
  related: [
    'data/xml-formatter',
    'data/yaml-json-converter',
    'data/json-validator',
    'code/json-formatter',
  ],
  howItWorks: [
    'The text is read once, start to finish, by a checker that applies the XML 1.0 rules: exactly one root element, tags closed in the right order, legal names, quoted and unique attributes, and valid entity and character references.',
    'It stops at the first problem, because everything after a broken tag is guesswork, and shows that line with the two before it.',
    'Entities declared in the document’s own DOCTYPE are recognised. When the DOCTYPE points to an external DTD, unknown entities are accepted and the result says they were not checked.',
    'Columns count characters, so accented letters and emoji earlier on the line do not throw the position off.',
  ],
  faq: [
    {
      q: 'What is the difference between well-formed and valid?',
      a: 'Well-formed means the document follows the syntax of XML itself, which every parser requires. Valid means it also matches a particular DTD or XSD schema, such as the one for sitemaps. This tool checks the first; it does not check against a schema.',
    },
    {
      q: 'Why does it only show one error?',
      a: 'After the first well-formedness error a parser cannot know what the rest of the document was meant to be, so later errors are often side effects of the first. Fix it and check again.',
    },
    {
      q: 'Is my file uploaded?',
      a: 'No. The file is read and checked by code running in this browser tab. Nothing is sent anywhere.',
    },
    {
      q: 'Which files can it read?',
      a: 'Text up to 5 MB, typed, pasted or dropped. Files are read as UTF-8, which covers almost all XML in use; a file in another encoding may show odd characters but its structure is still checked.',
    },
  ],
  accepts: {
    kinds: ['application/xml'],
    maxFiles: 1,
    action: 'Validate',
    intent: 'inspect',
    relevance: 55,
    boostWhen: ['parseError'],
    text: ['xml'],
  },
  limits: { maxTextBytes: 5 * 1024 * 1024, maxInputBytes: 5 * 1024 * 1024 },
});
