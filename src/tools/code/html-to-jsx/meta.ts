import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'html-to-jsx',
  category: 'code',
  title: 'HTML to JSX Converter',
  description:
    'Convert HTML into JSX for React: className, htmlFor, style objects, self-closing tags and camelCase attributes.',
  intro:
    'Paste markup from a design, a template or an old page and get JSX you can drop into a React component. class becomes className, for becomes htmlFor, attributes such as tabindex and stroke-width are camel-cased, inline styles become style objects, and void tags like <br> and <img> are closed.\n\nText that JSX would misread, such as braces and angle brackets, is escaped; comments become JSX comments; and several top-level elements are wrapped in a fragment. You can also have the result wrapped in a named function component. Inline event handlers like onclick="…" are removed and listed, because JSX needs a function there.',
  keywords: [
    'react',
    'jsx converter',
    'classname',
    'htmlfor',
    'style object',
    'html to react',
    'tsx',
    'component',
    'svg to jsx',
    'markup',
  ],
  related: [
    'code/html-formatter',
    'code/javascript-formatter',
    'code/html-minifier',
    'code/html-entity-decoder',
    'code/css-formatter',
  ],
  howItWorks: [
    'The HTML is read the way a forgiving browser reads it: unclosed paragraphs and list items are closed where the next one starts, and a stray closing tag is ignored.',
    'Each attribute is given its React name. Known HTML names use React’s spelling (tabIndex, readOnly, colSpan), hyphenated and namespaced ones are camel-cased (strokeWidth, xlinkHref), and data- and aria- attributes are kept as written.',
    'Whitespace is kept where a browser would show it, beside inline elements such as links and bold text, and dropped between blocks, where it is only indentation. The contents of <pre> are kept exactly.',
    'With the default option, value and checked on inputs become defaultValue and defaultChecked, so the field stays editable without state.',
  ],
  faq: [
    {
      q: 'Why were my onclick attributes removed?',
      a: 'In HTML an event attribute holds code as a string; in JSX it must be a function such as onClick={handleClick}. Converting the string would mean guessing what it refers to, so the tool removes it and tells you which handlers to rewrite.',
    },
    {
      q: 'Does it work for SVG?',
      a: 'Yes. SVG keeps its case-sensitive names such as viewBox, and attributes like stroke-width, fill-rule and xlink:href become strokeWidth, fillRule and xlinkHref, which is what React expects.',
    },
    {
      q: 'Is the output valid for TypeScript too?',
      a: 'Yes. The markup is the same in .jsx and .tsx files. Style values are written as strings, which TypeScript accepts for every CSS property.',
    },
    {
      q: 'How much HTML can it convert?',
      a: 'Up to 1 MB, nested up to 500 elements deep. Conversion happens in your browser as you type, and nothing is uploaded.',
    },
  ],
  accepts: {
    kinds: ['text/html'],
    maxFiles: 1,
    action: 'Convert to JSX',
    intent: 'convert',
    relevance: 30,
    text: ['html'],
  },
  produces: { kinds: ['text/javascript'] },
  limits: { maxTextBytes: 1024 * 1024 },
});
