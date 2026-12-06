import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'typescript-to-javascript',
  category: 'code',
  title: 'TypeScript to JavaScript Converter',
  description:
    'Strip the types from TypeScript to get plain JavaScript, with JSX kept or compiled and ES modules kept or turned into CommonJS.',
  intro:
    'Paste TypeScript, or open a .ts or .tsx file, and get the same code without its types: annotations, interfaces, type aliases, generics, overloads and type-only imports are removed, while enums and constructor parameter properties are compiled into the plain JavaScript they stand for.\n\nThe types are removed, not checked: code with a type error converts just as well, so this is not a replacement for the TypeScript compiler. Newer syntax such as optional chaining, class fields or private methods is left exactly as written; nothing is rewritten for an older ECMAScript version. Choose whether JSX is kept or compiled for React, and whether imports stay as ES modules or become require calls.',
  keywords: [
    'ts to js',
    'tsx to jsx',
    'strip types',
    'remove type annotations',
    'transpile',
    'compile typescript',
    'jsx',
    'commonjs',
    'esm',
    'enum',
  ],
  related: [
    'code/json-to-typescript',
    'code/javascript-formatter',
    'code/javascript-minifier',
    'code/typescript-playground',
    'code/json-formatter',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The code is parsed in a background worker, so a long file never freezes the page and an edit cancels a conversion that is out of date.',
    'Everything that exists only for the type checker is removed. Enums become objects, parameter properties become assignments in the constructor, and import x = require(…) and export = become CommonJS.',
    'With a JSX option chosen, the file is read as TSX: JSX is either kept, compiled for the React automatic runtime, or compiled to calls of an element function you name.',
    'With CommonJS chosen, import and export statements become require calls and assignments to exports.',
    'As written keeps each statement on its original line, so line numbers in error messages still match; Reformatted lays the JavaScript out again in a consistent style, keeping the quote style your code uses most.',
  ],
  faq: [
    {
      q: 'Does it check my types?',
      a: 'No. Types are removed without being checked, so code that the TypeScript compiler would reject converts all the same. Run the compiler to find type errors.',
    },
    {
      q: 'Can it output older JavaScript, such as ES5?',
      a: 'No. Syntax is left as written: optional chaining, nullish coalescing, class fields, private members and the like come out unchanged. The output needs an engine that supports what the input uses, as current browsers and Node.js do.',
    },
    {
      q: 'What happens to enums, namespaces and decorators?',
      a: 'An enum becomes an object, with a reverse mapping for numeric members; a const enum becomes an ordinary enum and its uses are not inlined. Namespaces that hold only types, or are declared with declare, are removed, but one that holds values is refused, because it cannot be compiled here. Decorators are left as written, and decorators on parameters are not accepted.',
    },
    {
      q: 'Why did an import disappear?',
      a: 'An import whose names are used only as types has nothing left to import once the types are gone, so it is removed, as the TypeScript compiler does by default. Turn on Keep imports used only as types to keep it, for example when the module is imported for its side effects.',
    },
    {
      q: 'Where does a syntax error point?',
      a: 'To the line and column where reading stopped, counting each character, emoji included, as one column. If the file contains JSX, choose a JSX option, because with JSX set to None the file is read as plain TypeScript.',
    },
  ],
  accepts: {
    kinds: ['application/typescript', 'text/plain'],
    maxFiles: 1,
    action: 'Convert to JavaScript',
    intent: 'convert',
    relevance: 80,
    bestFor: ['application/typescript'],
  },
  produces: { kinds: ['text/javascript'] },
  limits: { maxTextBytes: 2 * 1024 * 1024 },
});
