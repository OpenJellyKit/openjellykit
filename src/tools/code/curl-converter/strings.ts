import { defineStrings } from '@/lib/strings';

export const s = defineStrings('code/curl-converter', {
  target: 'Convert to',
  fetch: 'JavaScript (fetch)',
  axios: 'JavaScript (Axios)',
  python: 'Python (requests)',
  go: 'Go (net/http)',
  php: 'PHP (curl)',
  inputLabel: 'curl command',
  inputPlaceholder: "curl 'https://api.example.com/items' -H 'Accept: application/json'",
  resultLabel: 'Code',
  sample: `curl 'https://api.example.com/v1/orders?status=open' \\
  -X POST \\
  -H 'Accept: application/json' \\
  -H 'Content-Type: application/json' \\
  -H 'Authorization: Bearer demo-token-1234' \\
  --data-raw '{"customer":"Zoë Müller","items":[{"sku":"MUG-01","qty":2}],"note":"Leave at the café ☕"}' \\
  --compressed \\
  -m 30`,
  ignoredOption: (option: string) =>
    `${option} was left out: it only changes how curl itself runs, or has no equivalent in this code.`,
  unknownOption: (option: string) =>
    `${option} is not an option this tool knows, so it was left out.`,
  readsFile: (option: string, path: string) =>
    `${option} reads "${path}" from disk, which this tool cannot do. Put that file's contents into the code yourself.`,
  extraUrl: (url: string) => `Only the first address was converted. ${url} was left out.`,
  moreCommands:
    'Only the curl command was converted. Whatever follows a |, ;, && or similar was left out.',
  noPassword:
    'No password was given with -u, so the code uses an empty one. curl would have asked for it.',
  otherAuth: (option: string) =>
    `${option} asks for another kind of login. The code uses basic authentication, which the server may refuse.`,
  badHeader: (header: string) => `"${header}" is not a valid header line, so it was left out.`,
  insecure:
    'fetch has no way to skip certificate checks, so -k (--insecure) has no effect in this code.',
  partType:
    "Go's CreateFormFile always labels a file as application/octet-stream, so the file's ;type= was dropped.",
});
