import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'text-favicon',
  category: 'image',
  title: 'Text Favicon Maker',
  description:
    'Make a favicon from initials, a single letter or an emoji on a circle, square or rounded tile in your own colors.',
  intro:
    'No logo yet? Type one to three characters, such as your initials, a single letter or an emoji, pick a tile shape and two colors, and you have a clean, recognisable icon for a browser tab in seconds. The letters are sized to fill the tile and centred on their actual outline, so they do not sit high or lean to one side.\n\nThe same download gives you everything a site needs: favicon.ico, PNG icons, an Apple touch icon, manifest icons, a site.webmanifest and the HTML tags. Emoji are drawn with your device’s own emoji font, so the icon shows the design you see on screen.',
  keywords: [
    'letter favicon',
    'initials icon',
    'emoji favicon',
    'monogram',
    'text icon',
    'favicon from text',
    'circle icon',
    'tab icon',
  ],
  related: [
    'image/favicon-generator',
    'image/placeholder-image-generator',
    'design/palette-generator',
  ],
  faq: [
    {
      q: 'How many characters can I use?',
      a: 'One to three, counted as you see them: an emoji built from several code points, such as a flag or a family, counts as one. Fewer characters are drawn larger, and anything that would not fit is shrunk until it does.',
    },
    {
      q: 'Which font is used?',
      a: 'Your system’s own sans serif, serif or monospace face, in bold or regular. No font is downloaded, so the letters look like the interface of the device you make the icon on.',
    },
    {
      q: 'Will the icon look the same in every browser?',
      a: 'Yes. The saved files are pictures, so the shapes, colors and emoji you see in the preview are what every visitor sees, whatever fonts their own device has.',
    },
  ],
  accepts: {
    kinds: ['image:raster', 'image/svg+xml'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Make a letter favicon',
    intent: 'create',
    relevance: 5,
  },
  produces: { kinds: ['application/zip', 'image/x-icon', 'image/png'] },
  preset: { of: 'image/favicon-generator', values: { mode: 'text', text: 'Ab', shape: 'rounded' } },
});
