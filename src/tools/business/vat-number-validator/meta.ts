import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'vat-number-validator',
  category: 'business',
  title: 'VAT Number Validator',
  description:
    'Check that an EU, UK or Northern Ireland VAT number has the right format and check digit for its country, offline.',
  intro:
    'Before you put a customer’s VAT number on an invoice or apply the reverse charge, check that it is at least a number that could exist. Paste it with its country prefix and this tool tests it against that country’s format and, where the country has one, its check-digit formula. That catches a mistyped or transposed digit and a number pasted against the wrong country.\n\nIt covers all 27 EU member states, the UK (GB) and Northern Ireland (XI). Paste a column of numbers, one per line, to check a whole customer list. It does not ask any tax authority whether a number is registered.',
  keywords: [
    'vat id',
    'vat checker',
    'vies',
    'tax id',
    'eu vat',
    'uk vat',
    'reverse charge',
    'check digit',
    'ustid',
    'tva intracommunautaire',
    'partita iva',
  ],
  related: [
    'business/iban-validator',
    'business/vat-sales-tax-calculator',
    'business/invoice-generator',
    'business/proforma-invoice',
  ],
  howItWorks: [
    'Spaces, dots, hyphens and a leading “VAT” label are removed and letters are upper-cased. GR is read as EL, the prefix Greece uses for VAT, and an old nine-digit Belgian number gets its leading 0.',
    'The rest of the number must have the form its country uses: nine digits for Germany, U plus eight digits for Austria, nine digits, a B and two more for the Netherlands.',
    'Where the country publishes a check digit, it is worked out from the other digits with that country’s own formula (weighted sums modulo 11, 97 or 89, Luhn, ISO 7064) and compared.',
    'Some numbers have no check digit to test: UK government department and health authority numbers, French numbers whose key contains a letter, and Latvian and older Czech numbers of individuals. Those are reported as a valid format only.',
  ],
  faq: [
    {
      q: 'Does a pass mean the company is VAT registered?',
      a: 'No. It means the number is well formed. Registration can only be confirmed by the tax authority, through the EU’s VIES service for EU numbers or HMRC’s service for UK numbers. This tool works offline and contacts neither.',
    },
    {
      q: 'Which countries are covered?',
      a: 'All 27 EU member states, the United Kingdom (GB) and Northern Ireland (XI), which kept an EU-style prefix for trade in goods. Numbers from other countries, such as Norway or Switzerland, are not checked.',
    },
    {
      q: 'Is the number sent anywhere?',
      a: 'No. The check is arithmetic done in this page, so customer lists you paste stay on your device.',
    },
    {
      q: 'How many numbers can I check at once?',
      a: 'Up to 2,000, one per line. Each gets its own result in a table, and blank lines are skipped.',
    },
  ],
  accepts: {
    kinds: [],
    action: 'Validate VAT number',
    intent: 'inspect',
    relevance: 80,
    text: ['vatNumber'],
  },
  limits: { maxTextBytes: 256 * 1024 },
});
