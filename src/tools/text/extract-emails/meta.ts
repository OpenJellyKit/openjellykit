import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'extract-emails',
  category: 'text',
  title: 'Email Extractor',
  description:
    'Pull every email address out of a block of text and list them one per line, deduplicated and sorted.',
  intro:
    'Paste an email thread, a page of a document, a CSV export or a web page’s source, and every email address in it is listed one per line, ready to paste into a spreadsheet, a mail merge or a contact list. Duplicates are removed without regard to case, so Ann@Example.com and ann@example.com count once, and the list is sorted A to Z unless you want it in the order the addresses appear.\n\nThe same page pulls other things out of text too: switch Find to Links, Hashtags, Mentions, Numbers or Phone numbers, and the options for that find take the place of these.',
  keywords: [
    'email address extractor',
    'find emails',
    'scrape emails',
    'harvest email addresses',
    'email list',
    'parse emails from text',
    'deduplicate emails',
    'mailing list cleanup',
  ],
  related: [
    'text/extract-urls',
    'text/extract-phone-numbers',
    'text/email-list-cleaner',
    'text/case-converter',
    'text/text-analyzer',
    'code/regex-tester',
  ],
  howItWorks: [
    'The text is scanned once for @ signs. Around each one the tool reads the name and the domain, then keeps the address only if the domain has at least two parts and ends in a top-level domain of two or more letters.',
    'Punctuation around an address, such as angle brackets, brackets, a trailing full stop or a mailto: prefix, is left behind.',
    'The domain is written in lower case, because domains are not case sensitive; the part before the @ is kept as written.',
    'Addresses with letters from any alphabet are recognised, such as иван@почта.рф.',
  ],
  faq: [
    {
      q: 'Are addresses checked to see whether they exist?',
      a: 'No. The tool only finds text shaped like an email address. It sends nothing anywhere, so it cannot tell whether a mailbox exists or will accept mail.',
    },
    {
      q: 'Why was an address in my text not found?',
      a: 'Unusual but valid forms, such as quoted names, IP-address domains or a domain without a dot, are left out on purpose because in ordinary text they are almost always false matches. Obfuscated addresses like “name at example dot com” are not recognised either.',
    },
    {
      q: 'How much text can I paste?',
      a: 'Up to 5 MB, which is far more than a long email archive. The scan takes a fraction of a second. Two of the other finds read less at a time: Numbers up to 1 MB and Phone numbers up to 2 MB.',
    },
  ],
  accepts: {
    kinds: ['textual'],
    maxFiles: 1,
    action: 'Extract email addresses',
    intent: 'extract',
    relevance: 30,
    boostWhen: ['containsEmails'],
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 5 * 1024 * 1024, maxInputBytes: 5 * 1024 * 1024 },
});
