import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'youtube-thumbnail-image',
  category: 'social',
  title: 'YouTube Thumbnail Image',
  description:
    'Make a 1280 × 720 video thumbnail with big shadowed text over a still from your video, a gradient or a solid color.',
  intro:
    'A custom thumbnail is 1280 × 720 pixels, the same 16:9 shape as the video. Drop in a frame from your video or any photo, darken it a little, and write three or four words that say why someone should click. The text starts at one and a half times the usual size, with a shadow behind it so it holds up over a busy picture.\n\nThe common miss is the bottom right corner, where YouTube prints the length of the video over your thumbnail; the check image shades it. Also look at the result small: on a phone it is about the width of a thumb, and anything you cannot read there is wasted.',
  keywords: [
    'video thumbnail',
    'thumbnail maker',
    'yt thumbnail',
    'custom thumbnail',
    '1280x720',
    '16:9 thumbnail',
    'clickable cover',
    'video cover image',
  ],
  faq: [
    {
      q: 'What size should a YouTube thumbnail be?',
      a: '1280 × 720 pixels, at least 640 pixels wide, in a 16:9 ratio. YouTube takes JPG, PNG and GIF thumbnails up to 2 MB, so download the JPG if your PNG with a photo comes out larger.',
    },
    {
      q: 'What covers part of the thumbnail?',
      a: 'The video length is printed in a small dark badge in the bottom right corner. The check image shades that corner, so keep faces and words out of it.',
    },
    {
      q: 'Can I outline the text or cut a person out of a photo?',
      a: 'Not here. The text gets a soft drop shadow, not an outline, and a photo is used as a full background. Choose a frame where the subject already stands clear, and darken it so the words stand out.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Make a YouTube thumbnail',
    intent: 'create',
    relevance: 25,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  preset: {
    of: 'social/social-image-maker',
    values: { size: 'youtube-thumbnail', textSize: 150, textShadow: true },
  },
});
