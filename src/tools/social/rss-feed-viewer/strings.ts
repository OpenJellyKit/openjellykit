import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('social/rss-feed-viewer', {
  inputLabel: 'Feed XML',
  inputPlaceholder: 'Paste the XML of an RSS or Atom feed, or open the file',
  dropFile: 'Drop a feed file (.xml, .rss, .atom)',
  resultTitle: 'Feed',
  emptyHint: 'Paste a feed or open a feed file to see its items and any problems in it.',
  order: 'Items',
  orderFeed: 'As in the feed',
  orderNewest: 'Newest first',

  notXml: (problem: string) =>
    `This is not well-formed XML, so no feed reader can read it. ${problem}`,
  notAFeed: (root: string) =>
    `The document’s root element is <${root}>, not <rss>, <feed> or <rdf:RDF>, so it is not an RSS or Atom feed.`,
  empty: 'Paste a feed or open a feed file.',

  rss2: (version: string) => `RSS ${version}`,
  rss1: 'RSS 1.0 (RDF)',
  atom: 'Atom 1.0',

  summaryClean: (format: string, items: string) => `A valid ${format} feed with ${items}.`,
  summaryWarnings: (format: string, items: string, warnings: string) =>
    `A readable ${format} feed with ${items} and ${warnings}.`,
  summaryErrors: (format: string, items: string, errors: string) =>
    `A ${format} feed with ${items} and ${errors} that some readers will reject.`,
  items: (n: number) => pluralize(n, 'item'),
  warnings: (n: number) => pluralize(n, 'warning'),
  errors: (n: number) => pluralize(n, 'error'),

  statFormat: 'Format',
  statItems: 'Items',
  statNewest: 'Newest item',
  statProblems: 'Problems',
  none: 'None',
  unknownDate: 'No date',

  channelTitle: 'Channel',
  feedTitle: 'Title',
  link: 'Link',
  description: 'Description',
  language: 'Language',
  updated: 'Last updated',
  generator: 'Made with',
  author: 'Author',
  id: 'Identifier',
  published: 'Published',
  summary: 'Summary',
  enclosure: 'Attachment',
  enclosureValue: (url: string, type: string, size: string) =>
    size ? `${url} (${type}, ${size})` : `${url} (${type})`,
  untitled: '(untitled)',

  problemsTitle: 'Problems',
  colWhere: 'Where',
  colLevel: 'Level',
  colProblem: 'Problem',
  error: 'Error',
  warning: 'Warning',
  whereChannel: 'Channel',
  whereItem: (n: number) => `Item ${n}`,
  moreProblems: (shown: number, total: number) =>
    `Showing the first ${shown} of ${total} problems.`,

  itemsTitle: 'Items',
  colNumber: '#',
  colTitle: 'Title',
  colDate: 'Date',
  colLink: 'Link',
  moreItems: (shown: number, total: number) => `Showing the first ${shown} of ${total} items.`,
  noItems: 'The feed has no items.',
  itemTitle: (n: number, title: string) => `${n}. ${title}`,
  dateTime: (date: string, time: string) => `${date} ${time} UTC`,

  sample: `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>Allotment Notes</title>
    <link>https://allotment.example.com/</link>
    <description>Weekly notes from a small vegetable plot: what to sow, what went wrong.</description>
    <language>en-gb</language>
    <lastBuildDate>Thu, 04 Dec 2026 08:15:00 GMT</lastBuildDate>
    <item>
      <title>Garlic goes in before the frost</title>
      <link>https://allotment.example.com/garlic</link>
      <guid>https://allotment.example.com/garlic</guid>
      <pubDate>Thu, 04 Dec 2026 08:00:00 GMT</pubDate>
      <dc:creator>Sam Okafor</dc:creator>
      <description>&lt;p&gt;Split the bulbs, plant each clove &lt;em&gt;pointy end up&lt;/em&gt;, 15&amp;nbsp;cm apart.&lt;/p&gt;</description>
    </item>
    <item>
      <title>Episode 12: Saving seed</title>
      <link>https://allotment.example.com/podcast/12</link>
      <guid isPermaLink="false">allotment-podcast-12</guid>
      <pubDate>Thu, 27 Nov 2026 07:30:00 +0000</pubDate>
      <description><![CDATA[Which seeds come true, and how to dry them.]]></description>
      <enclosure url="https://allotment.example.com/audio/12.mp3" length="18400512" type="audio/mpeg"/>
    </item>
    <item>
      <title>Leaf mould in a bin bag</title>
      <link>/leaf-mould</link>
      <pubDate>20 Nov 2026 18:00</pubDate>
    </item>
  </channel>
</rss>`,

  // Problems.
  missingVersion: 'The <rss> element has no version attribute; readers expect version="2.0".',
  oddVersion: (version: string) =>
    `The feed says it is RSS version ${version}; most readers expect 2.0.`,
  noChannel: 'There is no <channel> element, which every RSS feed needs.',
  manyChannels: 'There is more than one <channel>; only the first is read.',
  missingField: (name: string) => `<${name}> is missing or empty; it is required.`,
  notAbsoluteUrl: (name: string, value: string) =>
    `<${name}> is “${value}”, which is not a full web address starting with http:// or https://.`,
  badRfc822: (name: string, value: string) =>
    `<${name}> is “${value}”, which is not a date in the RFC 822 form readers expect, such as “Tue, 03 Dec 2026 09:30:00 GMT”.`,
  noTimeZone: (name: string) => `<${name}> has no time zone; it is read as UTC.`,
  twoDigitYear: (name: string) =>
    `<${name}> has a two-digit year; write all four digits to avoid misreading.`,
  badW3cDate: (name: string, value: string) =>
    `<${name}> is “${value}”, which is not a date in the form 2026-12-03T09:30:00Z.`,
  itemNeedsTitleOrDescription: 'An item needs a <title> or a <description>, and this has neither.',
  missingGuid: 'No <guid>; readers fall back on the link or title to tell items apart.',
  guidNotUrl: (value: string) =>
    `<guid> is “${value}”, which is not a web address; add isPermaLink="false" if it is only an identifier.`,
  duplicateId: (name: string, value: string, first: number) =>
    `<${name}> “${value}” is the same as item ${first}; readers may treat them as one.`,
  enclosureMissing: (attribute: string) => `<enclosure> has no ${attribute} attribute.`,
  enclosureBadLength: (value: string) =>
    `<enclosure> length “${value}” is not a whole number of bytes.`,
  noItemsWarning: 'The feed has no items yet.',
  atomNamespace:
    'The <feed> element is not in the Atom namespace (xmlns="http://www.w3.org/2005/Atom"), so readers may not recognise it.',
  atomNoAuthor: 'Neither the feed nor every entry has an <author>; Atom requires one or the other.',
  atomNoSelf:
    'There is no <link rel="self">; it is recommended so readers know the feed’s address.',
  atomEntryNeedsLink:
    'An entry with no <content> needs a <link rel="alternate"> pointing to the full text.',
  atomNoName: '<author> has no <name>, which Atom requires.',
});
