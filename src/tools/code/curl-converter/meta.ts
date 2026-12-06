import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'curl-converter',
  category: 'code',
  title: 'cURL to Code Converter',
  description:
    'Turn a curl command into JavaScript fetch, Axios, Python requests, Go or PHP code, with headers, body and auth carried over.',
  intro:
    "Paste a curl command, for example one copied from your browser's developer tools with \"Copy as cURL (bash)\", and get the same request written for fetch, Axios, Python requests, Go net/http or PHP's curl extension. The method, URL, headers, body, form fields and file uploads, basic auth, timeout, redirect and certificate settings all carry over.\n\nThe command is read the way bash reads it, with single, double and $'…' quotes and line continuations. Anything that cannot be carried over exactly, such as an option with no equivalent or data read from a file, is listed under the result instead of being dropped without a word. Nothing is sent anywhere: the command is only read.",
  keywords: [
    'curl to fetch',
    'curl to python',
    'curl to axios',
    'curl to go',
    'curl to php',
    'copy as curl',
    'requests',
    'http request code',
    'api snippet',
    'convert curl',
  ],
  related: [
    'code/curl-generator',
    'code/fetch-code-generator',
    'code/axios-code-generator',
    'code/http-client',
    'code/json-formatter',
    'code/url-parser',
  ],
  howItWorks: [
    'The command is split into words the way a POSIX shell such as bash splits it. Nothing is expanded: $HOME stays $HOME.',
    'curl options are read as curl reads them, including bundled short flags like -sSL, so -d implies POST and a form content type, -G moves data into the query string and --json adds JSON headers.',
    'The request is then written out for the language you choose, with every string escaped for that language and the body kept byte for byte.',
    'Options that cannot be expressed, and things the code would have to read from disk, are listed under the result.',
  ],
  faq: [
    {
      q: 'Does this tool send my request or see my tokens?',
      a: 'No. The command is only read and rewritten in your browser. No request is made, and nothing you paste leaves the page.',
    },
    {
      q: 'Can it read a command copied for Windows?',
      a: 'It reads POSIX shell syntax (bash, zsh, sh). A command copied as "cURL (cmd)" uses ^ escapes and is refused with a message; in your browser\'s developer tools choose "Copy as cURL (bash)" instead.',
    },
    {
      q: 'Why does the JSON body appear as a string instead of an object?',
      a: 'Because curl sends the bytes you give it, and the generated code does the same. Turning the body into an object and back could change number precision, key order or spacing.',
    },
    {
      q: 'What happens to redirects and file uploads?',
      a: 'Python, Go and PHP follow redirects only if the command used -L, as curl does. fetch and Axios follow them by default. Files sent with -F are read from disk in the generated code (with openAsBlob in Node.js 20 or later for fetch and Axios), so check the paths.',
    },
    {
      q: 'How long can the command be?',
      a: 'Up to 1 MB of text. Longer bodies are better kept in a file and read by the code.',
    },
  ],
  accepts: {
    kinds: ['text/x-shellscript'],
    maxFiles: 1,
    action: 'Convert cURL command',
    intent: 'convert',
    relevance: 10,
    text: ['curlCommand'],
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 1024 * 1024 },
});
