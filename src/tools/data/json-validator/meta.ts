import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'json-validator',
  category: 'data',
  title: 'JSON Validator',
  description:
    'Check whether JSON is valid and see the exact line and column of the first error, with a plain hint on how to fix it.',
  intro:
    'Paste JSON or drop a .json file to find out whether it is valid. If it is not, you get the line and column of the first problem, the offending part of that line highlighted, and a hint written for the mistake it most likely is: a trailing comma, single quotes, a comment, an unclosed bracket and where it was opened, and so on.\n\nValid documents get a summary of their shape and a list of things that parse but often cause trouble: duplicate keys, integers too large to survive a JavaScript parser, and broken Unicode escapes. Everything is checked in your browser.',
  keywords: [
    'json lint',
    'check json',
    'json syntax',
    'json error',
    'parse error',
    'trailing comma',
    'duplicate keys',
    'unexpected token',
    'line and column',
  ],
  related: [
    'code/json-formatter',
    'data/json-viewer',
    'data/json-studio',
    'data/csv-json-converter',
    'data/json-sort-keys',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The text is read by a strict parser that follows RFC 8259, the JSON standard, rather than by the browser, whose error messages and positions differ from one browser to the next.',
    'At the first character that cannot be valid JSON it stops and reports the line, the column (counted in characters, a tab counting as one) and what it expected there.',
    'The mistake is matched against common causes, such as comments, single quotes, missing commas or Python-style True and None, to suggest a fix.',
    'For valid JSON it counts values, keys and nesting depth, and lists duplicate keys and numbers that lose precision, each with its path.',
  ],
  faq: [
    {
      q: 'Why does it only show one error?',
      a: 'After the first syntax error the rest of the document cannot be read reliably: one missing quote can make everything after it look wrong. Fix the error shown and the check runs again as you type.',
    },
    {
      q: 'Are comments and trailing commas allowed?',
      a: 'Not in JSON. Some tools read relaxed variants such as JSONC or JSON5, which allow them, but a standard JSON parser rejects both, so this validator reports them as errors.',
    },
    {
      q: 'Why is valid JSON shown with warnings?',
      a: 'Duplicate keys, integers above 2^53 that cannot be stored exactly, numbers beyond the range of a double and lone surrogate escapes are allowed by the grammar but are read differently by different programs. They are listed so you can decide whether they matter.',
    },
    {
      q: 'How large a document can it check?',
      a: 'Up to 10 MB of text, pasted or as a file. Files are read as UTF-8. Checking runs in the background, so the page stays responsive while a large document is parsed.',
    },
    {
      q: 'Is my JSON sent anywhere?',
      a: 'No. The parser runs in this browser tab, and the text is not uploaded or stored.',
    },
  ],
  accepts: {
    kinds: ['application/json'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Validate',
    intent: 'inspect',
    relevance: 60,
    boostWhen: ['parseError'],
    text: ['json'],
  },
  limits: { maxTextBytes: 10 * 1024 * 1024, maxInputBytes: 10 * 1024 * 1024 },
});
