import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'json-minifier',
  category: 'data',
  title: 'JSON Minifier',
  description:
    'Strip the spaces, tabs and line breaks out of JSON and see how many bytes it saves, with the document validated as you go.',
  intro:
    'Indentation makes JSON easy to read and wasteful to send. Paste a document and it comes back on a single line with every space between tokens removed, ready for an environment variable, a request body, a fixture file or a database column. Spaces inside strings are data, so they stay. Under the result you see the size before and after, in UTF-8 bytes, and the share that was saved.\n\nThe document is validated on the way: if it is not JSON, you get the line and column where it breaks instead of a broken result. Numbers keep the exact digits you wrote.',
  keywords: [
    'compact json',
    'compress json',
    'one line json',
    'remove whitespace',
    'shrink json',
    'uglify json',
    'single line',
    'json size',
  ],
  related: [
    'code/json-formatter',
    'data/json-sort-keys',
    'data/json-string-escape',
    'data/json-diff',
  ],
  howItWorks: [
    'The text is read by a strict JSON parser, which stops at the first mistake and says where it is.',
    'The document is written back out with nothing between its tokens: no spaces, no tabs, no line breaks. Numbers and the order of keys are copied unchanged. Strings keep their content, but an escape that JSON does not need, such as \\u00e9 or \\/, is written as the character itself, which is never longer.',
    'The sizes compare the UTF-8 bytes of your input and of the result, the figure that matters when the JSON is stored or sent.',
  ],
  faq: [
    {
      q: 'How much smaller will my JSON get?',
      a: 'It depends on the indentation. A document indented with two spaces often loses a fifth to a third of its size, one indented with four spaces even more. The exact saving for your document is shown under the result.',
    },
    {
      q: 'Does minifying change the data?',
      a: 'No. Only the whitespace between tokens is removed, and key order and numbers stay exactly as written. Strings hold the same text, though an unneeded escape such as \\u00e9 is written as the plain character é. The one exception is a key repeated in the same object: JSON keeps only its last value, and a warning says where the repeat was.',
    },
    {
      q: 'Is minified JSON the same as compressed JSON?',
      a: 'No. Minifying removes characters that carry no meaning, and the result is still plain JSON that any program reads. Compression such as gzip goes further but produces binary data that must be decompressed first. Servers often do both.',
    },
    {
      q: 'Is there a size limit?',
      a: 'Documents up to 5 MB of text. Everything happens in this browser tab, so nothing is uploaded.',
    },
  ],
  accepts: {
    kinds: ['application/json'],
    maxFiles: 1,
    action: 'Minify',
    intent: 'compress',
    relevance: 50,
    text: ['json'],
  },
  produces: { kinds: ['application/json'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
