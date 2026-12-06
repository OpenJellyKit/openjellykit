import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'png-to-ico',
  category: 'image',
  title: 'PNG to ICO Converter',
  description:
    'Turn a transparent PNG into a Windows .ico file holding 16, 32, 48 and 256 pixel icons, with its see-through areas kept.',
  intro:
    'A PNG logo is usually the best starting point for an icon, because its alpha channel already marks what is shape and what is background. This page packs that PNG into one .ico file holding four square sizes, 16, 32, 48 and 256 pixels: the ICO format carries several sizes in one file so that whatever shows the icon can take the one closest to the size it needs.\n\nSoft edges and shadows keep their partial transparency in every size, so the icon sits cleanly on a light or a dark background. A PNG that is not square is centred on a transparent square without being cut, unless you choose Fill and crop.',
  keywords: [
    'favicon from png',
    'transparent icon',
    'windows icon file',
    'desktop shortcut icon',
    'png icon converter',
    'make ico',
    'website favicon',
  ],
  faq: [
    {
      q: 'How large should my PNG be?',
      a: 'At least 256 × 256 pixels. Smaller sizes are made by shrinking it in halves, which keeps them smooth, but a PNG under 256 pixels has to be enlarged for the biggest icon and looks soft there.',
    },
    {
      q: 'Is the transparency of my PNG kept?',
      a: 'Yes. Each size inside the .ico is stored as a 32-bit PNG with its alpha channel, so transparent corners stay transparent and anti-aliased edges stay smooth.',
    },
    {
      q: 'Can I leave out the 256 pixel size?',
      a: 'Yes, untick it. The file gets noticeably smaller, which suits a website favicon, but anything that shows the icon larger than 48 pixels then has to enlarge the 48 pixel image, which looks soft.',
    },
    {
      q: 'Is my PNG uploaded?',
      a: 'No. It is decoded, resized and packed into the .ico in this browser tab, and nothing is sent anywhere.',
    },
  ],
  accepts: {
    kinds: ['image/png'],
    minFiles: 1,
    action: 'Make an ICO',
    intent: 'convert',
    relevance: 70,
    bestFor: ['image/png'],
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/x-icon'] },
  preset: {
    of: 'image/image-to-ico',
    values: { s16: true, s32: true, s48: true, s256: true },
  },
});
