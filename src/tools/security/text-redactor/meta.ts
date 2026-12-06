import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'text-redactor',
  category: 'security',
  title: 'Text Redactor',
  description:
    'Mask email addresses, phone numbers, card numbers, IP addresses and your own words in text before you share it.',
  intro:
    'Paste a support ticket, a log excerpt or an email thread and get back a copy with personal details hidden. Choose which kinds of detail to look for, add names or project words of your own, and pick how each one is replaced: a label such as [EMAIL], solid blocks, asterisks, or a partial mask that keeps the last four digits.\n\nDetection is pattern-based and runs entirely on this page, so the text is never uploaded. Patterns can miss unusual formats and can catch numbers that only look like a phone number, so always read the result before you send it on.',
  keywords: [
    'redact',
    'anonymize',
    'mask personal data',
    'pii',
    'hide email',
    'hide phone number',
    'credit card mask',
    'scrub logs',
    'censor',
    'gdpr',
    'sanitize text',
  ],
  related: [
    'pdf/redact-pdf',
    'security/exif-remover',
    'security/encrypt-text',
    'text/find-and-replace',
    'security/luhn-card-validator',
    'security/hash-generator',
  ],
  howItWorks: [
    'Email addresses are found around each @ sign and kept only when the part after it looks like a real domain name.',
    'Card numbers are runs of 13 to 19 digits, optionally grouped with spaces or hyphens, that also pass the Luhn checksum, which rules out most order numbers and dates.',
    'IPv4 addresses must have four parts from 0 to 255; IPv6 addresses are checked group by group, including the shortened :: form.',
    'Phone numbers are 7 to 15 digits with phone-style formatting (a +, brackets, spaces, dots or hyphens), or 10 to 15 digits written together. Dates such as 2024-05-01 are skipped.',
    'Your own words are matched anywhere, ignoring case. Matches that overlap are hidden together as one, so no fragment of either is left showing.',
  ],
  faq: [
    {
      q: 'Will it catch every personal detail?',
      a: 'No automatic redactor can promise that. It finds the common written forms of the details listed. Names, street addresses and identifiers it does not know about are only hidden if you add them to the list of words to hide.',
    },
    {
      q: 'Is the text sent anywhere?',
      a: 'No. Matching and masking run in your browser, and nothing you paste is stored. Closing or reloading the page discards it.',
    },
    {
      q: 'What does the partial mask keep?',
      a: 'For card and phone numbers it keeps the last four digits and the original spacing. For an email address it keeps the first character and the domain. IP addresses and your own words are hidden completely.',
    },
    {
      q: 'How much text can it handle?',
      a: 'Up to 5 MB of text at a time, which is roughly a thousand pages. You can list up to 200 words or phrases to hide, each up to 200 characters long.',
    },
  ],
  accepts: {
    kinds: ['text/plain'],
    maxFiles: 1,
    action: 'Redact personal details',
    intent: 'protect',
    relevance: 40,
    text: ['prose'],
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
