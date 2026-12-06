import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('code/graphql-formatter', {
  indent: 'Indent',
  n2Spaces: '2 spaces',
  n4Spaces: '4 spaces',
  tabs: 'Tabs',
  compact: 'Compact',
  inputLabel: 'GraphQL',
  inputPlaceholder: 'Paste a query, a fragment or a schema, or drop a .graphql file',
  outputLabel: 'Result',
  invalid: 'This GraphQL could not be read, so it was not formatted.',
  atLineColumn: (line: number, column: number, reason: string) =>
    `Line ${line}, column ${column}: ${reason}`,
  tooDeep: 'This document is nested too deeply to process.',
  tooDeepDetail: 'It has more levels of nesting than this browser can follow.',
  tooManyTokens: (limit: number) =>
    `This document has more than ${limit.toLocaleString('en-US')} tokens, the most this tool reads.`,
  onlyComments: 'The document holds no definitions, only comments or commas.',
  valid: (parts: string) => `Valid GraphQL syntax: ${parts}.`,
  operations: (count: number) => pluralize(count, 'operation'),
  fragments: (count: number) => pluralize(count, 'fragment'),
  schemaDefinitions: (count: number) => pluralize(count, 'schema definition'),
  schemaClean: 'The schema definitions pass the schema checks.',
  schemaIssues: (count: number) =>
    `${pluralize(count, 'schema problem')} in this document taken on its own:`,
  schemaIssueAt: (line: number, column: number, message: string) =>
    `line ${line}, column ${column}: ${message}`,
  andMore: (count: number) => `…and ${count} more.`,
  commentsDropped: 'Compact output drops comments; descriptions in quotes are kept.',
  printerFallback:
    'The comment-preserving printer could not lay out this document, so the GraphQL library printed it instead: without # comments, and with two-space indentation.',
  sample: `# The product page: the product and its variants.
query ProductPage($slug: String!) {
  product(slug: $slug) { id name
    variants(inStockOnly: true) { ...VariantFields }
  }
}

fragment VariantFields on Variant { sku inStock price { amount currency } }

"""
A product in the catalogue.
"""
type Product { id: ID! name: String!
  "Sizes and colours, cheapest first."
  variants(inStockOnly: Boolean = false): [Variant!]! }
type Variant { sku: String! inStock: Boolean! # false while restocking
  price: Money! }
type Money { amount: Float! currency: String! }
type Query { product(slug: String!): Product }
`,
});
