import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'vignette-effect',
  category: 'image',
  title: 'Vignette Effect for Photos',
  description:
    'Darken or lighten the edges of a photo toward a clear centre, with sliders for strength, centre size and softness of the fade.',
  intro:
    'A vignette draws the eye to the middle of a picture by shading its edges, the way old lenses did. Set how strong the shading is at the corners, how large the untouched centre stays and how gently it fades out, and watch the preview as you go. Switch to lighten for a soft white border, as on a dreamy portrait or a wedding print.\n\nThe shading follows the shape of your picture, so a wide landscape gets a wide oval rather than a circle. The result keeps the full size of your photo and saves as PNG, JPEG or WebP.',
  keywords: [
    'darken corners',
    'dark edges',
    'fade edges',
    'white vignette',
    'lens shading',
    'edge shadow',
    'focus on centre',
    'portrait border',
  ],
  faq: [
    {
      q: 'What do the three sliders do?',
      a: 'Amount sets how far the outermost corners move toward black (or white). Clear centre is the radius of the middle that stays untouched, measured as a share of the way from the centre to a corner. Softness is how wide the fade from that centre to the edge is; at 0 the edge of the shading is a hard ring.',
    },
    {
      q: 'Why is the shading oval on a wide photo?',
      a: 'Distances are measured relative to the picture’s own width and height, so the shading reaches the middle of every side equally. On a square picture that gives a circle; on a landscape, a wide oval.',
    },
    {
      q: 'Will it look the same in every browser?',
      a: 'Yes. The vignette is computed with plain arithmetic on the pixel values rather than drawn with a browser gradient, so the same photo and settings give the same pixels everywhere.',
    },
    {
      q: 'Is my photo uploaded?',
      a: 'No. The picture is opened, shaded and saved inside your browser, and none of it leaves your device.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Add a vignette',
    intent: 'edit',
    relevance: 20,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  preset: { of: 'image/image-effects', values: { effect: 'vignette' } },
});
