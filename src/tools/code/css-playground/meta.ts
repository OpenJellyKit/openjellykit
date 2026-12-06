import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'css-playground',
  category: 'code',
  title: 'CSS Playground',
  description:
    'Write CSS and watch it restyle a ready-made sample page as you type, at full, tablet or phone width.',
  intro:
    'Try out a stylesheet without setting up a project. Pick one of three sample pages (an article with a table, a booking form, or a row of pricing cards), write CSS beside it, and the preview restyles itself a moment after you stop typing. Switch the preview to tablet or phone width to check a media query.\n\nThe tool also points out the slips that make a browser quietly ignore the rest of a stylesheet: a brace with no partner, a comment that never closes, a quote left open. When you are happy, copy the CSS or save it, or save the whole page as one HTML file.',
  keywords: [
    'css editor',
    'live css preview',
    'test css online',
    'stylesheet sandbox',
    'css tester',
    'try css',
    'media query preview',
    'unclosed brace',
  ],
  related: [
    'code/html-css-js-playground',
    'code/css-formatter',
    'code/css-minifier',
    'code/css-specificity-calculator',
    'design/css-grid-generator',
    'design/css-gradient-generator',
  ],
  howItWorks: [
    'The sample page and your CSS are placed together in a sandboxed preview frame that cannot reach the rest of this page or submit a form, and whose policy refuses every script.',
    'The preview frame also refuses every network request, so an @import, a web font or a url() image that points elsewhere does not load there. A data: URL does.',
    'The checker follows the CSS rules for comments, strings and escapes to find unpaired braces, unclosed comments and broken strings, and gives the line of each. It does not judge property names or values.',
    'Your CSS stays in this tab. The sample page and the preview width are kept in the address, so a copied link reopens the same page; the CSS itself is not.',
  ],
  faq: [
    {
      q: 'Can I use my own HTML?',
      a: 'Not in this tool: it styles one of three fixed sample pages, chosen to cover headings, text, lists, a table, form controls and a card grid. The sample markup is shown in the saved HTML file if you want to see which classes it uses.',
    },
    {
      q: 'Why does my web font or background image not show?',
      a: 'The preview blocks every request, so nothing in it can contact another site. Fonts and images given as data: URLs still work, and the saved HTML file has no such block, so it loads them when you open it.',
    },
    {
      q: 'Does it check that my properties are valid?',
      a: 'No. It finds the structural mistakes that make a browser drop the rest of a stylesheet. A misspelled property or an invalid value is simply ignored by the browser, and the preview shows you that it had no effect.',
    },
    {
      q: 'How much CSS can it take?',
      a: 'Up to 512 KB of text, which is larger than almost any real stylesheet. More than that is refused with a message rather than slowing the page down.',
    },
    {
      q: 'Is my CSS sent anywhere or saved?',
      a: 'No. It is kept in memory in this tab and is gone when you close it. Nothing is uploaded, and the CSS is not put in the address.',
    },
  ],
  accepts: {
    kinds: ['text/css'],
    maxFiles: 1,
    action: 'Preview CSS',
    intent: 'edit',
    relevance: 30,
  },
  produces: { kinds: ['text/css', 'text/html'] },
  limits: { maxTextBytes: 512 * 1024, maxInputBytes: 512 * 1024 },
});
