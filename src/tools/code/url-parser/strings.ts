import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('code/url-parser', {
  inputLabel: 'URL',
  inputPlaceholder: 'https://user@shop.example.com:8443/en/items/42?color=blue#reviews',
  sample:
    'https://ada:s3cret@shop.example.com:8443/en/caf%C3%A9/menu%20items/?sort=price&tag=vegan&tag=gluten%20free&q=cr%C3%A8me+br%C3%BBl%C3%A9e#reviews',
  resultTitle: 'Parts',
  emptyHint: 'Paste a URL to see its protocol, host, port, path, parameters and fragment.',
  summary: (scheme: string) => `A valid ${scheme} URL.`,
  parts: 'Parts',
  protocol: 'Protocol',
  username: 'Username',
  password: 'Password',
  hostname: 'Hostname',
  port: 'Port',
  origin: 'Origin',
  path: 'Path',
  query: 'Query',
  fragment: 'Fragment',
  fragmentDecoded: 'Fragment, decoded',
  normalized: 'Normalized URL',
  notSet: 'Not set',
  defaultPort: (port: string) => `${port} (the default)`,
  writtenAs: (host: string) => `Written as ${host}`,
  segments: (count: number) => `Path segments (${count})`,
  parameters: (count: number) => `Query parameters (${count})`,
  numberColumn: '#',
  segmentColumn: 'As written',
  decodedColumn: 'Decoded',
  nameColumn: 'Name',
  valueColumn: 'Value',
  repeated: (names: string) =>
    `Repeated parameter names: ${names}. A server may read the first, the last or all of them.`,
  passwordWarning:
    'This URL carries a password in plain text. Anyone who sees the link, or a log that records it, can read it.',
  assumedScheme: 'No scheme was given, so it was read as https://.',
  notAUrl: 'That could not be read as a URL.',
  notAUrlDetail:
    'Check for spaces or missing parts. A full URL starts with a scheme such as https://.',
  oneUrl: (lines: number) => `Paste one URL at a time; this text has ${pluralize(lines, 'line')}.`,
  tooManyParameters: (shown: number, total: number) =>
    `Showing the first ${shown} of ${total} parameters.`,
});
