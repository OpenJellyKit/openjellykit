import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'image-denoise',
  category: 'image',
  title: 'Image Denoise with Median or Bilateral Filter',
  description:
    'Reduce grain, speckles and sensor noise in photos with a median or edge-preserving bilateral filter, with adjustable radius and strength.',
  intro:
    'Photos taken in low light, old scans and heavily compressed images often carry noise: coloured speckles, grain or isolated bright and dark dots. This tool smooths it away in your browser, without uploading anything.\n\nThe median filter replaces each pixel with the middle value of its neighbourhood, which wipes out isolated specks (salt-and-pepper noise) while keeping edges fairly crisp; its strength mixes the result with the original. The bilateral filter averages each pixel with neighbours of similar colour only, so flat areas become smooth while edges and outlines stay sharp; its strength sets how different a neighbour may be and still count. Each file’s thumbnail changes to the result when it is done; open the result at full size to judge it, and raise the radius for coarser noise.',
  keywords: [
    'noise reduction',
    'remove grain',
    'reduce noise',
    'median filter',
    'bilateral filter',
    'salt and pepper',
    'smooth photo',
    'clean up scan',
    'speckle removal',
    'low light photo',
  ],
  related: [
    'image/blur-image',
    'image/sharpen-image',
    'image/film-grain',
    'image/image-compressor',
    'image/image-filters',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The image is decoded on this device and filtered in a background worker, so the page stays responsive and Cancel stops the work at once.',
    'Median: for each pixel and each of red, green and blue, the middle value of the square around it (3 × 3 at radius 1, up to 11 × 11 at radius 5). A sliding histogram keeps this fast at every radius.',
    'Bilateral: a weighted average of the same square, where weights fall off with distance and with colour difference, so pixels across an edge barely count.',
    'Transparency is kept. JPEG, PNG, WebP and AVIF results keep their format where your browser can write it; other formats are saved as PNG.',
  ],
  faq: [
    {
      q: 'Median or bilateral: which should I use?',
      a: 'Use median for isolated specks, dust and salt-and-pepper dots: it removes them outright. Use bilateral for even grain and colour noise across a photo: it smooths flat areas such as skin and sky while keeping edges sharp.',
    },
    {
      q: 'Why does my photo look soft or plastic?',
      a: 'The filter is too strong for the noise. Lower the radius first, then the strength. Any noise filter also removes some fine texture, so aim for the least that cleans up the noise.',
    },
    {
      q: 'Will a JPEG lose quality?',
      a: 'The result is re-encoded once, at high quality (92), so the change you see is the filtering. To avoid any further loss, save the result as PNG with an image converter.',
    },
    {
      q: 'Is there a size limit?',
      a: 'Each file can be up to 200 MB and 40 megapixels, or less on browsers whose canvas is smaller, such as Safari on iPhone at about 16.7 megapixels. The bilateral filter at the largest radius looks at 121 neighbours per pixel, so a large photo can take several seconds; progress is shown.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    action: 'Reduce noise',
    intent: 'edit',
    relevance: 20,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/jpeg', 'image/png', 'image/webp', 'image/avif'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, maxFiles: 100, warnBytes: 50 * 1024 * 1024 },
});
