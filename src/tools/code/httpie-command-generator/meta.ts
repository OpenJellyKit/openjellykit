import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'httpie-command-generator',
  category: 'code',
  title: 'HTTPie Command Generator',
  description:
    'Build an HTTPie command from a method, URL, headers and body, quoted correctly for bash and zsh and ready to paste into a terminal.',
  intro:
    'Fill in the request and copy an http command for HTTPie, the friendly command-line client. Headers become Name:value items, a flat JSON object becomes key=value and key:=value items, and form fields are sent with --form.\n\nEverything is quoted for a POSIX shell such as bash or zsh, so spaces, quotes and dollar signs reach HTTPie untouched. When a body cannot be written as items without changing its meaning, it is passed whole with --raw instead, and a note says why.',
  keywords: [
    'httpie',
    'http cli',
    'command line http request',
    'terminal api call',
    'httpie json',
    'httpie post',
    'curl alternative',
    'shell command',
  ],
  related: [
    'code/curl-generator',
    'code/fetch-code-generator',
    'code/axios-code-generator',
    'code/curl-converter',
    'code/http-headers-reference',
    'code/url-parser',
  ],
  howItWorks: [
    'The URL is checked and written the way it will be sent. Header lines become Name:value items; an empty value is written as Name; so that HTTPie sends it empty rather than removing it.',
    'In a flat JSON object, string values become key=value and numbers, booleans, null, arrays and nested objects become key:=value with the JSON written out.',
    'Keys with spaces, brackets or separators, values beginning with = or @, arrays at the top level and integers beyond JavaScript’s exact range all switch the body to --raw, which sends it whole with every value exactly as typed.',
    'Each argument is single-quoted only when the shell would otherwise change it.',
  ],
  faq: [
    {
      q: 'Does this work in PowerShell or the Windows command prompt?',
      a: 'The quoting is for POSIX shells: bash, zsh and sh. Fish, PowerShell and cmd.exe treat quotes or backslashes differently, so a value with spaces or quotes may need rewriting there. Windows Subsystem for Linux and Git Bash work as written.',
    },
    {
      q: 'Which HTTPie version do I need?',
      a: 'Item syntax works in every recent version. The --raw option, used for text bodies and for JSON that items cannot express, arrived in HTTPie 3.0.',
    },
    {
      q: 'Why is the method always written out?',
      a: 'HTTPie guesses GET without a body and POST with one. Writing the method keeps the command correct for a DELETE with a body or a POST without one, and makes it easier to read.',
    },
    {
      q: 'Is anything sent from this page?',
      a: 'No. The tool only writes the command; you run it yourself. The form is not saved in the address bar, so a token in a header stays out of your history.',
    },
  ],
  // The form opens on the example this page has always shown.
  preset: {
    of: 'code/fetch-code-generator',
    values: {
      target: 'httpie',
      url: 'https://api.example.com/v1/tickets?notify=true',
      headers: 'Authorization: Bearer YOUR_TOKEN\nX-Request-Id: 7f3a9c',
      body: '{\n  "title": "Printer on floor 3 is offline",\n  "priority": 2,\n  "tags": ["hardware", "office"]\n}',
    },
  },
});
