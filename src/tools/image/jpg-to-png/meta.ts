import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'jpg-to-png',
  category: 'image',
  title: 'JPG to PNG Converter',
  description:
    'Re-save JPEG photos as PNG files in bulk, for editors, forms and workflows that ask for PNG, with every picture kept on your device.',
  intro:
    'Some upload forms, design tools and print services insist on PNG. This page re-saves your JPEGs as PNG files, as many as you like at once, without sending them anywhere.\n\nBe aware of what it cannot do: converting does not remove the JPEG compression already in the photo, and the PNG will usually be larger. It will not make the background transparent either, since a JPEG has none to keep.',
  keywords: ['jpeg to png', 'convert jpg', 'photo to png', 'jpg converter', 'batch png', 'jpeg'],
  faq: [
    {
      q: 'Does converting to PNG improve quality?',
      a: 'No. The detail lost when the JPEG was made cannot come back. The PNG keeps the photo exactly as it is now, so it will not get any worse if edited and saved again.',
    },
    {
      q: 'Why is the PNG bigger than my JPEG?',
      a: 'JPEG discards detail to stay small; PNG stores every pixel without loss. For photos that usually means a larger file.',
    },
    {
      q: 'Is the photo turned the right way up?',
      a: 'Yes. The rotation a phone camera records is applied before saving, so the PNG looks the way the photo does in your gallery.',
    },
  ],
  accepts: {
    kinds: ['image/jpeg'],
    action: 'Convert to PNG',
    intent: 'convert',
    relevance: 70,
    bestFor: ['image/jpeg'],
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png'] },
  preset: { of: 'image/image-converter', values: { format: 'png' } },
});
