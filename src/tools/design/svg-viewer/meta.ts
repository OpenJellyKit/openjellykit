import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'svg-viewer',
  category: 'design',
  title: 'SVG Viewer',
  description:
    'Preview SVG code or an .svg file safely on a light, dark or checkerboard background, zoomed in or out.',
  intro:
    'Paste SVG code or drop an .svg file to see the drawing. Switch between a checkerboard, a light and a dark background to check transparency and how an icon reads on either theme, and zoom from 25% to 800%.\n\nThe drawing is shown as an image, so any scripts inside it never run and nothing it links to is fetched. Alongside the preview you get its size, viewBox and element count, and a warning if it contains scripts, event handlers or references to other servers.',
  keywords: [
    'svg preview',
    'view svg online',
    'open svg',
    'svg code',
    'vector',
    'icon preview',
    'svg checker',
    'scalable vector graphics',
  ],
  related: [
    'design/svg-inspector',
    'design/svg-optimizer',
    'design/svg-to-png',
    'design/color-converter',
  ],
  howItWorks: [
    'The code is parsed as XML. If it is not well-formed, the parser’s message says where it stopped.',
    'The drawing is passed to an image element as a data: address. Browsers never run scripts or load linked files in an image, and a data: address has no access to this site even if opened on its own.',
    'The size comes from the width and height attributes, or from the viewBox when they are missing or relative, as a browser would work it out.',
    'Script elements, on… attributes, javascript: links and addresses of other servers are counted so you know what the file would do elsewhere.',
  ],
  faq: [
    {
      q: 'Is it safe to open an SVG from someone else here?',
      a: 'Yes. SVG files can carry scripts, which is why opening them directly in a browser tab can be risky. Here the drawing is only ever shown as an image, where scripts do not run, and the code never leaves your device.',
    },
    {
      q: 'Why does my SVG look different in another program?',
      a: 'The preview shows what a browser draws in an image. Linked fonts, images and stylesheets on other servers are not loaded, and other programs may not support every feature, such as foreignObject.',
    },
    {
      q: 'How large can the SVG be?',
      a: 'Files and pasted code up to 5 MB. Very complex drawings with hundreds of thousands of shapes may take a moment to draw.',
    },
  ],
  accepts: {
    kinds: ['image/svg+xml'],
    minFiles: 1,
    maxFiles: 1,
    action: 'View safely',
    intent: 'inspect',
    relevance: 50,
  },
  limits: { maxInputBytes: 5 * 1024 * 1024, maxTextBytes: 5 * 1024 * 1024 },
});
