import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'amount-in-words',
  category: 'business',
  title: 'Amount in Words for Cheques',
  description:
    'Write a money amount out in words for a cheque or invoice, in thirteen currencies, with Western or lakh and crore numbering.',
  intro:
    'Type an amount and pick the currency, and this tool spells it out the way it goes on a cheque or at the foot of an invoice: "One thousand two hundred fifty dollars and seventy-five cents", or in the cheque style "and 75/100 dollars". Switch to lakh and crore numbering for rupee cheques, add "only" at the end, and choose the letter case your bank or template expects.\n\nAmounts are read exactly, digit by digit, so there is no rounding: an amount with more decimal places than the currency uses is refused rather than quietly changed.',
  keywords: [
    'cheque writing',
    'check amount',
    'number to words',
    'rupees in words',
    'lakh crore',
    'invoice total in words',
    'spell out money',
    'dollars and cents',
    'legal amount',
  ],
  related: [
    'calc/number-to-words',
    'business/invoice-generator',
    'business/receipt-generator',
    'business/timesheet-to-invoice',
    'business/vat-sales-tax-calculator',
  ],
  howItWorks: [
    'The amount is split into whole units and the smaller unit (cents, pence, paise) exactly as typed, with no floating-point arithmetic.',
    'Western numbering names groups of three digits: thousand, million, billion, trillion. Indian numbering names a thousand, a lakh (1,00,000) and a crore (1,00,00,000), and repeats crore above that.',
    'Grouping commas, spaces and a leading currency sign such as $ or ₹ are ignored, so you can paste an amount from an invoice as it is.',
  ],
  faq: [
    {
      q: 'How large an amount can it write?',
      a: 'Up to fifteen digits before the decimal point: 999 trillion, or 9,999 crore crore in Indian numbering. That is beyond any real cheque or invoice.',
    },
    {
      q: 'How do I enter a decimal comma, as in 1.250,75?',
      a: 'Use a point for the decimals: 1250.75 or 1,250.75. Commas are read as thousands separators, so 1.250,75 is refused rather than misread.',
    },
    {
      q: 'Which style should I use on a cheque?',
      a: 'Follow your bank. US cheques usually use the fraction style ("and 75/100"); Indian and British cheques usually write the paise or pence in words and end with "only". Draw a line through any space left after the words.',
    },
    {
      q: 'Can it write other languages?',
      a: 'No. The words are English only, with the usual English names for each currency. The figures line shows the amount with the grouping you chose, for checking against the words.',
    },
  ],
});
