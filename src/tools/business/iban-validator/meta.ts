import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'iban-validator',
  category: 'business',
  title: 'IBAN Validator',
  description:
    'Check an IBAN’s check digits and length for its country, and see the bank code, branch and account number it holds.',
  intro:
    'Paste an international bank account number before you send a payment or save it in a supplier record. The tool checks that the country issues IBANs, that the number has exactly the length that country uses, and that its two check digits match the rest, which catches nearly every mistyped character and swapped pair.\n\nFor most countries it also splits the number into its bank code, branch or sort code and account number, and flags a part that has letters where the country uses digits. Paste a list, one per line, to check a whole column at once.',
  keywords: [
    'iban checker',
    'bank account number',
    'check digits',
    'sort code',
    'bank code',
    'sepa',
    'bban',
    'mod 97',
    'iban format',
    'international bank account',
  ],
  related: [
    'business/vat-number-validator',
    'business/invoice-generator',
    'business/amount-in-words',
    'business/currency-formatter',
  ],
  howItWorks: [
    'Spaces, hyphens, dots and a leading “IBAN” label are removed and the letters are upper-cased, so a number copied from a printed invoice is read as it was meant.',
    'The first two letters must be a country in the IBAN registry, and the length must match that country exactly: 22 characters for Germany and the UK, 27 for France and Italy, 15 for Norway.',
    'The check uses ISO 7064 MOD 97-10: the first four characters move to the end, letters become numbers (A = 10 … Z = 35), and the whole number must leave a remainder of 1 when divided by 97. When it does not, the tool shows the check digits the rest of the number would need.',
    'For over 70 countries the national part is split into bank code, branch and account number, and each part is checked for digits or letters as that country writes it.',
  ],
  faq: [
    {
      q: 'Does a valid result mean the account exists?',
      a: 'No. The check proves the number is well formed, which catches typing mistakes. Only the bank can confirm that the account is open and who holds it, so confirm new payment details with the payee through a channel you trust.',
    },
    {
      q: 'Is the IBAN sent anywhere?',
      a: 'No. The check is arithmetic done in this page; nothing is looked up online and nothing you paste leaves the browser.',
    },
    {
      q: 'Why are national check digits not checked?',
      a: 'Many countries add their own check digits inside the account number, each with its own rule. The tool shows where they sit but checks only the IBAN’s own digits, which every country shares.',
    },
    {
      q: 'How many IBANs can I check at once?',
      a: 'Up to 2,000, one per line. Each line gets its own verdict in a table, and blank lines are skipped.',
    },
  ],
  accepts: {
    kinds: [],
    action: 'Validate IBAN',
    intent: 'inspect',
    relevance: 80,
    text: ['iban'],
  },
  limits: { maxTextBytes: 256 * 1024 },
});
