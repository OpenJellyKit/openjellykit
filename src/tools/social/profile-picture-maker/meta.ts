import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'profile-picture-maker',
  category: 'social',
  title: 'Profile Picture Maker',
  description:
    'Turn a photo into a round, rounded or square profile picture with a colored ring, ready for any social account.',
  intro:
    'Choose a photo, then zoom and slide it until your face or logo sits right in the frame. Pick a circle, a rounded square or a plain square, add a colored ring around the edge if you like, and download a crisp PNG at the size you need.\n\nRound pictures keep their corners transparent, so they sit cleanly on any background; turn that off to fill the corners with a color instead. The preview is exactly what you download.',
  keywords: [
    'avatar maker',
    'pfp',
    'circle crop',
    'round photo',
    'profile photo border',
    'headshot',
    'discord avatar',
    'linkedin photo',
    'crop to circle',
    'icon',
  ],
  related: [
    'social/social-image-resizer',
    'image/image-cropper',
    'social/instagram-post-image',
    'image/ai-background-remover',
    'social/qr-code-generator',
  ],
  howItWorks: [
    'Your photo is decoded by the browser and drawn onto a square canvas of the size you choose, from 256 to 1080 pixels.',
    'At 100% zoom the photo just covers the shape; zoom in to crop tighter, or out to show more with the background color behind it. The two position sliders choose which part stays in view.',
    'The ring is drawn as a band of even width around the edge, and the photo is clipped to the shape inside it.',
    'Everything happens on your device. The photo is never uploaded.',
  ],
  faq: [
    {
      q: 'Why download a round picture when the site makes it round anyway?',
      a: 'Most networks crop a square upload to a circle themselves, so either works there. A round PNG with transparent corners is useful wherever nothing crops it for you: an email signature, a slide, a website or a team page.',
    },
    {
      q: 'What size should I choose?',
      a: 'An 800-pixel picture is plenty for every major network, which show profile pictures at 400 pixels or less. Choose 1080 for the sharpest result on high-density screens, or 256 for small icons and email signatures.',
    },
    {
      q: 'Why PNG and not JPG?',
      a: 'PNG keeps the transparent corners of a round or rounded picture and keeps the ring’s edge crisp. A JPG would turn the corners black or white.',
    },
    {
      q: 'Is there a file size limit?',
      a: 'Photos up to 50 MB are accepted. Very large photos take a moment to decode, especially on phones.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Make a profile picture',
    intent: 'create',
    relevance: 40,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png'] },
  limits: { maxInputBytes: 50 * 1024 * 1024 },
});
