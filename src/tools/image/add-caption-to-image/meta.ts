import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'add-caption-to-image',
  category: 'image',
  title: 'Add Caption to Image',
  description:
    'Put a solid caption bar under or over a picture, with wrapped text, adjustable padding and colors of your choosing.',
  intro:
    'A caption that sits in its own band never hides part of the photo and stays readable whatever is behind it. Type your caption, and the bar grows to hold every line, with the padding you set around the words.\n\nThe bar starts below the picture in dark grey with white text; move it above, change either color, or pick another font, size and alignment. The picture keeps its full width and every pixel, and the result is saved as PNG, JPEG or WebP.',
  keywords: [
    'caption bar',
    'subtitle photo',
    'text below picture',
    'text above picture',
    'photo label',
    'banner',
    'credit line',
    'describe photo',
  ],
  faq: [
    {
      q: 'Does the caption cover any of my photo?',
      a: 'No. The bar is added to the canvas above or below the picture, so the result is taller than the original by the height of the bar and nothing is hidden.',
    },
    {
      q: 'What happens with a long caption?',
      a: 'It wraps onto as many lines as it needs within the padding, and the bar grows to fit. Press Enter in the text box to start a new line yourself.',
    },
    {
      q: 'Can I put the text over the photo instead?',
      a: 'Yes. Set the layout to On the image, and the Across, Down and Margin controls appear for placing it.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Add a caption',
    intent: 'edit',
    relevance: 30,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  preset: {
    of: 'image/add-text-to-image',
    values: { layout: 'below', size: 5, outline: 0, text: 'Your caption here' },
  },
});
