import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'html-minifier',
  category: 'code',
  title: 'HTML Minifier',
  description:
    'Make an HTML page smaller by stripping comments and collapsing whitespace, with optional minifying of inline CSS and JavaScript.',
  intro:
    'Paste a page or a template and get a compact copy back, with the bytes saved shown underneath. Comments are removed, runs of spaces and line breaks become a single space, and whitespace between block elements, which never shows on the page, is dropped.\n\nThe content of <pre> and <textarea> is left exactly as written, attributes and their quotes are untouched, and old Internet Explorer conditional comments survive. Turn on inline CSS and JavaScript minifying to shrink <style> and <script> blocks as well.',
  keywords: [
    'minify html',
    'compress html',
    'shrink markup',
    'remove whitespace',
    'strip comments',
    'reduce page size',
    'terser',
    'csso',
  ],
  faq: [
    {
      q: 'Can minifying change how my page looks?',
      a: 'It keeps a space wherever one could be visible, such as between two links or a label and an input. The one case it cannot see is an element that your CSS sets to white-space: pre; give that element a <pre> tag, or keep its file out of the minifier.',
    },
    {
      q: 'What if a script or style block has an error?',
      a: 'That block is left exactly as written and a note under the result gives its line, so the rest of the page is still minified. JSON and template blocks in <script> tags are never changed.',
    },
    {
      q: 'Why is minifying JavaScript off by default?',
      a: 'It needs Terser, a further download of about 300 KB, and it renames local variables. Most pages gain little from it compared with minifying their separate script files.',
    },
  ],
  accepts: {
    kinds: ['text/html'],
    maxFiles: 1,
    action: 'Minify',
    intent: 'compress',
    relevance: 50,
  },
  produces: { kinds: ['text/html'] },
  preset: { of: 'code/html-formatter', values: { mode: 'minify' } },
});
