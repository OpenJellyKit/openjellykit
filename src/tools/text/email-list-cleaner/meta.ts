import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'email-list-cleaner',
  category: 'text',
  title: 'Email List Cleaner',
  description:
    'Tidy a list of email addresses: trim, lower-case, remove duplicates, reject malformed entries and sort by domain.',
  intro:
    'Paste a mailing list exported from a spreadsheet, a sign-up form or an address book, one address per line or separated by commas or semicolons. Stray spaces, mailto: prefixes, quotes and “Name <address>” wrappers are stripped, every address is lower-cased, repeats are removed without regard to case, and the list comes back grouped by domain, ready to import.\n\nEntries that are not shaped like an email address are left out and counted, and you can switch to Rejected entries to see exactly which ones they were and fix them by hand. The check is about form only: nothing is sent anywhere, so no mailbox is contacted.',
  keywords: [
    'deduplicate emails',
    'remove duplicate emails',
    'validate email syntax',
    'mailing list cleanup',
    'lowercase emails',
    'sort emails by domain',
    'newsletter list',
    'bulk email validator',
    'contact list tidy',
  ],
  related: [
    'text/extract-emails',
    'text/remove-duplicate-lines',
    'text/sort-lines',
    'text/trim-whitespace',
    'text/lowercase',
  ],
  howItWorks: [
    'The list is split at line breaks, commas and semicolons, then at spaces. From “Name <address>” only the address is kept; mailto:, quotes, brackets, invisible characters and a final full stop are removed.',
    'Each entry is checked against the rules for an address: one @, a part before it of up to 64 bytes without leading, trailing or doubled dots, and a domain of at least two parts ending in a top-level domain of letters.',
    'Addresses in any alphabet are accepted, such as иван@почта.рф, and accents are normalised so that the same address typed two ways counts once.',
    'Duplicates are found without regard to case. The first one found is kept, then the list is sorted by domain and then by name, A to Z, or by address, or left in its original order.',
  ],
  faq: [
    {
      q: 'Does it check whether the mailboxes exist?',
      a: 'No. It checks that each entry is shaped like a deliverable address. Finding out whether a mailbox exists means contacting the mail server, and this tool sends nothing anywhere. Use your mailing service’s bounce reports for that.',
    },
    {
      q: 'Is it safe to lower-case the part before the @?',
      a: 'For practically every mail provider, yes: they ignore case in the name. The standard allows a server to treat it as case sensitive, so if you know yours does, choose Letter case: Domain only or As written. Duplicates are always found without regard to case.',
    },
    {
      q: 'Why was a valid-looking address rejected?',
      a: 'Addresses with a quoted name ("john smith"@example.com), an IP address instead of a domain, or a domain with no dot (admin@localhost) are rejected on purpose: they are technically allowed but almost never belong on a mailing list. A typing slip such as a double @, two dots in a row or a missing top-level domain is also rejected.',
    },
    {
      q: 'How large a list can it handle?',
      a: 'Up to 5 MB of text, which is roughly 200,000 addresses. A list that size is cleaned in about a second.',
    },
  ],
  accepts: {
    kinds: ['text/plain', 'text/csv'],
    maxFiles: 1,
    action: 'Clean an email list',
    intent: 'edit',
    relevance: 25,
    boostWhen: ['containsEmails'],
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 5 * 1024 * 1024, maxInputBytes: 5 * 1024 * 1024 },
});
