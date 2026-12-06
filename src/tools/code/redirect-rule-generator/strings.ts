import { defineStrings, plural } from '@/lib/strings';

export const s = defineStrings('code/redirect-rule-generator', {
  target: 'Server',
  apache: 'Apache (.htaccess)',
  nginx: 'Nginx',
  netlify: 'Netlify (_redirects)',
  vercel: 'Vercel (vercel.json)',
  status: 'Status',
  status301: '301',
  status302: '302',
  status307: '307',
  status308: '308',
  statusHelp:
    '301 and 308 are permanent; 302 and 307 are temporary. 307 and 308 also keep the request method.',
  trailingSlash: 'Also match a trailing slash',
  trailingSlashHelp: 'Redirect /old/ as well as /old. Netlify and Vercel handle this themselves.',
  inputLabel: 'Old and new URLs',
  inputPlaceholder: 'One redirect per line: the old path, a space, then the new path or URL',
  outputLabel: 'Rules',
  sample: `# Old path            New path or URL
/about-us              /about
/blog/2019/hello-world /blog/hello-world
/products.php?id=42    /products/blue-kettle
/team                  https://careers.example.com/
/café                  /cafe`,
  nginxHeader: '# Place these inside your server { } block.',
  netlifySkipped: (from: string) =>
    `# Not written: ${from} (Netlify cannot match a query string to an exact value)`,
  missingTarget: (line: number) =>
    `Line ${line} has only one URL. Write the old path, a space, then where it should go.`,
  tooManyParts: (line: number) =>
    `Line ${line} has more than two parts. Put %20 in place of any space inside a URL.`,
  notAPath: (line: number, value: string) =>
    `Line ${line}: “${value}” is not a path. Old URLs start with / or with http:// or https://.`,
  badTarget: (line: number, value: string) =>
    `Line ${line}: “${value}” is not a path or a web address.`,
  sameAsSource: (line: number) =>
    `Line ${line} redirects a URL to itself, which would loop forever.`,
  duplicate: (line: number, from: string, first: number) =>
    `Line ${line} redirects ${from} again; line ${first} already does.`,
  tooMany: (limit: number) => `This tool writes up to ${limit} redirects at a time.`,
  summary: (count: number) =>
    plural(count, { one: '1 redirect written.', other: `${count} redirects written.` }),
  netlifyNote: (count: number) =>
    plural(count, {
      one: '1 redirect matches a query string, which Netlify’s _redirects cannot match exactly. It is listed as a comment.',
      other: `${count} redirects match a query string, which Netlify’s _redirects cannot match exactly. They are listed as comments.`,
    }),
});
