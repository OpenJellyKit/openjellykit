import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'image-to-ico',
  category: 'image',
  title: 'Image to ICO Converter',
  description:
    'Make a multi-size .ico favicon or Windows icon, from 16 to 256 pixels, out of a PNG, JPEG, WebP or SVG image.',
  intro:
    'An .ico file holds several sizes of the same icon, so a browser tab, a bookmark, a taskbar and a desktop shortcut can each pick the one that looks sharpest. Drop a logo, tick the sizes you want (16, 32, 48 and 256 pixels are on by default) and download one .ico per image.\n\nNon-square pictures are either fitted whole on a transparent square or filled and cropped from the centre. Raster images are shrunk in halves so small sizes stay smooth, and an SVG is drawn afresh at each size so lines stay crisp. Transparency is kept.',
  keywords: [
    'favicon',
    'favicon.ico',
    'png to ico',
    'svg to ico',
    'jpg to ico',
    'windows icon',
    'icon file',
    'multi-size icon',
    'shortcut icon',
    'website icon',
  ],
  related: [
    'image/image-to-base64',
    'image/circle-crop',
    'image/image-resizer',
    'image/image-converter',
    'image/rounded-corners',
  ],
  howItWorks: [
    'Your image is decoded by the browser, applying any rotation a camera stored. An SVG is kept as a drawing so each size is rendered from the vector shapes.',
    'Each chosen size is drawn on a transparent square and saved as a 32-bit PNG.',
    'The PNGs are packed into one ICO file: a 6-byte header, a 16-byte directory entry per size, smallest first, then the images themselves.',
  ],
  faq: [
    {
      q: 'Will the icon work everywhere?',
      a: 'Every current browser reads it as a favicon, and Windows has read ICO files with PNG images inside since Windows Vista. Windows XP and older programs that expect bitmap images inside an ICO may not show it.',
    },
    {
      q: 'Which sizes do I need for a favicon?',
      a: '16 and 32 pixels cover browser tabs on ordinary and high-density screens, and 48 is used for Windows site shortcuts. 256 makes the file bigger but keeps it sharp as a large desktop icon.',
    },
    {
      q: 'Can I turn several images into one ICO?',
      a: 'Each image you drop becomes its own .ico holding every size you chose. Several results are downloaded together as a zip.',
    },
    {
      q: 'Does an SVG with scripts or links run?',
      a: 'No. The SVG is drawn as a plain picture, which browsers do without running scripts or fetching anything it links to.',
    },
  ],
  accepts: {
    kinds: ['image:raster', 'image/svg+xml'],
    minFiles: 1,
    action: 'Make an ICO',
    intent: 'convert',
    relevance: 40,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/x-icon'] },
  limits: { maxInputBytes: 50 * 1024 * 1024, maxFiles: 50, warnBytes: 20 * 1024 * 1024 },
});
