import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'webp-to-jpg',
  category: 'image',
  title: 'WebP to JPG Converter',
  description:
    'Convert WebP images saved from the web into JPEG files that every program opens, in bulk, with transparency flattened onto a colour you pick.',
  intro:
    'Images saved from websites often turn out to be WebP, which some editors, office programs and upload forms still reject. This page turns them into standard JPEG files in one go.\n\nTransparent WebP images are flattened onto a background colour of your choice, since JPEG cannot store transparency. Animated WebP files keep only their first frame, and are marked before you convert.',
  keywords: [
    'webp to jpeg',
    'open webp',
    'webp converter',
    'convert webp',
    'saved from web',
    'jpeg',
  ],
  faq: [
    {
      q: 'Why did my downloaded image save as WebP?',
      a: 'Many websites serve WebP because it is smaller than JPEG. Your browser keeps the format the site sent, which is why the file needs converting for older programs.',
    },
    {
      q: 'What about transparent or animated WebP files?',
      a: 'Transparent areas are filled with the background colour you choose. For animated files only the first frame is saved, and the list says which files are animated.',
    },
  ],
  accepts: {
    kinds: ['image/webp'],
    action: 'Convert to JPG',
    intent: 'convert',
    relevance: 72,
    bestFor: ['image/webp'],
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/jpeg'] },
  preset: { of: 'image/image-converter', values: { format: 'jpeg' } },
});
