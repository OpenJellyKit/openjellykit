import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'css-minifier',
  category: 'code',
  title: 'CSS Minifier',
  description:
    'Shrink a stylesheet for production by stripping comments and whitespace and merging rules, and see how many bytes you saved.',
  intro:
    'Smaller stylesheets reach the browser sooner. Paste your CSS and get a compact version back at once, with the original size, the new size and the percentage saved shown under the result.\n\nThe minifier understands CSS rather than just deleting spaces: strings, url() values and old browser hacks such as *zoom or _height stay exactly as they were, and /*! licence comments are kept unless you turn that off. Rule merging can be switched off when the order of your rules matters.',
  keywords: [
    'minify css',
    'compress css',
    'shrink stylesheet',
    'reduce css size',
    'csso',
    'optimize',
    'production build',
    'remove whitespace',
  ],
  faq: [
    {
      q: 'Can merging rules change how my page looks?',
      a: 'The minifier only merges or moves rules when it can tell the result is equivalent, but it cannot see your HTML. If a page relies on a subtle ordering between rules of equal specificity, turn off Merge rules: every rule then stays where it was, whitespace and comments are removed, and values are only shortened where they mean the same, such as #ffffff to #fff.',
    },
    {
      q: 'Why did it refuse my CSS?',
      a: 'If the parser meets something it cannot read, such as a stray closing brace, the tool stops and shows the line and column instead of silently dropping that part. Fix it there and the result appears.',
    },
    {
      q: 'Can I turn minified CSS back into readable CSS?',
      a: 'Yes. Switch the mode to Format and the same stylesheet is laid out with one declaration per line. Removed comments do not come back.',
    },
  ],
  accepts: {
    kinds: ['text/css'],
    maxFiles: 1,
    action: 'Minify',
    intent: 'compress',
    relevance: 65,
    bestFor: ['text/css'],
  },
  produces: { kinds: ['text/css'] },
  preset: { of: 'code/css-formatter', values: { mode: 'minify' } },
});
