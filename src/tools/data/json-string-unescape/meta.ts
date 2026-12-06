import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'json-string-unescape',
  category: 'data',
  title: 'JSON String Unescaper',
  description:
    'Decode a JSON string literal back into readable text, turning \\n, \\" and \\u00e9 style escapes into real characters.',
  intro:
    'Logs, API responses and config files often hold text that was escaped to fit inside JSON: a stack trace full of \\n, a message with \\" around every quotation, accented names written as \\u00e9. Paste the literal here, with or without its surrounding quotes, and read it the way it was meant to be read.\n\nIf the literal is broken, for example by a stray quote or a backslash JSON does not recognise, you are told the line and column of the problem instead of getting half a result.',
  keywords: [
    'decode json string',
    'unescape quotes',
    'unescape newline',
    'parse string literal',
    'json decode text',
    'unicode unescape',
    'readable log message',
  ],
  faq: [
    {
      q: 'Do I need to include the surrounding double quotes?',
      a: 'No. If the text starts and ends with a double quote, they are treated as the ends of the literal; otherwise the whole input is read as the inside of a string. Line breaks at either end are ignored.',
    },
    {
      q: 'Why is my Windows path rejected?',
      a: 'In JSON a backslash starts an escape, so C:\\Users is not valid: \\U is not an escape JSON knows. A real backslash is written \\\\. The error names the column of the first such backslash.',
    },
    {
      q: 'What about text that was escaped twice?',
      a: 'Unescape it once, paste the result back into the input, and it is unescaped again. Each pass removes one layer of escaping.',
    },
  ],
  accepts: {
    kinds: ['text/plain'],
    maxFiles: 1,
    action: 'Unescape JSON string',
    intent: 'convert',
    relevance: 10,
  },
  produces: { kinds: ['text/plain'] },
  preset: { of: 'data/json-string-escape', values: { direction: 'unescape' } },
});
