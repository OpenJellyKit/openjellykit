import { formatNumber } from '@/lib/format';
import { defineStrings, plural } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('code/regex-match-extractor', {
  pattern: 'Pattern',
  patternPlaceholder: 'e.g. #\\w+',
  ignoreCase: 'Ignore case (i)',
  multiline: 'Multiline (m)',
  dotAll: 'Dot matches newline (s)',
  unicode: 'Unicode (u)',
  take: 'Extract',
  wholeMatch: 'Whole match',
  oneGroup: 'One group',
  allGroups: 'All groups',
  group: 'Group',
  groupPlaceholder: '1 or a name',
  groupHelp: 'A group number from 1, or the name of a named group.',
  format: 'Output',
  lines: 'Lines',
  csv: 'CSV',
  json: 'JSON',
  unique: 'Remove duplicates',
  inputLabel: 'Text',
  inputPlaceholder: 'Text to search',
  outputLabel: 'Extracted',
  sample:
    'Order #4471 shipped to Ines Duarte <ines.duarte@example.pt> on 2026-03-14.\nOrder #4472 for Kwame Mensah <kwame@mensah.example.com>, invoice copy to billing@mensah.example.com.\nOrder #4473 is waiting on stock. Questions: support@shop.example (reply within 2 days).\nResent to ines.duarte@example.pt on 2026-03-16.',
  noGroups: 'This pattern has no capture groups.',
  noGroupsDetail: 'Wrap the part you want in parentheses, or extract the whole match.',
  enterGroup: 'Enter a group number or name.',
  noSuchGroupNumber: (group: number, count: number) =>
    plural(count, {
      one: `There is no group ${group}: this pattern has 1 group.`,
      other: `There is no group ${group}: this pattern has ${count} groups.`,
    }),
  noSuchGroupName: (name: string) => `This pattern has no group named “${name}”.`,
  tooSlow: 'This pattern took too long and was stopped.',
  tooSlowDetail: 'Nested or overlapping quantifiers can make matching take exponential time.',
  noMatches: 'No matches.',
  extracted: (count: number) =>
    plural(count, {
      one: '1 match extracted.',
      other: `${formatNumber(count, 0)} matches extracted.`,
    }),
  extractedUnique: (count: number, unique: number) =>
    plural(count, {
      one: `1 match, ${formatNumber(unique, 0)} unique.`,
      other: `${formatNumber(count, 0)} matches, ${formatNumber(unique, 0)} unique.`,
    }),
  truncated: (limit: number) =>
    `Stopped after the first ${formatNumber(limit, 0)} matches. Narrow the pattern or the text to get the rest.`,
});
