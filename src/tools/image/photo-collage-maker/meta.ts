import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'photo-collage-maker',
  category: 'image',
  title: 'Photo Collage Maker',
  description:
    'Arrange several photos into one collage as a grid, mosaic, feature or scattered layout, with spacing, borders, rounded corners and a background.',
  intro:
    'Put a trip, an event or a product range into a single picture. Drop in two or more photos, choose a layout and a size, and save one JPEG or PNG ready to post or print.\n\nGrid gives every photo an equal cell; Mosaic packs them into rows that keep each photo whole, uncropped; Feature makes the first photo large with the rest beside or below it; Scatter lays them out like tilted prints on a table. Spacing, an outer margin, a coloured border round each photo, rounded corners and the background colour are all yours to set. Use the move up and move down arrows in the file list to change their order.',
  keywords: [
    'collage',
    'photo grid',
    'picture mosaic',
    'combine photos',
    'photo layout',
    'polaroid collage',
    'instagram grid',
    'moodboard',
    'photo montage',
  ],
  related: [
    'image/image-combiner',
    'image/contact-sheet',
    'image/stitch-images-horizontal',
    'image/image-border-frame',
    'image/rounded-corners',
    'image/image-splitter',
  ],
  howItWorks: [
    'Each photo is measured first, then the layout is worked out: equal cells for Grid, Feature and Scatter, or for Mosaic the number of rows whose overall shape is closest to the one you chose.',
    'In Grid and Feature a photo either fills its cell, cropped from the centre, or is shown whole and centred. A last row with fewer photos shares the full width, so there is no empty slot.',
    'Scatter tilts each photo by a random angle up to the limit you set and sizes it so the tilted print stays within its cell. The same arrangement number always gives the same result.',
    'Photos are decoded and drawn one at a time, so memory holds only the collage and one photo.',
  ],
  faq: [
    {
      q: 'Can I drag photos around on the collage?',
      a: 'Not on the canvas itself. The order in the file list decides where each photo goes; use its move up and move down arrows to reorder. In Scatter, change the arrangement number to try a different random placement.',
    },
    {
      q: 'Why is a Mosaic not exactly the shape I chose?',
      a: 'Mosaic never crops, so the height follows from the photos’ own proportions. The tool tries every possible number of rows and keeps the one closest to your shape.',
    },
    {
      q: 'How many photos can one collage take?',
      a: 'From 2 to 60 photos, each up to 100 MB. The collage itself can be up to 8,000 pixels wide; past what your browser can draw (about 16.7 megapixels on iPhone, 100 megapixels elsewhere) you get a message asking for a smaller size.',
    },
    {
      q: 'Can the background be transparent?',
      a: 'Yes, when you save as PNG. JPEG has no transparency, so a JPEG collage is always filled with the background colour.',
    },
    {
      q: 'Are my photos uploaded?',
      a: 'No. The collage is drawn and saved by your browser on your own device, and nothing is sent anywhere.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 2,
    action: 'Make a collage',
    intent: 'create',
    relevance: 45,
    demoteWhen: ['undecodable'],
    prefersMany: true,
  },
  produces: { kinds: ['image/jpeg', 'image/png'] },
  limits: {
    maxInputBytes: 100 * 1024 * 1024,
    maxFiles: 60,
    maxTotalBytes: 1024 * 1024 * 1024,
    warnBytes: 40 * 1024 * 1024,
  },
});
