import { defineStrings } from '@/lib/strings';

export const s = defineStrings('code/httpie-command-generator', {
  method: 'Method',
  url: 'URL',
  urlPlaceholder: 'https://api.example.com/v1/items',
  headers: 'Headers',
  headersHelp: 'One per line, as Name: value.',
  bodyKind: 'Body',
  none: 'None',
  json: 'JSON',
  form: 'Form',
  text: 'Text',
  body: 'Body content',
  bodyHelp: 'For a form, one field per line as name=value.',
  multiline: 'One argument per line',
  verbose: 'Show the request too (--verbose)',
  follow: 'Follow redirects (--follow)',
  offline: 'Build without sending (--offline)',
  formTitle: 'Request',
  resultTitle: 'Command',
  codeTitle: 'Shell',
  rawJson:
    'The JSON is passed whole with --raw (HTTPie 3.0 or later), because it is not a flat object with plain keys, or it holds integers too large to rebuild exactly.',
  rawForm:
    'The form is passed encoded with --raw (HTTPie 3.0 or later), because a field name or value contains a character HTTPie would read as an instruction.',
  rawText: 'The text is passed with --raw, which needs HTTPie 3.0 or later.',
  contentTypeAdded: (type: string) =>
    `A Content-Type: ${type} header is added so the server is told what the --raw body is.`,
  backslash: (name: string) =>
    `The ${name} header contains a backslash, which HTTPie reads as an escape before : = @ or ;. Check that the value arrives as you meant.`,
});
