# business-docs

The document model and totals maths behind `business/invoice-generator` and its presets (proforma
invoice, quote, receipt, simple bill, credit note, purchase order, packing slip). Framework-free,
synchronous, no dependencies.

## Model

- `DOCUMENT_KINDS`, `DocumentKind`: the stable ids of every document type.
- `profileOf(kind)`: which parts a kind has (priced lines, which second date, a reference to an
  earlier document, ship-to, shipping method, Incoterms, payment method or terms, reason, SKU
  column, acceptance block, paid in full, part payments). Facts only; tools choose the words.
- `DocumentDraft`, `LineDraft`: everything a person types, all as text. Fields a kind does not show
  are kept, so switching kinds loses nothing. `emptyDraft()`, `emptyLine()`, `isBlankLine()`.
- `serializeDraft(file)` / `parseDraft(json)`: a draft as a JSON file the person keeps and opens
  later. Parsing takes only known fields, checks each is text under `MAX_FIELD_CHARS`, and caps
  the lines at `MAX_LINES`.

## Totals

`computeTotals({ currency, taxMode, lines, amountPaid })`, or `draftTotals(file, paidInFull)` for a
draft (skips blank lines, keeps line numbers for messages).

- All arithmetic is exact: numbers are parsed into scaled `BigInt`s, never floats. Money comes back
  as `bigint` minor units (cents) of the currency; the number of decimals comes from `Intl`
  (`currencyDigits`: USD 2, JPY 0, KWD 3).
- Each line is rounded once to the minor unit: quantity × unit price, then the percentage
  discount. Rounding is half away from zero, symmetric for negative amounts (returns, credits).
- Tax is worked out once per distinct rate on the sum of that rate's lines (`taxes`, lowest rate
  first). `exclusive`: tax = amount × rate / 100, total = net + tax. `inclusive`: prices include
  tax, tax = amount × rate / (100 + rate), total = net. `none`: rates are ignored.
- Limits, each a `ToolError` with a message for the person: quantities and unit prices up to nine
  integer digits and six decimals, percentages 0 to 100 with up to four decimals, discounts not
  negative, totals under a trillion major units, at most 200 lines. Thousands separators are
  refused (ambiguous); a dot or a comma is the decimal sign; the typographic minus is accepted.

`formatMoney(minor, currency, locale?)`, `formatUnitPrice(price, currency, locale?)` and
`formatQuantity(value, locale?)` write the results the local way through `Intl.NumberFormat`.
Every value under the limits has at most 15 significant digits, so formatting is exact.
