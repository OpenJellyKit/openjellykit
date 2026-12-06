import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'currency-formatter',
  category: 'business',
  title: 'Currency Formatter',
  description:
    'Format a list of amounts as money for any locale and currency, with the right symbol, separators and negative style.',
  intro:
    "Paste amounts one per line and choose a locale and a currency code. Each amount comes back written the way that locale writes money: 1.234,50 € in Germany, CHF 1'234.50 in Switzerland, ₹1,23,456.00 in India. You can show the currency as a symbol, a code or its name, choose the number of decimal places, turn grouping off, and write losses in accounting parentheses.\n\nAmounts can be pasted as they come from a spreadsheet or a statement, with group separators, a currency sign or code, a trailing minus or parentheses. This tool only formats: it does not convert between currencies or use exchange rates.",
  keywords: [
    'money format',
    'format price',
    'locale number format',
    'intl numberformat',
    'accounting format',
    'thousands separator',
    'currency symbol',
    'iso 4217',
    'localize prices',
  ],
  related: [
    'business/amount-in-words',
    'business/vat-sales-tax-calculator',
    'business/invoice-generator',
    'calc/rounding-calculator',
    'calc/number-to-words',
  ],
  howItWorks: [
    'Each line is read as one amount. Group separators, a currency symbol or code of up to three letters, parentheses and a leading or trailing minus are understood; choose whether your amounts use a dot or a comma as the decimal mark.',
    'The amount is then formatted by your browser’s own internationalisation rules (Intl.NumberFormat) for the locale and currency you chose, so separators, symbol position and spacing follow that locale.',
    'Rounding is half away from zero on the decimal as you wrote it, so 1.005 becomes 1.01. A value that rounds to zero is shown without a minus sign.',
    'Lines that are not amounts are left as they are, and the tool tells you how many there were and where the first one is.',
  ],
  faq: [
    {
      q: 'Does it convert between currencies?',
      a: 'No. It changes how an amount is written, not what it is worth. There are no exchange rates, and nothing is looked up online.',
    },
    {
      q: 'Why does the output contain unusual spaces?',
      a: 'Many locales put a non-breaking or narrow non-breaking space between the number and the symbol or between groups, so the amount never splits across lines. Turn on “Use plain spaces” if the system you paste into rejects them.',
    },
    {
      q: 'Will it look exactly the same in every browser?',
      a: 'Almost always. The rules come from the browser’s locale data, which is updated from time to time, so a rare locale may differ slightly between browsers or versions. If a browser has no data for a locale, the tool says which one it used instead.',
    },
    {
      q: 'How large can an amount be?',
      a: 'Up to 15 significant digits, which keeps every digit exact: amounts below 10 trillion to the cent, or whole amounts up to 999 trillion. Longer numbers are left as written and counted among the lines that could not be read. You can paste up to 1 MB of text at once.',
    },
  ],
  accepts: {
    kinds: ['text/plain'],
    maxFiles: 1,
    action: 'Format as currency',
    intent: 'convert',
    relevance: 20,
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 1024 * 1024 },
});
