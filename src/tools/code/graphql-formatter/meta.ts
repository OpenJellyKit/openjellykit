import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'graphql-formatter',
  category: 'code',
  title: 'GraphQL Formatter & Validator',
  description:
    'Format GraphQL queries, fragments and schema SDL, check the syntax with the line and column of any error, and check schema definitions.',
  intro:
    'Paste a query, a mutation, fragments or a schema written in SDL and get it laid out with consistent indentation. Comments starting with # and descriptions in quotes are kept where they were. Choose Compact to squeeze the document onto as few characters as possible, for example to send it in a request.\n\nThe syntax is always checked: if the document cannot be read, the line and column where reading stopped are shown. Schema definitions are also checked on their own, for unknown types and directives, duplicate names and interfaces that are not implemented. Operations are checked for syntax only, because checking them against a schema needs that schema.',
  keywords: [
    'gql',
    'sdl',
    'schema',
    'query',
    'mutation',
    'fragment',
    'beautify',
    'pretty print',
    'prettify',
    'minify',
    'lint',
    'syntax check',
  ],
  related: [
    'code/json-formatter',
    'code/sql-formatter',
    'code/javascript-formatter',
    'code/typescript-to-javascript',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The document is parsed by the reference GraphQL library in a background worker. A syntax error stops there, with its line and column.',
    'Type definitions, extensions and directive definitions are checked as a schema of their own. A document with no Query type is taken as part of a larger schema, so the missing root type is not reported, but references to types it does not define are.',
    'The document is then printed with your indentation by a printer that keeps # comments and descriptions in place, or compacted by removing every character GraphQL ignores, comments included.',
  ],
  faq: [
    {
      q: 'Does it validate my query against my schema?',
      a: 'No. Queries, mutations, subscriptions and fragments are checked for syntax only. Fields, arguments and variable types are not compared with a schema, even when the schema is in the same document.',
    },
    {
      q: 'Why does my schema show unknown types or directives?',
      a: 'Schema definitions are checked using only what this document contains. A file that is one part of a larger schema, or that uses directives defined by a server framework, will show those names as unknown. The formatting is done all the same.',
    },
    {
      q: 'Are comments kept?',
      a: 'Yes, with any indentation choice, # comments stay next to the line they were on and descriptions in quotes are kept. Compact output removes # comments, because GraphQL ignores them, but keeps descriptions.',
    },
    {
      q: 'How large a document can it take?',
      a: 'Up to 1 MB of text and 500,000 tokens (names, punctuation and values). A document nested so deeply that the parser cannot follow it is refused with a message rather than freezing the page.',
    },
  ],
  accepts: {
    kinds: ['application/graphql', 'text/plain'],
    maxFiles: 1,
    action: 'Format',
    intent: 'edit',
    relevance: 85,
    bestFor: ['application/graphql'],
  },
  produces: { kinds: ['application/graphql'] },
  limits: { maxTextBytes: 1024 * 1024 },
});
