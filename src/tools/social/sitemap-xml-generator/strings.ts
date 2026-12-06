import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('social/sitemap-xml-generator', {
  inputLabel: 'Addresses',
  inputPlaceholder:
    'One address per line. A line may add its own date, frequency or priority after a space.',
  outputLabel: 'sitemap.xml',
  sample: [
    'https://example.com/',
    'https://example.com/about/',
    'https://example.com/blog/ 2026-11-30 weekly 0.8',
    'https://example.com/blog/first-firing/ 2026-10-02',
    'https://example.com/shop/mugs?colour=sea&size=large',
    '# Lines starting with # are ignored',
    'https://example.com/café/menu/',
  ].join('\n'),
  lastmod: 'Last modified',
  lastmodNone: 'Leave out',
  lastmodToday: 'Today',
  lastmodDate: 'A date',
  lastmodValue: 'Date',
  lastmodHelp: 'As YYYY-MM-DD, or a full time such as 2026-12-01T09:30:00+00:00.',
  changefreq: 'Change frequency',
  priority: 'Priority',
  omit: 'Leave out',
  always: 'Always',
  hourly: 'Hourly',
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
  yearly: 'Yearly',
  never: 'Never',
  defaultsHelp: 'Applies to every line that does not set its own.',
  noAddresses: 'There are no addresses to list. Put one full address on each line.',
  badUrl: (line: number, text: string) =>
    `Line ${line}: "${text}" is not a full address starting with http:// or https://.`,
  tooLongUrl: (line: number) =>
    `Line ${line}: the address is 2,048 characters or longer, which sitemaps do not allow.`,
  badToken: (line: number, text: string) =>
    `Line ${line}: "${text}" is not a date, a change frequency or a priority between 0.0 and 1.0.`,
  repeatedToken: (line: number, text: string) =>
    `Line ${line}: "${text}" sets something the line has already set.`,
  badDate: (text: string) =>
    `"${text}" is not a date. Write it as YYYY-MM-DD, or as a full time with a time zone, such as 2026-12-01T09:30:00+00:00.`,
  tooMany: (count: number) =>
    `There are ${count.toLocaleString('en-US')} addresses. One sitemap may list at most 50,000; split them into several files and list those in a sitemap index.`,
  summary: (count: number) => `${pluralize(count, 'address', 'addresses')} listed.`,
  duplicates: (count: number) =>
    `${pluralize(count, 'repeated address', 'repeated addresses')} left out.`,
  hosts: (count: number) =>
    `The addresses are on ${count} different sites. A sitemap is normally read only for addresses on the site it is published on.`,
  combined: (parts: string[]) => parts.join(' '),
});
