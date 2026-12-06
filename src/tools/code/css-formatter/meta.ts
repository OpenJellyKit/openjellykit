import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'css-formatter',
  category: 'code',
  title: 'CSS Formatter',
  description:
    'Beautify CSS with consistent indentation and one declaration per line, or minify it in the same place.',
  intro:
    'Paste a stylesheet, however cramped or untidy, and get it back laid out the same way every time: each rule on its own lines, one declaration per line, and nested @media, @supports and @layer blocks indented by level. Choose two spaces, four spaces or tabs.\n\nSwitch the mode to Minify when you need the opposite: comments and whitespace are removed and the size saved is shown. Formatting uses Prettier and minifying uses csso, both running in this tab.',
  keywords: [
    'beautify css',
    'prettify',
    'pretty print',
    'indent',
    'stylesheet',
    'tidy',
    'clean up',
    'unminify',
    'prettier',
    'scss',
  ],
  related: ['code/css-minifier', 'code/html-formatter', 'code/json-formatter', 'code/diff-checker'],
  flags: { needsWorker: true },
  howItWorks: [
    'Your CSS is parsed with Prettier’s PostCSS-based parser and printed again with its standard layout, at the indentation you choose.',
    'Values, strings, selectors and comments are kept; what changes is the spacing, the line breaks and small details of notation such as quotes and leading zeros.',
    'In Minify mode csso parses the stylesheet, drops whitespace and ordinary comments, shortens values where the result is identical, and can merge rules that share selectors or declarations.',
    'The work runs in a background worker, so a large stylesheet never freezes the page.',
  ],
  faq: [
    {
      q: 'What happens if my CSS has a syntax error?',
      a: 'Nothing is guessed. The tool stops and names the line and column where the parser gave up, such as an unexpected closing brace, so you can fix it at the source.',
    },
    {
      q: 'Does it work with SCSS or Less?',
      a: 'Plain CSS is what it is built for. SCSS or Less that is also valid CSS syntax, such as nested rules, usually formats fine, but mixins and other preprocessor-only syntax may be rejected.',
    },
    {
      q: 'Is anything uploaded?',
      a: 'No. Prettier and csso are loaded into this page the first time you use them and run on your device. Your stylesheet is never sent anywhere.',
    },
    {
      q: 'How large a stylesheet can it handle?',
      a: 'Up to 2 MB of text. Larger input is turned away with a message before anything is processed.',
    },
  ],
  accepts: {
    kinds: ['text/css'],
    maxFiles: 1,
    action: 'Format',
    intent: 'edit',
    relevance: 70,
    bestFor: ['text/css'],
  },
  produces: { kinds: ['text/css'] },
  limits: { maxTextBytes: 2 * 1024 * 1024 },
});
