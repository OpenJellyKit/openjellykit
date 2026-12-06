import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'poster-splitter',
  category: 'image',
  title: 'Poster Splitter for Home Printers',
  description:
    'Split a large image across A4 or Letter sheets with overlap, cut marks and labels, as a PDF to print and tape together into a poster.',
  intro:
    'Turn a photo, map or drawing into a wall poster with an ordinary printer. Choose the paper, how many sheets wide the poster should be (or its finished width), the margin your printer needs and how much each sheet overlaps its neighbour. Before anything is made you see the finished size in centimetres and inches, the number of sheets, and the resolution the picture will print at, with a warning when it will look soft.\n\nThe PDF has one page per sheet, each with cut marks, join marks and a label such as B2, so the sheets go together in the right order, plus an optional assembly page showing the whole grid. Each page holds only its own slice of the picture, so even a huge image makes a manageable file.',
  keywords: [
    'tile image',
    'print large image',
    'multi page poster',
    'big poster printing',
    'banner on a4',
    'split image into pages',
    'image tiles pdf',
    'wall art print',
    'blow up picture',
  ],
  related: [
    'image/image-splitter',
    'pdf/images-to-pdf',
    'image/image-resizer',
    'image/image-upscaler',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The image is opened in your browser, upright as its camera recorded it.',
    'Each sheet prints the paper size minus the margins. Neighbouring sheets repeat the overlap, so the poster’s width is the sheets’ printed widths minus the overlaps between them; its height follows the picture’s proportions.',
    'For each sheet the exact pixels it needs are cut out, drawn on white and stored as a JPEG at the picture’s own resolution, or 300 pixels per inch if it has more, then clipped precisely to the sheet’s share.',
    'Cut marks sit in the margin in line with the picture’s edges; join marks show where the next sheet’s edge goes. "Best fit" picks the orientation that leaves the least paper blank.',
  ],
  faq: [
    {
      q: 'How do I print it so the sheets line up?',
      a: 'Print at actual size, 100%, not "fit to page", which shrinks each sheet slightly. Then trim the left and top edge of each sheet at its cut marks, lay it over its neighbour so the edge meets the join marks and the picture matches, and tape it from the back.',
    },
    {
      q: 'What does the resolution figure mean?',
      a: 'It is how many of your image’s pixels land on each inch of the poster. 150 or more looks sharp up close; around 100 looks fine from a step back; below that the print looks soft or blocky. Fewer sheets, or a larger image, raise it.',
    },
    {
      q: 'What margin should I choose?',
      a: 'Most home printers leave 3 to 6 mm unprinted at each edge, so 10 mm is safe. Marks need at least 3 mm of margin and labels 4 mm; with less they are left out and the page says so.',
    },
    {
      q: 'How large can the image and the poster be?',
      a: 'Images up to 100 MB, and as many pixels as your browser can draw (about 16 megapixels on iPhones, far more elsewhere). A poster can use up to 300 sheets in all, and up to 30 across when you size it by sheets.',
    },
    {
      q: 'Will my image be uploaded?',
      a: 'No. The image is opened, cut into slices and written into the PDF on your device.',
    },
  ],
  accepts: {
    kinds: ['image/*'],
    maxFiles: 1,
    action: 'Print as a poster',
    intent: 'create',
    relevance: 30,
    boostWhen: ['large'],
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 100 * 1024 * 1024 },
});
