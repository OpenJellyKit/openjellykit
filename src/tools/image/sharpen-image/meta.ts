import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'sharpen-image',
  category: 'image',
  title: 'Sharpen Image',
  description:
    'Make soft or slightly blurry photos look crisper with an unsharp mask, with control over amount, radius and threshold.',
  intro:
    'Sharpening makes edges stand out so a photo looks crisper: useful after resizing, for a slightly soft phone shot, or before printing. This tool uses the unsharp mask, the method most photo editors use, with its three classic controls.\n\nAmount sets how strong the effect is. Radius sets how wide the edges it works on are: 1 to 2 px for fine detail, more for a punchier look. Threshold leaves differences smaller than its value alone, so smooth skin and skies do not turn grainy. Sharpening adds contrast at edges; it cannot recover detail that was never captured.',
  keywords: [
    'unsharp mask',
    'crisp',
    'enhance detail',
    'fix blurry photo',
    'deblur',
    'clarity',
    'sharpness',
    'focus',
  ],
  related: [
    'image/blur-image',
    'image/edge-detection',
    'image/image-resizer',
    'image/gamma-correction',
    'image/image-effects',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'A blurred copy of each colour channel is made with a Gaussian of the chosen radius (approximated by three box blurs, which keeps it fast at any radius).',
    'The difference between the original and the blur is the edge detail. It is multiplied by the amount and added back to the original.',
    'Wherever that difference is not larger than the threshold, the pixel is left as it was. Transparency is kept, and the result is saved in the original format where the browser can write it.',
  ],
  faq: [
    {
      q: 'What settings should I use?',
      a: 'For a photo that is just a little soft, try amount 100%, radius 1 to 2 px and threshold 0 to 4. For a picture you have shrunk for the web, a smaller radius works better. Watch for bright halos along edges: they mean the amount or radius is too high.',
    },
    {
      q: 'Can it fix a badly out-of-focus photo?',
      a: 'No. Sharpening increases contrast at edges that are already there. It makes a slightly soft picture look crisper, but it cannot rebuild detail a blurred photo never recorded.',
    },
    {
      q: 'Why does it make noise worse?',
      a: 'Noise is small, sharp variation, so it gets sharpened too. Raise the threshold to leave small differences alone, which keeps smooth areas clean while edges are still sharpened.',
    },
    {
      q: 'Is there a size limit?',
      a: 'Each file can be up to 200 MB and up to 40 megapixels (about 7,700 × 5,200), or less on browsers whose canvas is smaller, such as Safari on iPhone at about 16.7 megapixels. Larger pictures are refused with a message before any work starts.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    action: 'Sharpen',
    intent: 'edit',
    relevance: 40,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/jpeg', 'image/png', 'image/webp', 'image/avif'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, maxFiles: 300, warnBytes: 50 * 1024 * 1024 },
});
