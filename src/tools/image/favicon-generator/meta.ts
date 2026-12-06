import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'favicon-generator',
  category: 'image',
  title: 'Favicon Generator',
  description:
    'Turn a logo or a few letters into favicon.ico, PNG icons, an Apple touch icon, manifest icons and the HTML tags to use them.',
  intro:
    'Give it a logo, or type initials or an emoji, and it draws every icon a website is expected to provide: a favicon.ico holding 16, 32 and 48 pixel images for browser tabs, PNG favicons, a 180 pixel Apple touch icon for home screens, and the 192 and 512 pixel icons that a web app manifest points to. You can set a background shape and color and how much space surrounds the artwork.\n\nThe download is one zip with every file, a ready-made site.webmanifest and the link tags to paste into your pages. Small sizes are drawn from your original picture in halving steps, and SVG logos are redrawn at high resolution first, so tiny icons stay crisp.',
  keywords: [
    'ico',
    'apple touch icon',
    'site icon',
    'web app manifest',
    'tab icon',
    'android chrome icon',
    'favicon from logo',
    'favicon from text',
    'pwa icons',
    'browser icon',
  ],
  related: [
    'image/text-favicon',
    'image/image-resizer',
    'image/image-converter',
    'image/placeholder-image-generator',
    'image/sprite-sheet-generator',
  ],
  howItWorks: [
    'Your logo is opened by the browser. An SVG is redrawn at 1024 pixels on its longest side so that larger icons are sharp; text is drawn with your system’s fonts.',
    'Each icon size is drawn on its own canvas: the background shape first, then the logo fitted inside the padding, keeping its proportions.',
    'favicon.ico stores its 16, 32 and 48 pixel images as PNG, which every current browser and Windows reads. The Apple touch icon is always a full opaque square, because iOS fills transparent areas with black and rounds the corners itself.',
    'The files, the manifest and the HTML tags are packed into one zip in your browser. Nothing is uploaded.',
  ],
  faq: [
    {
      q: 'Which files do I need to put on my site?',
      a: 'All of the zip: favicon.ico, the two small PNGs, apple-touch-icon.png, the two android-chrome PNGs and site.webmanifest. Put them at the root of the site and paste the tags from favicon-tags.html into the head of every page. The tags point at the root, so adjust them if you put the files elsewhere.',
    },
    {
      q: 'What image should I start from?',
      a: 'A square logo of at least 512 pixels, or an SVG. A wide logo is fitted inside the square with space above and below; detailed artwork usually reads poorly at 16 pixels, so a simple mark or initials work best.',
    },
    {
      q: 'Why does my emoji look different on another computer?',
      a: 'Emoji are drawn with the emoji font of the device you are using now, so the icon shows that design (Apple, Google, Microsoft and so on). The saved PNG and ICO files keep that look everywhere.',
    },
    {
      q: 'Is an SVG favicon included?',
      a: 'No. The package holds ICO and PNG files, which every browser supports. If you have an SVG logo you can add it yourself with a rel="icon" tag of type image/svg+xml.',
    },
    {
      q: 'How large can the logo be?',
      a: 'Files up to 50 MB, and pictures up to what your browser can draw: about 100 megapixels on a computer and about 16.7 megapixels on an iPhone or iPad. Nothing is uploaded.',
    },
  ],
  accepts: {
    kinds: ['image:raster', 'image/svg+xml'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Make favicons',
    intent: 'create',
    relevance: 50,
    bestFor: ['image/svg+xml'],
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['application/zip', 'image/x-icon', 'image/png'] },
  limits: { maxInputBytes: 50 * 1024 * 1024, maxFiles: 1 },
});
