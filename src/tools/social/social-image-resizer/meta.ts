import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'social-image-resizer',
  category: 'social',
  title: 'Social Media Image Resizer',
  description:
    'Resize and crop an image to the right dimensions for Instagram, X, Facebook, LinkedIn and more, with the zoom and position you choose.',
  intro:
    'Fit one picture to the shape each network expects. Choose a preset such as an Instagram portrait post, a YouTube thumbnail or a link preview card, then zoom and reposition the image until the crop looks right.\n\nYou can fill the frame and crop the overflow, or fit the whole image inside it on a background color of your choice. The result downloads at the exact pixel size of the preset.',
  keywords: [
    'instagram size',
    'social media image',
    'crop for instagram',
    'youtube thumbnail',
    'twitter image size',
    'facebook cover',
    'linkedin banner',
    'open graph image',
    'story size',
    'aspect ratio',
    'post image',
    'picture',
  ],
  related: [
    'image/image-resizer',
    'image/image-compressor',
    'social/qr-code-generator',
    'design/css-gradient-generator',
  ],
  howItWorks: [
    'Your image is decoded in the browser and drawn onto a canvas with the pixel dimensions of the preset you selected.',
    '"Fill" scales the image until it covers the frame and crops the rest; "Fit" shows the whole image and fills the leftover space with your background color.',
    'Zoom and the two position sliders decide which part of the image stays in frame. Download as PNG, JPG or WebP.',
  ],
  faq: [
    {
      q: 'Are these sizes official?',
      a: 'They are the dimensions the platforms currently recommend or display at, which are widely used by designers. Networks adjust their layouts from time to time, so check the platform’s own help pages for anything critical such as paid ads.',
    },
    {
      q: 'Which format should I download?',
      a: 'JPG for photographs, since it uploads fastest. PNG for graphics with text, logos or flat color, where JPG compression would cause visible fringes.',
    },
    {
      q: 'Will my image lose quality?',
      a: 'Only if it is smaller than the preset and has to be enlarged. For sharp results, start from an image at least as large as the target size.',
    },
  ],
  accepts: {
    kinds: ['image/*'],
    maxFiles: 1,
    action: 'Resize for social',
    intent: 'edit',
    relevance: 55,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  limits: { maxInputBytes: 100 * 1024 * 1024 },
});
