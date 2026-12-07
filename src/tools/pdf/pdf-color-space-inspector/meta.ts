import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pdf-color-space-inspector',
  category: 'pdf',
  title: 'PDF Color Space Inspector',
  description:
    'Check the color spaces of a PDF’s images and artwork (RGB, CMYK, gray, ICC, indexed, spot) and its annotations before sending it to print.',
  intro:
    'Before a PDF goes to a printer it helps to know what is inside: RGB photos that will be converted to CMYK, spot inks that need their own plate, ICC profiles, and comments that will or will not print. Drop a PDF here to get a table of every image with its pixel size, color space, bit depth and compression, the color spaces used by gradients, named colors and transparency groups, the output intent, and a count of annotations by type with how many are set to print.\n\nIt is a quick first look, not a full preflight: it reads the file’s resources, not every drawing instruction. The file is read on your device and is never uploaded.',
  keywords: [
    'preflight',
    'rgb or cmyk',
    'is my pdf cmyk',
    'spot colors',
    'pantone',
    'icc profile',
    'output intent',
    'print ready',
    'image color mode',
    'annotations',
  ],
  related: [
    'pdf/pdf-font-inspector',
    'pdf/pdf-structure-inspector',
    'pdf/extract-pdf-images',
    'pdf/pdf-version-checker',
    'pdf/rasterize-pdf',
  ],
  howItWorks: [
    'Each page’s resources are followed into forms, patterns, soft masks and annotation appearances. Every image XObject is listed once, with the pages that use it.',
    'An ICC-based space is described by its channel count and the profile’s own name; indexed images by their palette size and base space; Separation and DeviceN spaces by their ink names.',
    'For the summary, every space is reduced to RGB, CMYK, gray, Lab or spot: indexed by its base, ICC by its channel count.',
    'Annotations are counted by type, with their print and hidden flags. Links and pop-ups are left out of the print warning because they never mark the page.',
  ],
  faq: [
    {
      q: 'Does this tell me whether my PDF is print-ready?',
      a: 'It shows the facts a printer asks about first. It does not check text colors set directly in the drawing instructions, ink coverage, bleed or resolution against a standard; a full preflight tool does that.',
    },
    {
      q: 'Why does an image show “ICC-based, 3 channels”?',
      a: 'The image carries an ICC profile, which pins down its colors exactly. Three channels is RGB, four is CMYK and one is gray. The profile’s name is shown when the file includes it.',
    },
    {
      q: 'What is a stencil mask?',
      a: 'A one-bit image used as a shape and painted in the current fill color, common for logos and scanned line art. It has no color space of its own.',
    },
    {
      q: 'Is there a size limit?',
      a: 'Files up to 300 MB are accepted. The table lists the first 500 images; the counts above it include them all.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'Check color spaces',
    intent: 'inspect',
    relevance: 15,
    demoteWhen: ['encrypted'],
  },
  limits: { maxInputBytes: 300 * 1024 * 1024, warnBytes: 80 * 1024 * 1024 },
  preset: { of: 'pdf/pdf-structure-inspector', values: { view: 'colors' } },
});
