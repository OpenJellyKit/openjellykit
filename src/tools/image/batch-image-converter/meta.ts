import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'batch-image-converter',
  category: 'image',
  title: 'Batch Image Converter',
  description:
    'Turn a whole folder of mixed images into one format at once, then save them together as a single ZIP.',
  intro:
    'Drop in a set of pictures in any mix of formats (HEIC, JPEG, PNG, WebP, GIF, BMP, AVIF, and TIFF where your browser can open it) and every one comes out in the format you pick. When the run finishes, "Download all" packs the results into one ZIP file.\n\nThe files are processed one after another in this tab, so a long list does not swamp the memory of a phone. Each row shows its own result, and a file that cannot be read is reported by name without stopping the rest.',
  keywords: [
    'convert multiple images',
    'bulk convert photos',
    'mass image conversion',
    'convert folder of images',
    'heic to jpg batch',
    'png to jpg bulk',
    'images to zip',
  ],
  related: [
    'image/image-converter',
    'image/batch-image-compressor',
    'image/batch-image-resizer',
    'files/zip-maker',
  ],
  faq: [
    {
      q: 'How many images can I convert in one go?',
      a: 'Up to 300 files, each up to 200 MB. In practice the limit is your device memory: phones manage dozens of large photos comfortably because only one picture is open at a time.',
    },
    {
      q: 'Can I mix formats in one batch?',
      a: 'Yes. Each file is recognised from its own bytes, so a batch of JPEGs, PNGs and WebPs all comes out in the one format you choose.',
    },
    {
      q: 'Do the converted files keep their names?',
      a: 'Each keeps its original name with the new extension, so holiday.png becomes holiday.jpg when you convert to JPEG.',
    },
    {
      q: 'Are animated GIFs converted with their animation?',
      a: 'No. Only the first frame of an animated file is kept, and the list says so next to that file before you convert.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 2,
    action: 'Convert all',
    intent: 'convert',
    relevance: 55,
    demoteWhen: ['undecodable'],
    prefersMany: true,
  },
  produces: { kinds: ['image/jpeg', 'image/png', 'image/webp', 'image/avif'] },
  preset: { of: 'image/image-converter', values: { format: 'jpeg' } },
});
