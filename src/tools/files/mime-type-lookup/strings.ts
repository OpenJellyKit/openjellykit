import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('files/mime-type-lookup', {
  inputLabel: 'Extensions, file names or MIME types',
  placeholder: 'One per line: .webp, report.docx, image/svg+xml, audio/*',
  sample: '.webp\nreport.docx\nimage/svg+xml\naudio/mp3\nvideo/*\n.xyz',
  resultTitle: 'Lookup',
  emptyHint: 'Type an extension or a MIME type, one per line.',

  summary: (found: number, total: number) =>
    total === 1 ? (found === 1 ? 'Found.' : 'Not found.') : `${found} of ${total} found.`,
  results: 'Results',
  colQuery: 'You typed',
  colMime: 'MIME type',
  colExtensions: 'Extensions',
  notFound: 'Not in the table',
  none: 'None registered',
  aliasNote: (typed: string, standard: string) =>
    `${typed} is not a registered type. Servers and browsers expect ${standard}.`,
  unknownNote: (query: string) =>
    `${query} is not in this tool's table of about 140 common types. Unusual and vendor-specific types may still exist.`,
  wildcardNote: (query: string, count: number) => `${query} matches ${count} types in the table.`,
  tooManyLines: (limit: number) => `Look up at most ${limit} lines at a time.`,
  notAQuery: (query: string) =>
    `“${query}” is neither an extension nor a MIME type. A MIME type looks like type/subtype.`,
});
